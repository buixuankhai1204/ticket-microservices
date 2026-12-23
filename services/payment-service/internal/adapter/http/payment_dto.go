package http

import (
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

type CreatePaymentRequest struct {
	BookingID string `json:"booking_id"`
	Method    string `json:"method"`
}

type PaymentResponse struct {
	ID                uuid.UUID  `json:"id"`
	BookingID         uuid.UUID  `json:"booking_id"`
	TicketedEventID   uuid.UUID  `json:"ticketed_event_id"`
	AmountMinor       int64      `json:"amount_minor"`
	Currency          string     `json:"currency"`
	Method            string     `json:"method,omitempty"`
	Status            string     `json:"status"`
	Attempt           int        `json:"attempt"`
	FailureReason     string     `json:"failure_reason,omitempty"`
	HoldExpiresAt     *time.Time `json:"hold_expires_at,omitempty"`
	SessionExpiresAt  *time.Time `json:"session_expires_at,omitempty"`
	RefundStatus      string     `json:"refund_status"`
	RefundAttempts    int        `json:"refund_attempts"`
	RefundRef         string     `json:"refund_ref,omitempty"`
	ReconcileAttempts int        `json:"reconcile_attempts"`
	RedirectURL       string     `json:"redirect_url,omitempty"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
}

type PaginationMeta struct {
	Limit   int  `json:"limit"`
	Offset  int  `json:"offset"`
	Total   int  `json:"total"`
	HasMore bool `json:"has_more"`
}

type PaginatedPaymentsResponse struct {
	Data       []PaymentResponse `json:"data"`
	Pagination PaginationMeta    `json:"pagination"`
}

type ErrorResponse struct {
	Error string `json:"error"`
}

func ToPaymentResponse(p domain.Payment, redirectURL string) PaymentResponse {
	return PaymentResponse{
		ID:                p.ID,
		BookingID:         p.BookingID,
		TicketedEventID:   p.TicketedEventID,
		AmountMinor:       p.AmountMinor,
		Currency:          p.Currency,
		Method:            string(p.Method),
		Status:            string(p.Status),
		Attempt:           p.Attempt,
		FailureReason:     p.FailureReason,
		HoldExpiresAt:     p.HoldExpiresAt,
		SessionExpiresAt:  p.SessionExpiresAt,
		RefundStatus:      string(p.RefundStatus),
		RefundAttempts:    p.RefundAttempts,
		RefundRef:         p.RefundRef,
		ReconcileAttempts: p.ReconcileAttempts,
		RedirectURL:       redirectURL,
		CreatedAt:         p.CreatedAt,
		UpdatedAt:         p.UpdatedAt,
	}
}

func ToPaginatedPaymentsResponse(payments []domain.Payment, p domain.Pagination, total int) PaginatedPaymentsResponse {
	data := make([]PaymentResponse, 0, len(payments))
	for _, pay := range payments {
		data = append(data, ToPaymentResponse(pay, ""))
	}
	return PaginatedPaymentsResponse{
		Data:       data,
		Pagination: PaginationMeta{Limit: p.Limit, Offset: p.Offset, Total: total, HasMore: p.HasMore(len(data), total)},
	}
}
