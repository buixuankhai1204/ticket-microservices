package domain_test

import (
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

func TestPlanSettlementDecidesWhatEachOutcomeDoesToEachAttemptState(t *testing.T) {
	hold := time.Now().UTC().Add(10 * time.Minute)
	user := uuid.New()
	with := func(status domain.PaymentStatus, reason string) domain.Payment {
		p := attempt(user, 2, status, hold)
		p.FailureReason = reason
		return p
	}
	older := func(status domain.PaymentStatus, reason string) domain.Payment {
		p := attempt(user, 1, status, hold)
		p.FailureReason = reason
		return p
	}

	tests := []struct {
		name    string
		target  domain.Payment
		others  []domain.Payment
		outcome domain.ProviderOutcome
		want    domain.SettleAction
		reason  string
	}{
		{"success on a pending attempt", with(domain.StatusPending, ""), nil, domain.OutcomePaid, domain.SettleSucceed, ""},
		{"success on a succeeded attempt changes nothing", with(domain.StatusSucceeded, ""), nil, domain.OutcomePaid, domain.SettleNone, ""},
		{"success on a superseded attempt is refunded", with(domain.StatusCancelled, domain.FailureSuperseded), nil, domain.OutcomePaid, domain.SettleSucceedForRefund, ""},
		{"success on an attempt cancelled with the booking is refunded", with(domain.StatusCancelled, domain.FailureBookingCancelled), nil, domain.OutcomePaid, domain.SettleSucceedForRefund, ""},
		{"success on a failed attempt with nothing else live settles normally", with(domain.StatusFailed, domain.FailureProviderFailed), []domain.Payment{older(domain.StatusFailed, "")}, domain.OutcomePaid, domain.SettleSucceed, ""},
		{"success on an expired attempt with nothing else live settles normally", with(domain.StatusExpired, domain.FailureProviderExpired), nil, domain.OutcomePaid, domain.SettleSucceed, ""},
		{"success on a failed attempt while the booking is cancelled is refunded", with(domain.StatusFailed, ""), []domain.Payment{older(domain.StatusCancelled, domain.FailureBookingCancelled)}, domain.OutcomePaid, domain.SettleSucceedForRefund, ""},
		{"success on an expired attempt whose booking was then cancelled is refunded", with(domain.StatusExpired, domain.FailureBookingCancelled), nil, domain.OutcomePaid, domain.SettleSucceedForRefund, ""},
		{"success on a failed attempt while another is pending is refunded", with(domain.StatusFailed, ""), []domain.Payment{older(domain.StatusPending, "")}, domain.OutcomePaid, domain.SettleSucceedForRefund, ""},
		{"success on an expired attempt while another succeeded is refunded", with(domain.StatusExpired, ""), []domain.Payment{older(domain.StatusSucceeded, "")}, domain.OutcomePaid, domain.SettleSucceedForRefund, ""},
		{"success on a failed attempt next to a superseded one settles normally", with(domain.StatusFailed, ""), []domain.Payment{older(domain.StatusCancelled, domain.FailureSuperseded)}, domain.OutcomePaid, domain.SettleSucceed, ""},
		{"success on a pending attempt while another attempt already succeeded is refunded", with(domain.StatusPending, ""), []domain.Payment{older(domain.StatusSucceeded, "")}, domain.OutcomePaid, domain.SettleSucceedForRefund, ""},
		{"success on a payable attempt that never had a session is refunded", with(domain.StatusPayable, ""), nil, domain.OutcomePaid, domain.SettleSucceedForRefund, ""},
		{"failure on a pending attempt", with(domain.StatusPending, ""), nil, domain.OutcomeFailed, domain.SettleFail, domain.FailureProviderFailed},
		{"expiry on a pending attempt", with(domain.StatusPending, ""), nil, domain.OutcomeExpired, domain.SettleFail, domain.FailureProviderExpired},
		{"failure on a succeeded attempt changes nothing", with(domain.StatusSucceeded, ""), nil, domain.OutcomeFailed, domain.SettleNone, ""},
		{"failure on a cancelled attempt changes nothing", with(domain.StatusCancelled, domain.FailureSuperseded), nil, domain.OutcomeExpired, domain.SettleNone, ""},
		{"a pending outcome changes nothing", with(domain.StatusPending, ""), nil, domain.OutcomePending, domain.SettleNone, ""},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			all := append([]domain.Payment{tc.target}, tc.others...)
			got := domain.PlanSettlement(tc.target, all, tc.outcome)
			if got.Action != tc.want || got.Reason != tc.reason {
				t.Fatalf("got %+v, want action %d reason %q", got, tc.want, tc.reason)
			}
		})
	}
}

func TestOneOfTwoPaidAttemptsConfirmsTheBookingWhicheverAnswerArrivesFirst(t *testing.T) {
	hold := time.Now().UTC().Add(10 * time.Minute)
	user := uuid.New()
	tests := []struct {
		name  string
		live  domain.PaymentStatus
		order []int
	}{
		{"superseded then pending", domain.StatusPending, []int{0, 1}},
		{"pending then superseded", domain.StatusPending, []int{1, 0}},
		{"superseded then expired", domain.StatusExpired, []int{0, 1}},
		{"expired then superseded", domain.StatusExpired, []int{1, 0}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			superseded := attempt(user, 1, domain.StatusCancelled, hold)
			superseded.FailureReason = domain.FailureSuperseded
			attempts := []domain.Payment{superseded, attempt(user, 2, tc.live, hold)}
			got := make([]domain.SettleAction, len(attempts))
			for _, i := range tc.order {
				got[i] = domain.PlanSettlement(attempts[i], attempts, domain.OutcomePaid).Action
				attempts[i].Status = domain.StatusSucceeded
				if got[i] == domain.SettleSucceedForRefund {
					attempts[i].RefundStatus = domain.RefundPending
				}
			}
			if got[0] != domain.SettleSucceedForRefund || got[1] != domain.SettleSucceed {
				t.Fatalf("superseded and live settled as %v", got)
			}
		})
	}
}

func TestProviderEventIDIsStableAndSeparatesKeys(t *testing.T) {
	if domain.ProviderEventID("evt_1") != domain.ProviderEventID("evt_1") {
		t.Fatal("same key gave different ids")
	}
	if domain.ProviderEventID("evt_1") == domain.ProviderEventID("evt_2") {
		t.Fatal("different keys gave the same id")
	}
}

func TestPaymentSucceededIsKeyedByTheBookingOnThePaymentAggregate(t *testing.T) {
	p := attempt(uuid.New(), 1, domain.StatusPending, time.Now())
	ev := domain.NewPaymentSucceeded(p, time.Now().UTC())
	if ev.AggregateID() != p.BookingID || ev.AggregateType() != "payment" || ev.EventType() != "PaymentSucceeded" || ev.EventID() == uuid.Nil {
		t.Fatalf("unexpected event %+v", ev)
	}
}
