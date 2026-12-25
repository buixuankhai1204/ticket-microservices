package domain

import "errors"

var (
	ErrInvalidPayment = errors.New("invalid payment")
	ErrInvalidEvent   = errors.New("invalid event")

	ErrNotFound            = errors.New("not found")
	ErrInvalidMethod       = errors.New("method must be vnpay or card")
	ErrInvalidPagination   = errors.New("limit must be at least 1 and offset must not be negative")
	ErrBookingCancelled    = errors.New("the booking was cancelled")
	ErrHoldExpired         = errors.New("the seat hold has expired")
	ErrAlreadyPaid         = errors.New("the booking is already paid")
	ErrCheckoutConflict    = errors.New("the payment attempt changed while the checkout was in progress")
	ErrProviderUnavailable = errors.New("payment provider unavailable")
)

type RepositoryError struct{ Err error }

func (e *RepositoryError) Error() string { return "repository error: " + e.Err.Error() }

func (e *RepositoryError) Unwrap() error { return e.Err }
