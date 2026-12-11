package http

import (
	"net/http"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/usecase"
)

type AdminEventsHandler struct {
	listEvents  *usecase.ListAdminEventsUseCase
	getEvent    *usecase.GetAdminEventUseCase
	getSummary  *usecase.GetEventSummaryUseCase
	listHistory *usecase.ListEventHistoryUseCase
}

func NewAdminEventsHandler(
	listEvents *usecase.ListAdminEventsUseCase,
	getEvent *usecase.GetAdminEventUseCase,
	getSummary *usecase.GetEventSummaryUseCase,
	listHistory *usecase.ListEventHistoryUseCase,
) *AdminEventsHandler {
	return &AdminEventsHandler{listEvents: listEvents, getEvent: getEvent, getSummary: getSummary, listHistory: listHistory}
}

// @Summary		List events for admins
// @Description	Events in every status, newest first, each with its capacity and its available, reserved and booked seat counts. Filter by status (repeatable), q (name contains, any case, at most 100 characters) and when (upcoming or past). Paginated with limit/offset.
// @Tags			admin-events
// @Produce		json
// @Security		BearerAuth
// @Param			status	query		[]string	false	"only these statuses"	collectionFormat(multi)	Enums(draft, on_sale, paused, cancelled)
// @Param			q		query		string		false	"name contains this text, any case"
// @Param			when	query		string		false	"upcoming: not ended yet, past: ended"	Enums(upcoming, past)
// @Param			limit	query		int			false	"page size (default 20, max 100)"
// @Param			offset	query		int			false	"rows to skip (default 0)"
// @Success		200		{object}	PaginatedAdminEventsResponse
// @Failure		400		{object}	ErrorResponse	"unknown status or when, q too long, or invalid limit/offset"
// @Failure		401		{object}	ErrorResponse	"invalid or missing bearer token"
// @Failure		403		{object}	ErrorResponse	"caller is not listed in EVENT_ADMIN_USER_IDS"
// @Failure		500		{object}	ErrorResponse	"internal server error"
// @Router			/admin/events [get]
func (h *AdminEventsHandler) ListEvents(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	f, err := domain.NewAdminEventFilter(q["status"], q.Get("q"), q.Get("when"))
	if err != nil {
		writeDomainError(w, err)
		return
	}
	p, ok := parsePagination(w, q)
	if !ok {
		return
	}

	events, total, err := h.listEvents.Execute(r.Context(), f, p)
	if err != nil {
		writeDomainError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, ToPaginatedAdminEventsResponse(events, p, total))
}

// @Summary		Get one event for admins
// @Description	One event in any status, drafts included, with its status, cancel reason and the time of its last status change.
// @Tags			admin-events
// @Produce		json
// @Security		BearerAuth
// @Param			eventID	path		string	true	"event UUID"
// @Success		200		{object}	AdminEventResponse
// @Failure		400		{object}	ErrorResponse	"eventID is not a UUID"
// @Failure		401		{object}	ErrorResponse	"invalid or missing bearer token"
// @Failure		403		{object}	ErrorResponse	"caller is not listed in EVENT_ADMIN_USER_IDS"
// @Failure		404		{object}	ErrorResponse	"no such event"
// @Failure		500		{object}	ErrorResponse	"internal server error"
// @Router			/admin/events/{eventID} [get]
func (h *AdminEventsHandler) GetEvent(w http.ResponseWriter, r *http.Request) {
	eventID, ok := parseEventID(w, r)
	if !ok {
		return
	}

	event, err := h.getEvent.Execute(r.Context(), eventID)
	if err != nil {
		writeDomainError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, ToAdminEventResponse(event))
}

// @Summary		Summarise an event's seats
// @Description	Per section, ordered by name, and in total: the seat counts by status and the face value of booked seats in minor units, capped at the largest 64-bit integer.
// @Tags			admin-events
// @Produce		json
// @Security		BearerAuth
// @Param			eventID	path		string	true	"event UUID"
// @Success		200		{object}	EventSummaryResponse
// @Failure		400		{object}	ErrorResponse	"eventID is not a UUID"
// @Failure		401		{object}	ErrorResponse	"invalid or missing bearer token"
// @Failure		403		{object}	ErrorResponse	"caller is not listed in EVENT_ADMIN_USER_IDS"
// @Failure		404		{object}	ErrorResponse	"no such event"
// @Failure		500		{object}	ErrorResponse	"internal server error"
// @Router			/admin/events/{eventID}/summary [get]
func (h *AdminEventsHandler) GetSummary(w http.ResponseWriter, r *http.Request) {
	eventID, ok := parseEventID(w, r)
	if !ok {
		return
	}

	summary, err := h.getSummary.Execute(r.Context(), eventID)
	if err != nil {
		writeDomainError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, ToEventSummaryResponse(summary))
}

// @Summary		List an event's history
// @Description	The event's changes, newest first: action, admin id, from and to status, reason, changed fields and time. Paginated with limit/offset.
// @Tags			admin-events
// @Produce		json
// @Security		BearerAuth
// @Param			eventID	path		string	true	"event UUID"
// @Param			limit	query		int		false	"page size (default 20, max 100)"
// @Param			offset	query		int		false	"rows to skip (default 0)"
// @Success		200		{object}	PaginatedEventChangesResponse
// @Failure		400		{object}	ErrorResponse	"eventID is not a UUID, or invalid limit/offset"
// @Failure		401		{object}	ErrorResponse	"invalid or missing bearer token"
// @Failure		403		{object}	ErrorResponse	"caller is not listed in EVENT_ADMIN_USER_IDS"
// @Failure		404		{object}	ErrorResponse	"no such event"
// @Failure		500		{object}	ErrorResponse	"internal server error"
// @Router			/admin/events/{eventID}/history [get]
func (h *AdminEventsHandler) ListHistory(w http.ResponseWriter, r *http.Request) {
	eventID, ok := parseEventID(w, r)
	if !ok {
		return
	}
	p, ok := parsePagination(w, r.URL.Query())
	if !ok {
		return
	}

	changes, total, err := h.listHistory.Execute(r.Context(), eventID, p)
	if err != nil {
		writeDomainError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, ToPaginatedEventChangesResponse(changes, p, total))
}

func parseEventID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	eventID, err := uuid.Parse(r.PathValue("eventID"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "eventID must be a valid UUID")
		return uuid.Nil, false
	}
	return eventID, true
}
