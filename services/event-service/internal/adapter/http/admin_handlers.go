package http

import (
	"encoding/json"
	"io"
	"net/http"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/usecase"
)

type AdminEventsHandler struct {
	listEvents   *usecase.ListAdminEventsUseCase
	getEvent     *usecase.GetAdminEventUseCase
	getSummary   *usecase.GetEventSummaryUseCase
	listHistory  *usecase.ListEventHistoryUseCase
	updateEvent  *usecase.UpdateEventDetailsUseCase
	changeStatus *usecase.ChangeEventStatusUseCase
	cancelEvent  *usecase.CancelEventUseCase
}

func NewAdminEventsHandler(
	listEvents *usecase.ListAdminEventsUseCase,
	getEvent *usecase.GetAdminEventUseCase,
	getSummary *usecase.GetEventSummaryUseCase,
	listHistory *usecase.ListEventHistoryUseCase,
	updateEvent *usecase.UpdateEventDetailsUseCase,
	changeStatus *usecase.ChangeEventStatusUseCase,
	cancelEvent *usecase.CancelEventUseCase,
) *AdminEventsHandler {
	return &AdminEventsHandler{
		listEvents: listEvents, getEvent: getEvent, getSummary: getSummary, listHistory: listHistory,
		updateEvent: updateEvent, changeStatus: changeStatus, cancelEvent: cancelEvent,
	}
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

// @Summary		Edit an event's details
// @Description	Replaces the name, description, venue and dates of an event that is not cancelled and has not ended. ends_at must be after now. Each save is recorded in the history with the fields it changed.
// @Tags			admin-events
// @Accept			json
// @Produce		json
// @Security		BearerAuth
// @Param			eventID	path		string				true	"event UUID"
// @Param			body	body		UpdateEventRequest	true	"the new details"
// @Success		200		{object}	UpdatedEventResponse
// @Failure		400		{object}	ErrorResponse	"eventID is not a UUID, malformed body, or invalid details or ends_at not after now"
// @Failure		401		{object}	ErrorResponse	"invalid or missing bearer token"
// @Failure		403		{object}	ErrorResponse	"caller is not listed in EVENT_ADMIN_USER_IDS"
// @Failure		404		{object}	ErrorResponse	"no such event"
// @Failure		409		{object}	ErrorResponse	"the event is cancelled or has ended"
// @Failure		500		{object}	ErrorResponse	"internal server error"
// @Router			/admin/events/{eventID} [put]
func (h *AdminEventsHandler) UpdateEvent(w http.ResponseWriter, r *http.Request) {
	eventID, ok := parseEventID(w, r)
	if !ok {
		return
	}
	var req UpdateEventRequest
	if !decodeSingleJSON(w, r, maxCreateEventBodyBytes, &req) {
		return
	}
	adminID, ok := AdminIDFrom(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "invalid or missing bearer token")
		return
	}

	event, err := h.updateEvent.Execute(r.Context(), usecase.UpdateEventDetailsInput{
		EventID:     eventID,
		Name:        req.Name,
		Description: req.Description,
		Venue:       req.Venue,
		StartsAt:    req.StartsAt,
		EndsAt:      req.EndsAt,
		ActorID:     adminID,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, UpdatedEventResponse{Event: ToEventResponse(event)})
}

// @Summary		Publish a draft event
// @Description	Moves a draft that has not ended on sale. Recorded in the history.
// @Tags			admin-events
// @Produce		json
// @Security		BearerAuth
// @Param			eventID	path		string	true	"event UUID"
// @Success		200		{object}	PublishedEventResponse
// @Failure		400		{object}	ErrorResponse	"eventID is not a UUID"
// @Failure		401		{object}	ErrorResponse	"invalid or missing bearer token"
// @Failure		403		{object}	ErrorResponse	"caller is not listed in EVENT_ADMIN_USER_IDS"
// @Failure		404		{object}	ErrorResponse	"no such event"
// @Failure		409		{object}	ErrorResponse	"the event is not a draft, or has ended"
// @Failure		500		{object}	ErrorResponse	"internal server error"
// @Router			/admin/events/{eventID}/publish [post]
func (h *AdminEventsHandler) PublishEvent(w http.ResponseWriter, r *http.Request) {
	h.changeEventStatus(w, r, domain.EventChangePublished)
}

// @Summary		Pause sales for an event
// @Description	Moves an on-sale event that has not ended to paused. Reservations already holding the event's lock finish first; later ones are refused. Recorded in the history.
// @Tags			admin-events
// @Produce		json
// @Security		BearerAuth
// @Param			eventID	path		string	true	"event UUID"
// @Success		200		{object}	EventStatusResponse
// @Failure		400		{object}	ErrorResponse	"eventID is not a UUID"
// @Failure		401		{object}	ErrorResponse	"invalid or missing bearer token"
// @Failure		403		{object}	ErrorResponse	"caller is not listed in EVENT_ADMIN_USER_IDS"
// @Failure		404		{object}	ErrorResponse	"no such event"
// @Failure		409		{object}	ErrorResponse	"the event is not on sale, or has ended"
// @Failure		500		{object}	ErrorResponse	"internal server error"
// @Router			/admin/events/{eventID}/pause [post]
func (h *AdminEventsHandler) PauseEvent(w http.ResponseWriter, r *http.Request) {
	h.changeEventStatus(w, r, domain.EventChangePaused)
}

// @Summary		Resume sales for an event
// @Description	Moves a paused event that has not ended back on sale. Recorded in the history.
// @Tags			admin-events
// @Produce		json
// @Security		BearerAuth
// @Param			eventID	path		string	true	"event UUID"
// @Success		200		{object}	EventStatusResponse
// @Failure		400		{object}	ErrorResponse	"eventID is not a UUID"
// @Failure		401		{object}	ErrorResponse	"invalid or missing bearer token"
// @Failure		403		{object}	ErrorResponse	"caller is not listed in EVENT_ADMIN_USER_IDS"
// @Failure		404		{object}	ErrorResponse	"no such event"
// @Failure		409		{object}	ErrorResponse	"the event is not paused, or has ended"
// @Failure		500		{object}	ErrorResponse	"internal server error"
// @Router			/admin/events/{eventID}/resume [post]
func (h *AdminEventsHandler) ResumeEvent(w http.ResponseWriter, r *http.Request) {
	h.changeEventStatus(w, r, domain.EventChangeResumed)
}

// @Summary		Cancel an event
// @Description	Cancels an on-sale or paused event that has not ended, for good. The reason is shown on the public event page. Publishes EventCancelled, which cancels the event's bookings. Recorded in the history.
// @Tags			admin-events
// @Accept			json
// @Produce		json
// @Security		BearerAuth
// @Param			eventID	path		string				true	"event UUID"
// @Param			body	body		CancelEventRequest	true	"why the event is cancelled"
// @Success		200		{object}	EventStatusResponse
// @Failure		400		{object}	ErrorResponse	"eventID is not a UUID, malformed body, or a reason that is empty or longer than 500 characters"
// @Failure		401		{object}	ErrorResponse	"invalid or missing bearer token"
// @Failure		403		{object}	ErrorResponse	"caller is not listed in EVENT_ADMIN_USER_IDS"
// @Failure		404		{object}	ErrorResponse	"no such event"
// @Failure		409		{object}	ErrorResponse	"the event is a draft, already cancelled or has ended"
// @Failure		500		{object}	ErrorResponse	"internal server error"
// @Router			/admin/events/{eventID}/cancel [post]
func (h *AdminEventsHandler) CancelEvent(w http.ResponseWriter, r *http.Request) {
	eventID, ok := parseEventID(w, r)
	if !ok {
		return
	}
	var req CancelEventRequest
	if !decodeSingleJSON(w, r, maxCancelEventBodyBytes, &req) {
		return
	}
	adminID, ok := AdminIDFrom(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "invalid or missing bearer token")
		return
	}

	event, err := h.cancelEvent.Execute(r.Context(), usecase.CancelEventInput{
		EventID: eventID,
		Reason:  req.Reason,
		ActorID: adminID,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, EventStatusResponse{Status: string(event.Status)})
}

func (h *AdminEventsHandler) changeEventStatus(w http.ResponseWriter, r *http.Request, action domain.EventChangeAction) {
	eventID, ok := parseEventID(w, r)
	if !ok {
		return
	}
	adminID, ok := AdminIDFrom(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "invalid or missing bearer token")
		return
	}

	event, err := h.changeStatus.Execute(r.Context(), usecase.ChangeEventStatusInput{
		EventID: eventID,
		Action:  action,
		ActorID: adminID,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}

	if action == domain.EventChangePublished {
		writeJSON(w, http.StatusOK, PublishedEventResponse{ID: event.ID, Status: string(event.Status)})
		return
	}
	writeJSON(w, http.StatusOK, EventStatusResponse{Status: string(event.Status)})
}

const maxCancelEventBodyBytes = 8 << 10

func decodeSingleJSON(w http.ResponseWriter, r *http.Request, maxBytes int64, into any) bool {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBytes))
	if err := decoder.Decode(into); err != nil {
		writeError(w, http.StatusBadRequest, "request body must be valid JSON")
		return false
	}
	if err := decoder.Decode(&struct{}{}); err != io.EOF {
		writeError(w, http.StatusBadRequest, "request body must be valid JSON")
		return false
	}
	return true
}

func parseEventID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	eventID, err := uuid.Parse(r.PathValue("eventID"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "eventID must be a valid UUID")
		return uuid.Nil, false
	}
	return eventID, true
}
