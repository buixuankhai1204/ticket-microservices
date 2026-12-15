package http

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/usecase"
)

func TestUpdateEventRejectsTrailingJSON(t *testing.T) {
	eventID := uuid.NewString()
	req := httptest.NewRequest(http.MethodPut, "/api/v1/admin/events/"+eventID, strings.NewReader(
		`{"name":"Gala","venue":"Hall","starts_at":"2030-06-01T19:00:00Z","ends_at":"2030-06-01T22:00:00Z"} {}`,
	))
	req.SetPathValue("eventID", eventID)
	res := httptest.NewRecorder()

	(&AdminEventsHandler{}).UpdateEvent(res, req)

	if res.Code != http.StatusBadRequest {
		t.Fatalf("PUT with trailing JSON returned %d %s, want 400", res.Code, res.Body)
	}
}

func TestPublishEventReturnsTheIDAndStatusAtTheTopLevel(t *testing.T) {
	eventID := uuid.New()
	handler := newStatusHandler(domain.Event{
		ID: eventID, Status: domain.EventDraft, EndsAt: time.Now().UTC().Add(time.Hour),
	}, nil)
	req := statusRequest(eventID.String())
	res := httptest.NewRecorder()

	handler.PublishEvent(res, req)

	var got map[string]json.RawMessage
	if err := json.Unmarshal(res.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if res.Code != http.StatusOK || len(got) != 2 || string(got["id"]) != `"`+eventID.String()+`"` || string(got["status"]) != `"on_sale"` {
		t.Fatalf("publish response = %d %s, want top-level id and on_sale status", res.Code, res.Body)
	}
}

func TestPauseAndResumeReturnOnlyTheirDocumentedStatus(t *testing.T) {
	for _, tc := range []struct {
		name       string
		status     domain.EventStatus
		wantStatus string
		call       func(*AdminEventsHandler, http.ResponseWriter, *http.Request)
	}{
		{
			name: "pause", status: domain.EventOnSale, wantStatus: "paused",
			call: func(h *AdminEventsHandler, w http.ResponseWriter, r *http.Request) { h.PauseEvent(w, r) },
		},
		{
			name: "resume", status: domain.EventPaused, wantStatus: "on_sale",
			call: func(h *AdminEventsHandler, w http.ResponseWriter, r *http.Request) { h.ResumeEvent(w, r) },
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			eventID := uuid.New()
			handler := newStatusHandler(domain.Event{
				ID: eventID, Status: tc.status, EndsAt: time.Now().UTC().Add(time.Hour),
			}, nil)
			req := statusRequest(eventID.String())
			res := httptest.NewRecorder()

			tc.call(handler, res, req)

			var got map[string]json.RawMessage
			if err := json.Unmarshal(res.Body.Bytes(), &got); err != nil {
				t.Fatal(err)
			}
			if res.Code != http.StatusOK || len(got) != 1 || string(got["status"]) != `"`+tc.wantStatus+`"` {
				t.Fatalf("%s response = %d %s, want only status %q", tc.name, res.Code, res.Body, tc.wantStatus)
			}
		})
	}
}

func TestPublishEventReturnsBadRequestForMalformedEventID(t *testing.T) {
	req := statusRequest("not-a-uuid")
	res := httptest.NewRecorder()

	(&AdminEventsHandler{}).PublishEvent(res, req)

	if res.Code != http.StatusBadRequest {
		t.Fatalf("publish malformed eventID returned %d %s, want 400", res.Code, res.Body)
	}
}

func TestPublishEventReturnsNotFoundForUnknownEvent(t *testing.T) {
	eventID := uuid.New()
	handler := newStatusHandler(domain.Event{}, domain.ErrNotFound)
	req := statusRequest(eventID.String())
	res := httptest.NewRecorder()

	handler.PublishEvent(res, req)

	if res.Code != http.StatusNotFound {
		t.Fatalf("publish unknown event returned %d %s, want 404", res.Code, res.Body)
	}
}

func TestUpdateEventReturnsOnlyTheEventField(t *testing.T) {
	eventID := uuid.New()
	now := time.Now().UTC()
	handler := &AdminEventsHandler{
		updateEvent: usecase.NewUpdateEventDetailsUseCase(handlerTestTransactor{}, handlerTestRepository{
			event: domain.Event{
				ID: eventID, Status: domain.EventOnSale, StartsAt: now.Add(time.Hour), EndsAt: now.Add(3 * time.Hour),
			},
		}),
	}
	input, err := json.Marshal(UpdateEventRequest{
		Name: "Updated", Venue: "New venue", StartsAt: now.Add(time.Hour), EndsAt: now.Add(2 * time.Hour),
	})
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPut, "/api/v1/admin/events/"+eventID.String(), strings.NewReader(string(input)))
	req.SetPathValue("eventID", eventID.String())
	req = req.WithContext(withAdminID(req.Context(), uuid.New()))
	res := httptest.NewRecorder()

	handler.UpdateEvent(res, req)

	var got map[string]json.RawMessage
	if err := json.Unmarshal(res.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if res.Code != http.StatusOK || len(got) != 1 || got["event"] == nil {
		t.Fatalf("edit response = %d %s, want only the event field", res.Code, res.Body)
	}
	var event EventResponse
	if err := json.Unmarshal(got["event"], &event); err != nil {
		t.Fatal(err)
	}
	if event.ID != eventID || event.Name != "Updated" || event.Status != string(domain.EventOnSale) {
		t.Fatalf("event response = %+v, want the updated event", event)
	}
}

func statusRequest(eventID string) *http.Request {
	req := httptest.NewRequest(http.MethodPost, "/api/v1/admin/events/"+eventID+"/publish", nil)
	req.SetPathValue("eventID", eventID)
	return req.WithContext(withAdminID(req.Context(), uuid.New()))
}

func newStatusHandler(event domain.Event, lockErr error) *AdminEventsHandler {
	return &AdminEventsHandler{
		changeStatus: usecase.NewChangeEventStatusUseCase(handlerTestTransactor{}, handlerTestRepository{
			event: event, lockErr: lockErr,
		}),
	}
}

type handlerTestTransactor struct{}

func (handlerTestTransactor) Begin(context.Context) (pgx.Tx, error) {
	return handlerTestTx{}, nil
}

func (handlerTestTransactor) BeginTx(context.Context, pgx.TxOptions) (pgx.Tx, error) {
	return handlerTestTx{}, nil
}

type handlerTestTx struct {
	pgx.Tx
}

func (handlerTestTx) Commit(context.Context) error {
	return nil
}

func (handlerTestTx) Rollback(context.Context) error {
	return nil
}

type handlerTestRepository struct {
	port.Repository
	event   domain.Event
	lockErr error
}

func (r handlerTestRepository) LockEvent(context.Context, pgx.Tx, uuid.UUID) (domain.Event, error) {
	return r.event, r.lockErr
}

func (handlerTestRepository) UpdateEvent(context.Context, pgx.Tx, domain.Event) error {
	return nil
}

func (handlerTestRepository) InsertEventChange(context.Context, pgx.Tx, domain.EventChange) error {
	return nil
}

func (handlerTestRepository) WriteOutbox(context.Context, pgx.Tx, domain.OutboxEvent) error {
	return nil
}
