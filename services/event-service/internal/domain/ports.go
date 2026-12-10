package domain

type EventFilter struct {
	UpcomingOnly bool
	Statuses     []EventStatus
}
