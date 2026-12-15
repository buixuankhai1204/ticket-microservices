package domain

import "errors"

var (
	ErrNotFound = errors.New("resource not found")

	ErrInvalidEvent = errors.New("invalid event")

	ErrInvalidEventStatus = errors.New("status must be draft or on_sale")

	ErrInvalidTransition = errors.New("the event's status does not allow this action")

	ErrEventNotEditable = errors.New("the event is cancelled or has ended")

	ErrInvalidCancelReason = errors.New("reason must be 1 to 500 characters")

	ErrInvalidSeat = errors.New("invalid seat")

	ErrSeatUnavailable = errors.New("seat unavailable")

	ErrReservationNotHeld = errors.New("seat reservation is not held")

	ErrInvalidPagination = errors.New("invalid pagination")

	ErrInvalidSeatFilter = errors.New("invalid seat filter")

	ErrInvalidEventFilter = errors.New("invalid event filter")

	ErrEventRequiresSeats = errors.New("event requires at least one seat")

	ErrInvalidLayout = errors.New("invalid seat layout")

	ErrLayoutTooLarge = errors.New("seat layout exceeds the per-event maximum")
)

type RepositoryError struct{ Err error }

func (e *RepositoryError) Error() string { return "repository error: " + e.Err.Error() }

func (e *RepositoryError) Unwrap() error { return e.Err }
