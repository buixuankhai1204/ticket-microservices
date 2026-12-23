package domain

import (
	"errors"
	"time"
)

const (
	refundBackoffBase = 30 * time.Second
	refundBackoffCap  = 30 * time.Minute
)

type RefundDecision struct {
	Status   RefundStatus
	Attempts int
	NextAt   time.Time
	Reason   string
}

func RefundBackoff(attempts int) time.Duration {
	d := refundBackoffBase
	for i := 1; i < attempts; i++ {
		d *= 2
		if d >= refundBackoffCap {
			return refundBackoffCap
		}
	}
	return d
}

func RefundFailureIsPermanent(err error) bool {
	if errors.Is(err, ErrNotSupported) {
		return true
	}
	var pe *ProviderError
	return errors.As(err, &pe) && !pe.Transient
}

func DecideRefundFailure(previousAttempts int, err error, maxAttempts int, now time.Time) RefundDecision {
	attempts := previousAttempts + 1
	reason := err.Error()
	if RefundFailureIsPermanent(err) {
		return RefundDecision{Status: RefundFailed, Attempts: attempts, Reason: reason}
	}
	if attempts >= maxAttempts {
		return RefundDecision{Status: RefundFailed, Attempts: attempts, Reason: "attempts exhausted: " + reason}
	}
	return RefundDecision{Status: RefundPending, Attempts: attempts, NextAt: now.Add(RefundBackoff(attempts)), Reason: reason}
}

func (p Payment) RefundRequest() RefundRequest {
	paidAt := p.UpdatedAt
	if p.PaidAt != nil {
		paidAt = *p.PaidAt
	}
	return RefundRequest{PaymentID: p.ID, ProviderRef: p.ProviderRef, TransactionNo: p.ProviderTransactionNo, Amount: p.AmountMinor, PaidAt: paidAt, Reason: FailureBookingCancelled}
}
