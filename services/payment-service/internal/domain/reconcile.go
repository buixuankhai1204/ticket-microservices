package domain

import "time"

const MaxReconcileAttempts = 50

type ReconcileAction int

const (
	ReconcileRetry ReconcileAction = iota
	ReconcileSettle
	ReconcileExpire
	ReconcileCloseSession
	ReconcileClose
)

type ReconcilePlan struct {
	Action ReconcileAction
	Reason string

	AwaitsAnswer bool
}

type OverduePayments struct {
	Count           int
	OldestCreatedAt *time.Time
}

func PlanReconcile(status PaymentStatus, outcome ProviderOutcome) ReconcilePlan {
	plan := planPendingReconcile(outcome)
	if status == StatusPending {
		return plan
	}
	switch plan.Action {
	case ReconcileExpire:
		return ReconcilePlan{Action: ReconcileClose}
	case ReconcileCloseSession:
		return ReconcilePlan{Action: ReconcileRetry}
	}
	return plan
}

func planPendingReconcile(outcome ProviderOutcome) ReconcilePlan {
	switch outcome {
	case OutcomePaid:
		return ReconcilePlan{Action: ReconcileSettle}
	case OutcomeFailed:
		return ReconcilePlan{Action: ReconcileExpire, Reason: FailureProviderFailed}
	case OutcomeExpired:
		return ReconcilePlan{Action: ReconcileExpire, Reason: FailureProviderExpired}
	case OutcomeNoTransaction:
		return ReconcilePlan{Action: ReconcileExpire, Reason: FailureNoTransaction}
	case OutcomePending:
		return ReconcilePlan{Action: ReconcileCloseSession, Reason: FailureProviderExpired}
	}
	return ReconcilePlan{Action: ReconcileRetry}
}

func ReconcileBackoff(attempts int) time.Duration {
	return RefundBackoff(attempts)
}
