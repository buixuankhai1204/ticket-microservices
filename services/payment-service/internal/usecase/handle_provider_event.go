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

type WebhookStatus int

const (
	WebhookApplied WebhookStatus = iota
	WebhookReplayed
	WebhookIgnored
)

type HandleProviderEventInput struct {
	Provider domain.PaymentProvider
	Method   domain.Method
	Request  domain.WebhookRequest
}

type HandleProviderEventResult struct {
	Status    WebhookStatus
	PaymentID uuid.UUID
}

type HandleProviderEventUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewHandleProviderEventUseCase(db port.Transactor, repo port.Repository) *HandleProviderEventUseCase {
	return &HandleProviderEventUseCase{db: db, repo: repo}
}

func (uc *HandleProviderEventUseCase) Execute(ctx context.Context, in HandleProviderEventInput) (HandleProviderEventResult, error) {
	var found domain.Payment
	var lookupErr error
	amountOf := func(id uuid.UUID) (int64, bool) {
		p, exists, err := uc.lookup(ctx, id)
		if err != nil {
			lookupErr = err
			return 0, false
		}
		if !exists {
			return 0, false
		}
		if in.Method != "" && p.Method != in.Method {
			return 0, false
		}
		found = p
		return p.AmountMinor, true
	}

	ev, err := in.Provider.ParseWebhook(in.Request, amountOf)
	if lookupErr != nil {
		return HandleProviderEventResult{}, lookupErr
	}
	if err != nil {
		return HandleProviderEventResult{}, err
	}

	if ev.PaymentID == uuid.Nil {
		return uc.recordIgnored(ctx, ev.Key)
	}
	return uc.settle(ctx, ev, found)
}

func (uc *HandleProviderEventUseCase) SettleQueried(ctx context.Context, p domain.Payment, status domain.ProviderStatus) (HandleProviderEventResult, error) {
	return uc.settle(ctx, domain.WebhookEvent{
		Key:           "reconcile:" + p.ID.String() + ":" + string(status.Outcome),
		PaymentID:     p.ID,
		Outcome:       status.Outcome,
		Amount:        p.AmountMinor,
		ProviderRef:   p.ProviderRef,
		TransactionNo: status.TransactionNo,
	}, p)
}

func (uc *HandleProviderEventUseCase) lookup(ctx context.Context, id uuid.UUID) (domain.Payment, bool, error) {
	tx, err := uc.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return domain.Payment{}, false, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)
	p, err := uc.repo.GetPayment(ctx, tx, id)
	if errors.Is(err, domain.ErrNotFound) {
		return domain.Payment{}, false, nil
	}
	if err != nil {
		return domain.Payment{}, false, err
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Payment{}, false, &domain.RepositoryError{Err: err}
	}
	return p, true, nil
}

func (uc *HandleProviderEventUseCase) recordIgnored(ctx context.Context, key string) (HandleProviderEventResult, error) {
	if key == "" {
		return HandleProviderEventResult{Status: WebhookIgnored}, nil
	}
	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return HandleProviderEventResult{}, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)
	if _, err := uc.repo.MarkEventProcessed(ctx, tx, domain.ProviderEventID(key)); err != nil {
		return HandleProviderEventResult{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return HandleProviderEventResult{}, &domain.RepositoryError{Err: err}
	}
	return HandleProviderEventResult{Status: WebhookIgnored}, nil
}

func (uc *HandleProviderEventUseCase) settle(ctx context.Context, ev domain.WebhookEvent, looked domain.Payment) (HandleProviderEventResult, error) {
	now := time.Now().UTC()
	published := domain.NewPaymentSucceeded(looked, now)
	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return HandleProviderEventResult{}, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	if err := uc.repo.LockBooking(ctx, tx, looked.BookingID); err != nil {
		return HandleProviderEventResult{}, err
	}
	already, err := uc.repo.MarkEventProcessed(ctx, tx, domain.ProviderEventID(ev.Key))
	if err != nil {
		return HandleProviderEventResult{}, err
	}
	result := HandleProviderEventResult{Status: WebhookReplayed, PaymentID: ev.PaymentID}
	if !already {
		result.Status = WebhookApplied
		if err := uc.apply(ctx, tx, ev, looked.BookingID, published, now); err != nil {
			return HandleProviderEventResult{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return HandleProviderEventResult{}, &domain.RepositoryError{Err: err}
	}
	return result, nil
}

func (uc *HandleProviderEventUseCase) apply(ctx context.Context, tx pgx.Tx, ev domain.WebhookEvent, bookingID uuid.UUID, published domain.PaymentSucceeded, now time.Time) error {
	attempts, err := uc.repo.ListAttemptsForBooking(ctx, tx, bookingID)
	if err != nil {
		return err
	}
	var attempt *domain.Payment
	for i := range attempts {
		if attempts[i].ID == ev.PaymentID {
			attempt = &attempts[i]
		}
	}
	if attempt == nil {
		return domain.ErrUnknownPayment
	}

	plan := domain.PlanSettlement(*attempt, attempts, ev.Outcome)
	switch plan.Action {
	case domain.SettleFail:
		return requireUpdated(uc.repo.FailPendingAttempt(ctx, tx, attempt.ID, plan.Reason, now))
	case domain.SettleSucceedForRefund:
		return requireUpdated(uc.repo.SettleAttempt(ctx, tx, attempt.ID, true, ev.TransactionNo, now))
	case domain.SettleSucceed:
		if err := requireUpdated(uc.repo.SettleAttempt(ctx, tx, attempt.ID, false, ev.TransactionNo, now)); err != nil {
			return err
		}
		return uc.repo.WriteOutbox(ctx, tx, published)
	}
	return nil
}

func requireUpdated(updated bool, err error) error {
	if err != nil {
		return err
	}
	if !updated {
		return &domain.RepositoryError{Err: errors.New("settlement matched no attempt in a settleable state")}
	}
	return nil
}
