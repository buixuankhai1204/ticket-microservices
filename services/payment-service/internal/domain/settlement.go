package domain

import "github.com/google/uuid"

type SettleAction int

const (
	SettleNone SettleAction = iota
	SettleSucceed
	SettleSucceedForRefund
	SettleFail
)

type Settlement struct {
	Action SettleAction
	Reason string
}

var providerEventNamespace = uuid.MustParse("6f1d5b0e-4c1f-4f0e-9a43-2b7a61d9c0a8")

func ProviderEventID(key string) uuid.UUID {
	return uuid.NewSHA1(providerEventNamespace, []byte(key))
}

func PlanSettlement(attempt Payment, attempts []Payment, outcome ProviderOutcome) Settlement {
	switch outcome {
	case OutcomePaid:
		return planSuccess(attempt, attempts)
	case OutcomeFailed:
		if attempt.Status == StatusPending {
			return Settlement{Action: SettleFail, Reason: FailureProviderFailed}
		}
	case OutcomeExpired:
		if attempt.Status == StatusPending {
			return Settlement{Action: SettleFail, Reason: FailureProviderExpired}
		}
	}
	return Settlement{}
}

func planSuccess(attempt Payment, attempts []Payment) Settlement {
	switch attempt.Status {
	case StatusPending:
		if hasOtherSucceeded(attempt, attempts) {
			return Settlement{Action: SettleSucceedForRefund}
		}
		return Settlement{Action: SettleSucceed}
	case StatusCancelled, StatusPayable:
		return Settlement{Action: SettleSucceedForRefund}
	case StatusFailed, StatusExpired:
		if attempt.FailureReason == FailureBookingCancelled {
			return Settlement{Action: SettleSucceedForRefund}
		}
		for _, other := range attempts {
			if other.ID == attempt.ID {
				continue
			}
			if other.Status == StatusPending || other.holdsTheBooking() {
				return Settlement{Action: SettleSucceedForRefund}
			}
			if other.Status == StatusCancelled && other.FailureReason == FailureBookingCancelled {
				return Settlement{Action: SettleSucceedForRefund}
			}
		}
		return Settlement{Action: SettleSucceed}
	}
	return Settlement{}
}

func hasOtherSucceeded(attempt Payment, attempts []Payment) bool {
	for _, other := range attempts {
		if other.ID != attempt.ID && other.holdsTheBooking() {
			return true
		}
	}
	return false
}

func (p Payment) holdsTheBooking() bool {
	return p.Status == StatusSucceeded && p.RefundStatus == RefundNone
}
