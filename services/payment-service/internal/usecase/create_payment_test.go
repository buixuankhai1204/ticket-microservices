package usecase_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"go.uber.org/mock/gomock"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
)

type fakeProvider struct {
	db          *FakeDB
	createErr   error
	expireErr   error
	created     []domain.SessionRequest
	expired     []string
	committedAt []bool
}

func (p *fakeProvider) CreateSession(_ context.Context, req domain.SessionRequest) (domain.Session, error) {
	p.created = append(p.created, req)
	p.committedAt = append(p.committedAt, p.db.Committed())
	if p.createErr != nil {
		return domain.Session{}, p.createErr
	}
	return domain.Session{RedirectURL: "https://pay.example/" + req.PaymentID.String(), ProviderRef: "ref-" + req.PaymentID.String(), ExpiresAt: req.ExpiresAt}, nil
}

func (p *fakeProvider) ExpireSession(_ context.Context, ref string) error {
	p.expired = append(p.expired, ref)
	return p.expireErr
}

func (p *fakeProvider) ParseWebhook(domain.WebhookRequest, domain.AmountLookup) (domain.WebhookEvent, error) {
	return domain.WebhookEvent{}, nil
}

func (p *fakeProvider) QueryStatus(context.Context, domain.StatusQuery) (domain.ProviderStatus, error) {
	return domain.ProviderStatus{Outcome: domain.OutcomePending}, nil
}

func (p *fakeProvider) Refund(context.Context, domain.RefundRequest) (string, error) { return "", nil }

type fakeRegistry struct{ provider domain.PaymentProvider }

func (r fakeRegistry) For(domain.Method) (domain.PaymentProvider, error) { return r.provider, nil }

func checkoutFixture(t *testing.T) (*FakeDB, *MockRepository, *fakeProvider, *usecase.CreatePaymentUseCase) {
	t.Helper()
	db := &FakeDB{}
	repo := NewMockRepository(gomock.NewController(t))
	provider := &fakeProvider{db: db}
	return db, repo, provider, usecase.NewCreatePaymentUseCase(db, repo, fakeRegistry{provider}, "http://return")
}

func payableAttempt(user uuid.UUID, hold time.Time) domain.Payment {
	return domain.Payment{
		ID: uuid.New(), BookingID: uuid.New(), UserID: user, AmountMinor: 500000, Currency: "VND",
		Status: domain.StatusPayable, Attempt: 1, HoldExpiresAt: &hold,
	}
}

func TestCreatePaymentStartsThePayableInOneTransactionThenCallsTheProviderAfterCommit(t *testing.T) {
	db, repo, provider, uc := checkoutFixture(t)
	user := uuid.New()
	payable := payableAttempt(user, time.Now().Add(10*time.Minute))

	gomock.InOrder(
		repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), payable.BookingID).Return(nil),
		repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), payable.BookingID).Return([]domain.Payment{payable}, nil),
		repo.EXPECT().StartAttempt(gomock.Any(), gomock.Any(), gomock.Any()).DoAndReturn(
			func(_ context.Context, _ any, p domain.Payment) error {
				if p.Status != domain.StatusPending || p.Method != domain.MethodCard || !p.SessionExpiresAt.Equal(*payable.HoldExpiresAt) {
					t.Fatalf("started %+v", p)
				}
				return nil
			}),
		repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil),
		repo.EXPECT().SetProviderRef(gomock.Any(), gomock.Any(), payable.ID, "ref-"+payable.ID.String(), gomock.Any(), gomock.Any()).Return(true, nil),
	)

	res, err := uc.Execute(context.Background(), usecase.CreatePaymentInput{UserID: user, BookingID: payable.BookingID, Method: "card", ClientIP: "10.0.0.1"})
	if err != nil {
		t.Fatal(err)
	}
	if res.RedirectURL == "" || res.Payment.ID != payable.ID || res.Payment.ProviderRef == "" {
		t.Fatalf("result %+v", res)
	}
	if len(provider.created) != 1 || !provider.committedAt[0] || !provider.created[0].ExpiresAt.Equal(*payable.HoldExpiresAt) {
		t.Fatalf("provider calls %+v committed-before-call %v", provider.created, provider.committedAt)
	}
	want := []string{"begin", "commit", "begin", "commit"}
	if got := db.Calls(); len(got) != len(want) {
		t.Fatalf("calls %v, want %v", got, want)
	}
}

func TestCreatePaymentRefusalsOpenNoWriteAndNeverCallTheProvider(t *testing.T) {
	user := uuid.New()
	hold := time.Now().Add(10 * time.Minute)
	cancelled := payableAttempt(user, hold)
	cancelled.Status = domain.StatusCancelled
	cancelled.FailureReason = domain.FailureBookingCancelled
	paid := payableAttempt(user, hold)
	paid.Status = domain.StatusSucceeded
	expired := payableAttempt(user, time.Now().Add(-time.Minute))

	tests := []struct {
		name     string
		method   string
		attempts []domain.Payment
		who      uuid.UUID
		want     error
	}{
		{"unknown method", "paypal", nil, user, domain.ErrInvalidMethod},
		{"no payable record", "card", nil, user, domain.ErrNotFound},
		{"another user's booking", "card", []domain.Payment{payableAttempt(user, hold)}, uuid.New(), domain.ErrNotFound},
		{"already paid", "card", []domain.Payment{paid}, user, domain.ErrAlreadyPaid},
		{"booking cancelled", "vnpay", []domain.Payment{cancelled}, user, domain.ErrBookingCancelled},
		{"hold passed", "vnpay", []domain.Payment{expired}, user, domain.ErrHoldExpired},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			db, repo, provider, uc := checkoutFixture(t)
			if tc.method != "paypal" {
				repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
				repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(tc.attempts, nil)
			}
			_, err := uc.Execute(context.Background(), usecase.CreatePaymentInput{UserID: tc.who, BookingID: uuid.New(), Method: tc.method})
			if !errors.Is(err, tc.want) {
				t.Fatalf("err %v, want %v", err, tc.want)
			}
			if len(provider.created) != 0 || db.Committed() {
				t.Fatalf("provider calls %d committed %v", len(provider.created), db.Committed())
			}
		})
	}
}

func TestCreatePaymentMarksTheAttemptFailedWhenTheProviderIsDown(t *testing.T) {
	db, repo, provider, uc := checkoutFixture(t)
	provider.createErr = &domain.ProviderError{Transient: true, Reason: "503"}
	user := uuid.New()
	payable := payableAttempt(user, time.Now().Add(10*time.Minute))

	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
	repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return([]domain.Payment{payable}, nil)
	repo.EXPECT().StartAttempt(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
	repo.EXPECT().MarkAttemptFailed(gomock.Any(), gomock.Any(), payable.ID, domain.FailureProviderUnavailable, gomock.Any()).Return(true, nil)

	_, err := uc.Execute(context.Background(), usecase.CreatePaymentInput{UserID: user, BookingID: payable.BookingID, Method: "card"})
	if !errors.Is(err, domain.ErrProviderUnavailable) {
		t.Fatalf("err %v", err)
	}
	if got := db.Calls(); len(got) != 4 || got[3] != "commit" {
		t.Fatalf("calls %v", got)
	}
}

func TestCreatePaymentSupersedesAPendingAttemptAndExpiresItsSessionBestEffort(t *testing.T) {
	tests := []struct {
		name      string
		expireErr error
	}{
		{"expired", nil},
		{"the session already completed", domain.ErrSessionCompleted},
		{"the provider cannot expire sessions", domain.ErrNotSupported},
		{"the provider is down", &domain.ProviderError{Transient: true, Reason: "503"}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, repo, provider, uc := checkoutFixture(t)
			provider.expireErr = tc.expireErr
			user := uuid.New()
			old := payableAttempt(user, time.Now().Add(10*time.Minute))
			old.Status = domain.StatusPending
			old.Attempt = 2
			old.Method = domain.MethodCard
			old.ProviderRef = "cs_old"

			gomock.InOrder(
				repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), old.BookingID).Return(nil),
				repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), old.BookingID).Return([]domain.Payment{old}, nil),
				repo.EXPECT().CancelAttempt(gomock.Any(), gomock.Any(), old.ID, domain.FailureSuperseded, gomock.Any()).Return("cs_old", nil),
				repo.EXPECT().InsertPayment(gomock.Any(), gomock.Any(), gomock.Any()).DoAndReturn(
					func(_ context.Context, _ any, p domain.Payment) (bool, error) {
						if p.Attempt != 3 || p.Status != domain.StatusPending {
							t.Fatalf("inserted %+v", p)
						}
						return true, nil
					}),
				repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil),
				repo.EXPECT().SetProviderRef(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return(true, nil),
			)

			res, err := uc.Execute(context.Background(), usecase.CreatePaymentInput{UserID: user, BookingID: old.BookingID, Method: "card"})
			if err != nil || res.Payment.Attempt != 3 {
				t.Fatalf("res %+v err %v", res.Payment, err)
			}
			if len(provider.expired) != 1 || provider.expired[0] != "cs_old" {
				t.Fatalf("expired %v", provider.expired)
			}
		})
	}
}

func TestCreatePaymentExpiresTheNewSessionAndAnswersConflictWhenTheAttemptLostTheRace(t *testing.T) {
	db, repo, provider, uc := checkoutFixture(t)
	user := uuid.New()
	payable := payableAttempt(user, time.Now().Add(10*time.Minute))

	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
	repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return([]domain.Payment{payable}, nil)
	repo.EXPECT().StartAttempt(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
	repo.EXPECT().SetProviderRef(gomock.Any(), gomock.Any(), payable.ID, gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)

	res, err := uc.Execute(context.Background(), usecase.CreatePaymentInput{UserID: user, BookingID: payable.BookingID, Method: "card"})
	if !errors.Is(err, domain.ErrCheckoutConflict) || res.RedirectURL != "" {
		t.Fatalf("res %+v err %v", res, err)
	}
	if len(provider.expired) != 1 || provider.expired[0] != "ref-"+payable.ID.String() {
		t.Fatalf("expired %v", provider.expired)
	}
	if !db.Committed() {
		t.Fatal("reserve transaction was not committed")
	}
}

func TestCreatePaymentExpiresTheNewSessionAndMarksTheAttemptFailedWhenStoringTheRefFails(t *testing.T) {
	_, repo, provider, uc := checkoutFixture(t)
	user := uuid.New()
	payable := payableAttempt(user, time.Now().Add(10*time.Minute))

	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
	repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return([]domain.Payment{payable}, nil)
	repo.EXPECT().StartAttempt(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
	repo.EXPECT().SetProviderRef(gomock.Any(), gomock.Any(), payable.ID, gomock.Any(), gomock.Any(), gomock.Any()).Return(false, &domain.RepositoryError{Err: errors.New("down")})
	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
	repo.EXPECT().MarkAttemptFailed(gomock.Any(), gomock.Any(), payable.ID, domain.FailureProviderUnavailable, gomock.Any()).Return(true, nil)

	_, err := uc.Execute(context.Background(), usecase.CreatePaymentInput{UserID: user, BookingID: payable.BookingID, Method: "card"})
	var repoErr *domain.RepositoryError
	if !errors.As(err, &repoErr) || len(provider.expired) != 1 {
		t.Fatalf("err %v expired %v", err, provider.expired)
	}
}

func TestCreatePaymentRefusesWhenTheNextAttemptRowWasNotInserted(t *testing.T) {
	_, repo, provider, uc := checkoutFixture(t)
	user := uuid.New()
	failed := payableAttempt(user, time.Now().Add(10*time.Minute))
	failed.Status = domain.StatusFailed

	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
	repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), gomock.Any()).Return([]domain.Payment{failed}, nil)
	repo.EXPECT().InsertPayment(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)

	_, err := uc.Execute(context.Background(), usecase.CreatePaymentInput{UserID: user, BookingID: failed.BookingID, Method: "card"})
	if !errors.Is(err, domain.ErrCheckoutConflict) || len(provider.created) != 0 {
		t.Fatalf("err %v created %d", err, len(provider.created))
	}
}
