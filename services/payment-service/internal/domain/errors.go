package domain

import "errors"

var (
	ErrInvalidPayment = errors.New("invalid payment")
	ErrInvalidEvent   = errors.New("invalid event")
)

type RepositoryError struct{ Err error }

func (e *RepositoryError) Error() string { return "repository error: " + e.Err.Error() }

func (e *RepositoryError) Unwrap() error { return e.Err }
