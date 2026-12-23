package domain_test

import (
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

func attempt(user uuid.UUID, n int, status domain.PaymentStatus, hold time.Time) domain.Payment {
	return domain.Payment{
		ID: uuid.New(), BookingID: uuid.New(), UserID: user, TicketedEventID: uuid.New(),
		AmountMinor: 500000, Currency: "VND", Status: status, Attempt: n, HoldExpiresAt: &hold,
		Method: domain.MethodCard, ProviderRef: "cs_1", RefundStatus: domain.RefundNone,
	}
}

func TestPlanCheckoutDecidesWhatEachBookingStateAllows(t *testing.T) {
	now := time.Now().UTC()
	hold := now.Add(10 * time.Minute)
	user := uuid.New()

	cancelledByBooking := attempt(user, 1, domain.StatusCancelled, hold)
	cancelledByBooking.FailureReason = domain.FailureBookingCancelled
	failedThenCancelled := []domain.Payment{cancelledByBooking, attempt(user, 2, domain.StatusFailed, hold)}

	tests := []struct {
		name          string
		attempts      []domain.Payment
		user          uuid.UUID
		wantErr       error
		wantStart     bool
		wantSupersede bool
		wantInsert    int
	}{
		{"no attempts", nil, user, domain.ErrNotFound, false, false, 0},
		{"another user's booking", []domain.Payment{attempt(user, 1, domain.StatusPayable, hold)}, uuid.New(), domain.ErrNotFound, false, false, 0},
		{"payable becomes pending in place", []domain.Payment{attempt(user, 1, domain.StatusPayable, hold)}, user, nil, true, false, 0},
		{"failed attempt gets a next one", []domain.Payment{attempt(user, 1, domain.StatusFailed, hold)}, user, nil, false, false, 2},
		{"pending attempt is superseded by the next", []domain.Payment{attempt(user, 3, domain.StatusPending, hold), attempt(user, 2, domain.StatusFailed, hold)}, user, nil, false, true, 4},
		{"succeeded attempt", []domain.Payment{attempt(user, 2, domain.StatusSucceeded, hold), attempt(user, 1, domain.StatusFailed, hold)}, user, domain.ErrAlreadyPaid, false, false, 0},
		{"booking cancelled", []domain.Payment{cancelledByBooking}, user, domain.ErrBookingCancelled, false, false, 0},
		{"cancelled booking with a later failed attempt", failedThenCancelled, user, domain.ErrBookingCancelled, false, false, 0},
		{"hold passed", []domain.Payment{attempt(user, 1, domain.StatusPayable, now.Add(-time.Second))}, user, domain.ErrHoldExpired, false, false, 0},
		{"hold passing this instant", []domain.Payment{attempt(user, 1, domain.StatusFailed, now)}, user, domain.ErrHoldExpired, false, false, 0},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			plan, err := domain.PlanCheckout(tc.attempts, tc.user, domain.MethodVNPay, now)
			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("err %v, want %v", err, tc.wantErr)
			}
			if tc.wantErr != nil {
				if plan.Start != nil || plan.Insert != nil || plan.Supersede != nil {
					t.Fatalf("a refusal must plan nothing: %+v", plan)
				}
				return
			}
			if (plan.Start != nil) != tc.wantStart || (plan.Supersede != nil) != tc.wantSupersede {
				t.Fatalf("plan %+v", plan)
			}
			if plan.Start != nil {
				if plan.Start.Status != domain.StatusPending || plan.Start.Method != domain.MethodVNPay || !plan.Start.SessionExpiresAt.Equal(hold) {
					t.Fatalf("started attempt %+v", plan.Start)
				}
			}
			if tc.wantInsert != 0 {
				in := plan.Insert
				if in == nil || in.Attempt != tc.wantInsert || in.Status != domain.StatusPending || in.Method != domain.MethodVNPay ||
					!in.SessionExpiresAt.Equal(hold) || !in.HoldExpiresAt.Equal(hold) || in.AmountMinor != 500000 || in.ProviderRef != "" {
					t.Fatalf("inserted attempt %+v", in)
				}
			}
		})
	}
}

func TestParseMethodAcceptsOnlyVNPayAndCard(t *testing.T) {
	for _, ok := range []string{"vnpay", "card"} {
		if _, err := domain.ParseMethod(ok); err != nil {
			t.Errorf("%s: %v", ok, err)
		}
	}
	for _, bad := range []string{"", "VNPAY", "paypal"} {
		if _, err := domain.ParseMethod(bad); !errors.Is(err, domain.ErrInvalidMethod) {
			t.Errorf("%q: %v", bad, err)
		}
	}
}
