package usecase

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
)

const settleTimeout = 5 * time.Second

type CreatePaymentInput struct {
	UserID    uuid.UUID
	BookingID uuid.UUID
	Method    string
	ClientIP  string
}

type CreatePaymentResult struct {
	Payment     domain.Payment
	RedirectURL string
}

type CreatePaymentUseCase struct {
	db        port.Transactor
	repo      port.Repository
	providers domain.ProviderRegistry
	returnURL string
}

func NewCreatePaymentUseCase(db port.Transactor, repo port.Repository, providers domain.ProviderRegistry, returnURL string) *CreatePaymentUseCase {
	return &CreatePaymentUseCase{db: db, repo: repo, providers: providers, returnURL: returnURL}
}

func (uc *CreatePaymentUseCase) Execute(ctx context.Context, in CreatePaymentInput) (CreatePaymentResult, error) {
	method, err := domain.ParseMethod(in.Method)
	if err != nil {
		return CreatePaymentResult{}, err
	}
	provider, err := uc.providers.For(method)
	if err != nil {
		return CreatePaymentResult{}, err
	}

	attempt, superseded, err := uc.reserveAttempt(ctx, in, method, time.Now().UTC())
	if err != nil {
		return CreatePaymentResult{}, err
	}
	defer uc.expireSuperseded(ctx, superseded)

	session, err := provider.CreateSession(ctx, domain.SessionRequest{
		PaymentID:   attempt.ID,
		BookingID:   attempt.BookingID,
		Amount:      attempt.AmountMinor,
		Currency:    attempt.Currency,
		Description: "Booking " + attempt.BookingID.String(),
		ReturnURL:   uc.returnURL,
		ClientIP:    in.ClientIP,
		ExpiresAt:   *attempt.HoldExpiresAt,
	})
	settleCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), settleTimeout)
	defer cancel()
	if err != nil {
		markErr := uc.markFailed(settleCtx, attempt.BookingID, attempt.ID)
		return CreatePaymentResult{}, errors.Join(domain.ErrProviderUnavailable, markErr)
	}

	var stored bool
	setErr := uc.inTx(settleCtx, func(tx pgx.Tx) error {
		if err := uc.repo.LockBooking(settleCtx, tx, attempt.BookingID); err != nil {
			return err
		}
		var err error
		stored, err = uc.repo.SetProviderRef(settleCtx, tx, attempt.ID, session.ProviderRef, session.CreatedAt, time.Now().UTC())
		return err
	})
	if setErr != nil {
		expireSession(settleCtx, provider, session.ProviderRef)
		return CreatePaymentResult{}, errors.Join(setErr, uc.markFailed(settleCtx, attempt.BookingID, attempt.ID))
	}
	if !stored {
		expireSession(settleCtx, provider, session.ProviderRef)
		return CreatePaymentResult{}, domain.ErrCheckoutConflict
	}
	attempt.ProviderRef = session.ProviderRef
	return CreatePaymentResult{Payment: attempt, RedirectURL: session.RedirectURL}, nil
}

func (uc *CreatePaymentUseCase) markFailed(ctx context.Context, bookingID, id uuid.UUID) error {
	return uc.inTx(ctx, func(tx pgx.Tx) error {
		if err := uc.repo.LockBooking(ctx, tx, bookingID); err != nil {
			return err
		}
		_, err := uc.repo.MarkAttemptFailed(ctx, tx, id, domain.FailureProviderUnavailable, time.Now().UTC())
		return err
	})
}

func expireSession(ctx context.Context, provider domain.PaymentProvider, ref string) {
	expireCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), settleTimeout)
	defer cancel()
	_ = provider.ExpireSession(expireCtx, ref)
}

func (uc *CreatePaymentUseCase) reserveAttempt(ctx context.Context, in CreatePaymentInput, method domain.Method, now time.Time) (domain.Payment, *domain.Payment, error) {
	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return domain.Payment{}, nil, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	if err := uc.repo.LockBooking(ctx, tx, in.BookingID); err != nil {
		return domain.Payment{}, nil, err
	}
	attempts, err := uc.repo.ListAttemptsForBooking(ctx, tx, in.BookingID)
	if err != nil {
		return domain.Payment{}, nil, err
	}
	plan, err := domain.PlanCheckout(attempts, in.UserID, method, now)
	if err != nil {
		return domain.Payment{}, nil, err
	}

	var attempt domain.Payment
	switch {
	case plan.Start != nil:
		if err := uc.repo.StartAttempt(ctx, tx, *plan.Start); err != nil {
			return domain.Payment{}, nil, err
		}
		attempt = *plan.Start
	default:
		if plan.Supersede != nil {
			ref, err := uc.repo.CancelAttempt(ctx, tx, plan.Supersede.ID, domain.FailureSuperseded, now)
			if err != nil {
				return domain.Payment{}, nil, err
			}
			plan.Supersede.ProviderRef = ref
		}
		inserted, err := uc.repo.InsertPayment(ctx, tx, *plan.Insert)
		if err != nil {
			return domain.Payment{}, nil, err
		}
		if !inserted {
			return domain.Payment{}, nil, domain.ErrCheckoutConflict
		}
		attempt = *plan.Insert
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Payment{}, nil, &domain.RepositoryError{Err: err}
	}
	return attempt, plan.Supersede, nil
}

func (uc *CreatePaymentUseCase) inTx(ctx context.Context, fn func(tx pgx.Tx) error) error {
	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)
	if err := fn(tx); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return &domain.RepositoryError{Err: err}
	}
	return nil
}

func (uc *CreatePaymentUseCase) expireSuperseded(ctx context.Context, old *domain.Payment) {
	if old == nil || old.Method == "" || old.ProviderRef == "" {
		return
	}
	provider, err := uc.providers.For(old.Method)
	if err != nil {
		return
	}
	expireSession(ctx, provider, old.ProviderRef)
}
