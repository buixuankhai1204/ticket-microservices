package http

import (
	"errors"
	"io"
	"net/http"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
)

const (
	vnpayConfirmed    = "00"
	vnpayOrderMissing = "01"
	vnpayAlreadyDone  = "02"
	vnpayBadAmount    = "04"
	vnpayBadSignature = "97"
	vnpayUnknown      = "99"
)

type WebhookHandler struct {
	settle    *usecase.HandleProviderEventUseCase
	providers domain.ProviderRegistry
	stub      domain.PaymentProvider
	returnURL string
	log       logger.Logger
}

func NewWebhookHandler(settle *usecase.HandleProviderEventUseCase, providers domain.ProviderRegistry, stub domain.PaymentProvider, returnURL string, log logger.Logger) *WebhookHandler {
	return &WebhookHandler{settle: settle, providers: providers, stub: stub, returnURL: returnURL, log: log}
}

type VNPayResponse struct {
	RspCode string `json:"RspCode"`
	Message string `json:"Message"`
}

func (h *WebhookHandler) VNPay(w http.ResponseWriter, r *http.Request) {
	provider, err := h.providers.For(domain.MethodVNPay)
	if err != nil {
		writeVNPay(w, http.StatusServiceUnavailable, vnpayUnknown, "service unavailable")
		return
	}
	res, err := h.settle.Execute(r.Context(), usecase.HandleProviderEventInput{
		Provider: provider,
		Method:   domain.MethodVNPay,
		Request:  domain.WebhookRequest{Query: r.URL.Query(), Header: r.Header},
	})
	if err != nil {
		h.rejectVNPay(w, r, err)
		return
	}
	if res.Status == usecase.WebhookReplayed {
		writeVNPay(w, http.StatusOK, vnpayAlreadyDone, "Order already confirmed")
		return
	}
	writeVNPay(w, http.StatusOK, vnpayConfirmed, "Confirm Success")
}

func (h *WebhookHandler) rejectVNPay(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidSignature):
		h.rejected(r, "vnpay", "invalid_signature")
		writeVNPay(w, http.StatusOK, vnpayBadSignature, "Invalid signature")
	case errors.Is(err, domain.ErrUnknownPayment):
		h.rejected(r, "vnpay", "unknown_payment")
		writeVNPay(w, http.StatusOK, vnpayOrderMissing, "Order not found")
	case errors.Is(err, domain.ErrAmountMismatch):
		h.rejected(r, "vnpay", "amount_mismatch")
		writeVNPay(w, http.StatusOK, vnpayBadAmount, "Invalid amount")
	case errors.Is(err, domain.ErrMalformedWebhook):
		h.rejected(r, "vnpay", "malformed")
		writeVNPay(w, http.StatusOK, vnpayUnknown, "Invalid request")
	case errors.Is(err, domain.ErrNotConfigured):
		writeVNPay(w, http.StatusServiceUnavailable, vnpayUnknown, "service unavailable")
	default:
		h.failed(r, "vnpay", err)
		writeVNPay(w, http.StatusInternalServerError, vnpayUnknown, "internal server error")
	}
}

func (h *WebhookHandler) Stripe(w http.ResponseWriter, r *http.Request) {
	provider, err := h.providers.For(domain.MethodCard)
	if err != nil {
		writeError(w, http.StatusServiceUnavailable, "service unavailable")
		return
	}
	body, ok := readWebhookBody(w, r)
	if !ok {
		return
	}
	_, err = h.settle.Execute(r.Context(), usecase.HandleProviderEventInput{
		Provider: provider,
		Method:   domain.MethodCard,
		Request:  domain.WebhookRequest{Query: r.URL.Query(), Header: r.Header, Body: body},
	})
	if err != nil {
		h.rejectJSON(w, r, "stripe", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"received": true})
}

func (h *WebhookHandler) Stub(w http.ResponseWriter, r *http.Request) {
	if h == nil || h.stub == nil {
		http.NotFound(w, r)
		return
	}
	body, ok := readWebhookBody(w, r)
	if !ok {
		return
	}
	_, err := h.settle.Execute(r.Context(), usecase.HandleProviderEventInput{
		Provider: h.stub,
		Request:  domain.WebhookRequest{Query: r.URL.Query(), Header: r.Header, Body: body},
	})
	if err != nil {
		h.rejectJSON(w, r, "stub", err)
		return
	}
	target := h.returnURL
	if target == "" {
		target = "/"
	}
	http.Redirect(w, r, target, http.StatusSeeOther)
}

func (h *WebhookHandler) rejectJSON(w http.ResponseWriter, r *http.Request, source string, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidSignature):
		h.rejected(r, source, "invalid_signature")
		writeError(w, http.StatusBadRequest, "invalid webhook")
	case errors.Is(err, domain.ErrUnknownPayment):
		h.rejected(r, source, "unknown_payment")
		writeError(w, http.StatusBadRequest, "invalid webhook")
	case errors.Is(err, domain.ErrAmountMismatch):
		h.rejected(r, source, "amount_mismatch")
		writeError(w, http.StatusBadRequest, "invalid webhook")
	case errors.Is(err, domain.ErrMalformedWebhook):
		h.rejected(r, source, "malformed")
		writeError(w, http.StatusBadRequest, "invalid webhook")
	case errors.Is(err, domain.ErrNotConfigured):
		writeError(w, http.StatusServiceUnavailable, "service unavailable")
	default:
		h.failed(r, source, err)
		writeError(w, http.StatusInternalServerError, "internal server error")
	}
}

func (h *WebhookHandler) rejected(r *http.Request, source, reason string) {
	h.log.Info("payment webhook rejected", "request_id", RequestIDFromContext(r.Context()), "source", source, "reason", reason)
}

func (h *WebhookHandler) failed(r *http.Request, source string, err error) {
	h.log.Error("payment webhook failed", "request_id", RequestIDFromContext(r.Context()), "source", source, "err", err.Error())
}

func readWebhookBody(w http.ResponseWriter, r *http.Request) ([]byte, bool) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "request body is too large")
			return nil, false
		}
		writeError(w, http.StatusBadRequest, "invalid webhook")
		return nil, false
	}
	return body, true
}

func writeVNPay(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, VNPayResponse{RspCode: code, Message: message})
}
