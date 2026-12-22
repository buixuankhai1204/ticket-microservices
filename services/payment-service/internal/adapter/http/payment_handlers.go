package http

import (
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"strconv"
	"strings"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
)

const maxBodyBytes = 1 << 20

type PaymentHandler struct {
	create            *usecase.CreatePaymentUseCase
	get               *usecase.GetPaymentUseCase
	list              *usecase.ListPaymentsUseCase
	log               logger.Logger
	trustProxyHeaders bool
}

func NewPaymentHandler(create *usecase.CreatePaymentUseCase, get *usecase.GetPaymentUseCase, list *usecase.ListPaymentsUseCase, log logger.Logger, trustProxyHeaders bool) *PaymentHandler {
	return &PaymentHandler{create: create, get: get, list: list, log: log, trustProxyHeaders: trustProxyHeaders}
}

func (h *PaymentHandler) Create(w http.ResponseWriter, r *http.Request) {
	userID, ok := UserIDFrom(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "invalid or missing bearer token")
		return
	}
	var req CreatePaymentRequest
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	if err := dec.Decode(&req); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "request body is too large")
			return
		}
		writeError(w, http.StatusBadRequest, "request body must be valid JSON")
		return
	}
	bookingID, err := uuid.Parse(req.BookingID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "booking_id must be a valid UUID")
		return
	}

	res, err := h.create.Execute(r.Context(), usecase.CreatePaymentInput{
		UserID:    userID,
		BookingID: bookingID,
		Method:    req.Method,
		ClientIP:  clientIP(r, h.trustProxyHeaders),
	})
	if err != nil {
		h.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, ToPaymentResponse(res.Payment, res.RedirectURL))
}

func (h *PaymentHandler) Get(w http.ResponseWriter, r *http.Request) {
	userID, ok := UserIDFrom(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "invalid or missing bearer token")
		return
	}
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "id must be a valid UUID")
		return
	}
	p, err := h.get.Execute(r.Context(), userID, id)
	if err != nil {
		h.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, ToPaymentResponse(p, ""))
}

func (h *PaymentHandler) List(w http.ResponseWriter, r *http.Request) {
	userID, ok := UserIDFrom(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "invalid or missing bearer token")
		return
	}
	q := r.URL.Query()
	page, ok := parsePagination(w, q.Get("limit"), q.Get("offset"))
	if !ok {
		return
	}
	var bookingID *uuid.UUID
	if v := q.Get("booking_id"); v != "" {
		id, err := uuid.Parse(v)
		if err != nil {
			writeError(w, http.StatusBadRequest, "booking_id must be a valid UUID")
			return
		}
		bookingID = &id
	}
	payments, total, err := h.list.Execute(r.Context(), userID, bookingID, page)
	if err != nil {
		h.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, ToPaginatedPaymentsResponse(payments, page, total))
}

func parsePagination(w http.ResponseWriter, rawLimit, rawOffset string) (domain.Pagination, bool) {
	limit, offset := domain.DefaultLimit, 0
	if rawLimit != "" {
		n, err := strconv.Atoi(rawLimit)
		if err != nil {
			writeError(w, http.StatusBadRequest, "limit must be an integer")
			return domain.Pagination{}, false
		}
		limit = n
	}
	if rawOffset != "" {
		n, err := strconv.Atoi(rawOffset)
		if err != nil {
			writeError(w, http.StatusBadRequest, "offset must be an integer")
			return domain.Pagination{}, false
		}
		offset = n
	}
	p, err := domain.NewPagination(limit, offset)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return domain.Pagination{}, false
	}
	return p, true
}

func clientIP(r *http.Request, trustProxyHeaders bool) string {
	if trustProxyHeaders {
		if v := forwardedIP(r); v != "" {
			return v
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func forwardedIP(r *http.Request) string {
	if v := strings.TrimSpace(r.Header.Get("X-Real-IP")); v != "" {
		return v
	}
	if v, _, _ := strings.Cut(r.Header.Get("X-Forwarded-For"), ","); strings.TrimSpace(v) != "" {
		return strings.TrimSpace(v)
	}
	return ""
}

func (h *PaymentHandler) writeDomainError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, domain.ErrNotFound):
		writeError(w, http.StatusNotFound, "not found")
	case errors.Is(err, domain.ErrInvalidMethod), errors.Is(err, domain.ErrInvalidPagination):
		writeError(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, domain.ErrBookingCancelled), errors.Is(err, domain.ErrHoldExpired), errors.Is(err, domain.ErrAlreadyPaid), errors.Is(err, domain.ErrCheckoutConflict):
		writeError(w, http.StatusConflict, err.Error())
	case errors.Is(err, domain.ErrProviderUnavailable):
		h.log.Error("payment provider call failed", "request_id", RequestIDFromContext(r.Context()), "err", err.Error())
		writeError(w, http.StatusBadGateway, "payment provider unavailable")
	default:
		h.log.Error("payment request failed", "request_id", RequestIDFromContext(r.Context()), "err", err.Error())
		writeError(w, http.StatusInternalServerError, "internal server error")
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, ErrorResponse{Error: msg})
}
