package http

import (
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
)

type AdminEventResponse struct {
	EventResponse
	StatusChangedAt *time.Time `json:"status_changed_at" extensions:"x-nullable"`
}

type SeatCountsResponse struct {
	Capacity  int `json:"capacity"`
	Available int `json:"available"`
	Reserved  int `json:"reserved"`
	Booked    int `json:"booked"`
}

type AdminEventListItem struct {
	AdminEventResponse
	Seats SeatCountsResponse `json:"seats"`
}

type PaginatedAdminEventsResponse struct {
	Data       []AdminEventListItem `json:"data"`
	Pagination PaginationMeta       `json:"pagination"`
}

type SectionSeatsResponse struct {
	Name string `json:"name,omitempty"`
	SeatCountsResponse
	BookedValueMinor int64 `json:"booked_value_minor"`
}

type EventSummaryResponse struct {
	Sections []SectionSeatsResponse `json:"sections"`
	Totals   SectionSeatsResponse   `json:"totals"`
}

type EventChangeResponse struct {
	ID            uuid.UUID `json:"id"`
	Action        string    `json:"action" enums:"created,updated,published,paused,resumed,cancelled"`
	ActorID       uuid.UUID `json:"actor_id"`
	FromStatus    *string   `json:"from_status" extensions:"x-nullable"`
	ToStatus      *string   `json:"to_status" extensions:"x-nullable"`
	Reason        *string   `json:"reason" extensions:"x-nullable"`
	ChangedFields []string  `json:"changed_fields"`
	OccurredAt    time.Time `json:"occurred_at"`
}

type PaginatedEventChangesResponse struct {
	Data       []EventChangeResponse `json:"data"`
	Pagination PaginationMeta        `json:"pagination"`
}

func ToAdminEventResponse(e domain.Event) AdminEventResponse {
	return AdminEventResponse{EventResponse: ToEventResponse(e), StatusChangedAt: e.StatusChangedAt}
}

func toSeatCountsResponse(c domain.SeatCounts) SeatCountsResponse {
	return SeatCountsResponse{Capacity: c.Capacity, Available: c.Available, Reserved: c.Reserved, Booked: c.Booked}
}

func ToPaginatedAdminEventsResponse(events []domain.AdminEvent, p domain.Pagination, total int) PaginatedAdminEventsResponse {
	data := make([]AdminEventListItem, 0, len(events))
	for _, e := range events {
		data = append(data, AdminEventListItem{AdminEventResponse: ToAdminEventResponse(e.Event), Seats: toSeatCountsResponse(e.Seats)})
	}
	return PaginatedAdminEventsResponse{Data: data, Pagination: toPaginationMeta(p, len(data), total)}
}

func toSectionSeatsResponse(s domain.SectionSeats) SectionSeatsResponse {
	return SectionSeatsResponse{Name: s.Name, SeatCountsResponse: toSeatCountsResponse(s.SeatCounts), BookedValueMinor: s.BookedValueMinor}
}

func ToEventSummaryResponse(s domain.EventSummary) EventSummaryResponse {
	sections := make([]SectionSeatsResponse, 0, len(s.Sections))
	for _, section := range s.Sections {
		sections = append(sections, toSectionSeatsResponse(section))
	}
	return EventSummaryResponse{Sections: sections, Totals: toSectionSeatsResponse(s.Totals)}
}

func ToEventChangeResponse(c domain.EventChange) EventChangeResponse {
	fields := c.ChangedFields
	if fields == nil {
		fields = []string{}
	}
	return EventChangeResponse{
		ID:            c.ID,
		Action:        string(c.Action),
		ActorID:       c.ActorID,
		FromStatus:    (*string)(c.FromStatus),
		ToStatus:      (*string)(c.ToStatus),
		Reason:        c.Reason,
		ChangedFields: fields,
		OccurredAt:    c.OccurredAt,
	}
}

func ToPaginatedEventChangesResponse(changes []domain.EventChange, p domain.Pagination, total int) PaginatedEventChangesResponse {
	data := make([]EventChangeResponse, 0, len(changes))
	for _, c := range changes {
		data = append(data, ToEventChangeResponse(c))
	}
	return PaginatedEventChangesResponse{Data: data, Pagination: toPaginationMeta(p, len(data), total)}
}
