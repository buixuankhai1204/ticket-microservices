//go:build component

package tests

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	kafka "github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/adapter/messaging/kafka"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/adapter/repository/postgres"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/app"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/config"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/usecase"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/tests/common"
)

type service struct {
	t         *testing.T
	url       string
	app       *app.App
	pool      *pgxpool.Pool
	tap       *common.OutboxTap
	requested *usecase.ReserveSeatUseCase
	confirmed *usecase.FinalizeSeatUseCase
	cancelled *usecase.ReleaseSeatUseCase
}

func newService(t *testing.T) *service {
	t.Helper()
	pool := common.NewDatabase(t)
	cfg := config.Config{
		KafkaBookingEventsTopic: "booking.events",
		SeatHoldTimeoutSecs:     3600,
		JWTPublicKey:            &common.JWTKey().PublicKey,
		JWTIssuer:               common.JWTIssuer,
		EventAdminUserIDs:       []uuid.UUID{common.AdminID},
	}
	application := app.New(pool, cfg, common.SilentLogger{})
	server := httptest.NewServer(application.Router)
	t.Cleanup(server.Close)
	repo := postgres.New()
	return &service{
		t: t, url: server.URL, app: application, pool: pool, tap: common.TapOutbox(t, pool),
		requested: usecase.NewReserveSeatUseCase(pool, repo),
		confirmed: usecase.NewFinalizeSeatUseCase(pool, repo),
		cancelled: usecase.NewReleaseSeatUseCase(pool, repo),
	}
}

func (s *service) call(method, path string, body any, headers ...string) (int, http.Header, []byte) {
	s.t.Helper()
	var reader io.Reader
	if body != nil {
		raw, ok := body.([]byte)
		if !ok {
			var err error
			if raw, err = json.Marshal(body); err != nil {
				s.t.Fatal(err)
			}
		}
		reader = bytes.NewReader(raw)
	}
	req, err := http.NewRequest(method, s.url+path, reader)
	if err != nil {
		s.t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	for i := 0; i+1 < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		s.t.Fatal(err)
	}
	defer res.Body.Close()
	out, _ := io.ReadAll(res.Body)
	return res.StatusCode, res.Header, out
}

func decode[T any](t *testing.T, raw []byte) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatalf("decode %s: %v", raw, err)
	}
	return v
}

func layout(rows, seatsPerRow int) map[string]any {
	return map[string]any{
		"name":      "Fest " + uuid.NewString()[:8],
		"venue":     "Park",
		"starts_at": "2030-06-01T19:00:00Z",
		"ends_at":   "2030-06-01T22:00:00Z",
		"layout": map[string]any{"sections": []map[string]any{
			{"name": "A", "rows": rows, "seats_per_row": seatsPerRow, "price_minor": 5000},
		}},
	}
}

type seat struct {
	ID     uuid.UUID `json:"id"`
	Status string    `json:"status"`
}

type seatPage struct {
	Data       []seat `json:"data"`
	Pagination struct {
		Limit   int  `json:"limit"`
		Offset  int  `json:"offset"`
		Total   int  `json:"total"`
		HasMore bool `json:"has_more"`
	} `json:"pagination"`
}

func (s *service) createEvent(rows, seatsPerRow int) uuid.UUID {
	s.t.Helper()
	status, _, body := s.call(http.MethodPost, "/api/v1/events", layout(rows, seatsPerRow), "Authorization", common.AdminBearer())
	if status != http.StatusCreated {
		s.t.Fatalf("create event = %d %s, want 201", status, body)
	}
	return decode[struct {
		Event struct {
			ID uuid.UUID `json:"id"`
		} `json:"event"`
	}](s.t, body).Event.ID
}

func (s *service) seats(eventID uuid.UUID) []seat {
	s.t.Helper()
	status, _, body := s.call(http.MethodGet, "/api/v1/events/"+eventID.String()+"/seats?limit=100", nil)
	if status != http.StatusOK {
		s.t.Fatalf("list seats = %d %s", status, body)
	}
	return decode[seatPage](s.t, body).Data
}

func (s *service) statusOf(eventID, seatID uuid.UUID) string {
	s.t.Helper()
	for _, st := range s.seats(eventID) {
		if st.ID == seatID {
			return st.Status
		}
	}
	s.t.Fatalf("seat %s not found", seatID)
	return ""
}

func (s *service) deliver(eventType string, payload any) (alreadyProcessed bool, err error) {
	s.t.Helper()
	raw, ok := payload.([]byte)
	if !ok {
		var marshalErr error
		if raw, marshalErr = json.Marshal(payload); marshalErr != nil {
			s.t.Fatal(marshalErr)
		}
	}
	ctx := context.Background()
	switch eventType {
	case "BookingRequested":
		ev, err := kafka.BookingRequestedSpec(nil).Parse(raw)
		if err != nil {
			return false, err
		}
		return s.requested.Execute(ctx, ev)
	case "BookingConfirmed":
		ev, err := kafka.BookingConfirmedSpec(nil).Parse(raw)
		if err != nil {
			return false, err
		}
		return s.confirmed.Execute(ctx, ev)
	case "BookingCancelled":
		ev, err := kafka.BookingCancelledSpec(nil).Parse(raw)
		if err != nil {
			return false, err
		}
		return s.cancelled.Execute(ctx, ev)
	}
	s.t.Fatalf("unknown event type %s", eventType)
	return false, nil
}

func (s *service) mustDeliver(eventType string, payload any) bool {
	s.t.Helper()
	already, err := s.deliver(eventType, payload)
	if err != nil {
		s.t.Fatalf("deliver %s: %v", eventType, err)
	}
	return already
}

type booking struct {
	eventID, bookingID, ticketedEventID uuid.UUID
	seatIDs                             []uuid.UUID
}

func newBooking(ticketedEventID uuid.UUID, seatIDs ...uuid.UUID) booking {
	return booking{eventID: uuid.New(), bookingID: uuid.New(), ticketedEventID: ticketedEventID, seatIDs: seatIDs}
}

func (b booking) payload() map[string]any {
	ids := make([]string, len(b.seatIDs))
	for i, id := range b.seatIDs {
		ids[i] = id.String()
	}
	now := time.Now().UTC().Format(time.RFC3339)
	return map[string]any{
		"event_id": b.eventID.String(), "booking_id": b.bookingID.String(), "user_id": uuid.NewString(),
		"ticketed_event_id": b.ticketedEventID.String(), "seat_ids": ids,
		"reason": "user_cancelled", "requested_at": now, "occurred_at": now,
	}
}

func (b booking) withNewEventID() booking {
	b.eventID = uuid.New()
	return b
}

func TestACreatedEventCanBeFetchedWithItsSeatsPaginated(t *testing.T) {
	t.Parallel()
	s := newService(t)

	status, _, body := s.call(http.MethodPost, "/api/v1/events", layout(2, 3), "Authorization", common.AdminBearer())
	if status != http.StatusCreated {
		t.Fatalf("create = %d %s, want 201", status, body)
	}
	created := decode[struct {
		Event struct {
			ID   uuid.UUID `json:"id"`
			Name string    `json:"name"`
		} `json:"event"`
		SeatCount int `json:"seat_count"`
	}](t, body)
	if created.SeatCount != 6 {
		t.Fatalf("seat_count = %d, want 6", created.SeatCount)
	}

	status, _, body = s.call(http.MethodGet, "/api/v1/events/"+created.Event.ID.String(), nil)
	if status != http.StatusOK || decode[struct{ Name string }](t, body).Name != created.Event.Name {
		t.Fatalf("get event = %d %s", status, body)
	}

	_, _, body = s.call(http.MethodGet, "/api/v1/events/"+created.Event.ID.String()+"/seats?limit=4", nil)
	first := decode[seatPage](t, body)
	if len(first.Data) != 4 || first.Pagination.Total != 6 || !first.Pagination.HasMore || first.Pagination.Limit != 4 {
		t.Fatalf("first page = %+v, want 4 rows of 6 with more to come", first.Pagination)
	}
	_, _, body = s.call(http.MethodGet, "/api/v1/events/"+created.Event.ID.String()+"/seats?limit=4&offset=4", nil)
	last := decode[seatPage](t, body)
	if len(last.Data) != 2 || last.Pagination.HasMore {
		t.Fatalf("last page = %d rows has_more %v, want 2 / false", len(last.Data), last.Pagination.HasMore)
	}
}

func TestASectionSummaryAndABookingsSeatsAreEachOneRequest(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(2, 3)
	all := s.seats(eventID)
	base := "/api/v1/events/" + eventID.String()

	status, _, body := s.call(http.MethodGet, base+"/sections", nil)
	want := `{"data":[{"name":"A","total_seats":6,"available_seats":6,"min_price_minor":5000}],"pagination":{"limit":20,"offset":0,"total":1,"has_more":false}}`
	if status != http.StatusOK || strings.TrimSpace(string(body)) != want {
		t.Fatalf("sections = %d %s, want %s", status, body, want)
	}

	for name, query := range map[string]string{
		"comma separated": "?ids=" + all[4].ID.String() + "," + all[1].ID.String(),
		"repeated":        "?ids=" + all[4].ID.String() + "&ids=" + all[1].ID.String() + "&section=A",
	} {
		status, _, body = s.call(http.MethodGet, base+"/seats"+query, nil)
		page := decode[seatPage](t, body)
		if status != http.StatusOK || page.Pagination.Total != 2 || len(page.Data) != 2 || page.Data[0].ID != all[1].ID || page.Data[1].ID != all[4].ID {
			t.Fatalf("%s ids = %d %s, want exactly those two seats", name, status, body)
		}
	}
}

func TestEventsComeBackNewestFirstInAPaginatedEnvelope(t *testing.T) {
	t.Parallel()
	s := newService(t)
	for range 3 {
		s.createEvent(1, 1)
		time.Sleep(5 * time.Millisecond)
	}

	status, _, body := s.call(http.MethodGet, "/api/v1/events?limit=2", nil)

	page := decode[struct {
		Data []struct {
			CreatedAt time.Time `json:"created_at"`
		} `json:"data"`
		Pagination struct {
			Limit, Offset, Total int
			HasMore              bool `json:"has_more"`
		} `json:"pagination"`
	}](t, body)
	if status != http.StatusOK || len(page.Data) != 2 || page.Pagination.Total != 3 || !page.Pagination.HasMore {
		t.Fatalf("page = %d %s", status, body)
	}
	if !page.Data[0].CreatedAt.After(page.Data[1].CreatedAt) {
		t.Fatalf("events are not newest first: %v then %v", page.Data[0].CreatedAt, page.Data[1].CreatedAt)
	}
}

type publicEvent struct {
	ID           uuid.UUID `json:"id"`
	Status       string    `json:"status"`
	CancelReason *string   `json:"cancel_reason"`
}

func (s *service) createEventAs(status string) publicEvent {
	s.t.Helper()
	body := layout(1, 2)
	if status != "" {
		body["status"] = status
	}
	code, _, raw := s.call(http.MethodPost, "/api/v1/events", body, "Authorization", common.AdminBearer())
	if code != http.StatusCreated {
		s.t.Fatalf("create %q event = %d %s, want 201", status, code, raw)
	}
	return decode[struct {
		Event publicEvent `json:"event"`
	}](s.t, raw).Event
}

func TestAnAdminCreatesADraftOrAnOnSaleEventAndEachRecordsWhoCreatedIt(t *testing.T) {
	t.Parallel()
	s := newService(t)

	draft := s.createEventAs("draft")
	onSale := s.createEventAs("")

	if draft.Status != "draft" || onSale.Status != "on_sale" || draft.CancelReason != nil {
		t.Fatalf("created %+v and %+v, want a draft and an on_sale event", draft, onSale)
	}
	for _, created := range []publicEvent{draft, onSale} {
		var stored, actor, action, toStatus string
		var fromStatus *string
		var changes int
		if err := s.pool.QueryRow(context.Background(),
			`SELECT e.status, c.actor_id::text, c.action, c.from_status, c.to_status, count(*) OVER ()
			 FROM events e JOIN event_changes c ON c.event_id = e.id WHERE e.id = $1`, created.ID,
		).Scan(&stored, &actor, &action, &fromStatus, &toStatus, &changes); err != nil {
			t.Fatalf("read event %s and its history: %v", created.ID, err)
		}
		if stored != created.Status || actor != common.AdminID.String() || action != "created" ||
			fromStatus != nil || toStatus != created.Status || changes != 1 {
			t.Fatalf("event %s stored %s with history (%s, %s, %v -> %s, %d rows), want one created entry by the admin",
				created.ID, stored, actor, action, fromStatus, toStatus, changes)
		}
	}
}

func TestPublicReadsHideDraftsShowEachStatusAndListOnlyWhatIsOnSaleOrPaused(t *testing.T) {
	t.Parallel()
	s := newService(t)
	draft := s.createEventAs("draft")
	onSale := s.createEventAs("on_sale")
	paused := s.createEventAs("")
	cancelled := s.createEventAs("")
	if _, err := s.pool.Exec(context.Background(),
		`UPDATE events SET status = 'paused', status_changed_at = now() WHERE id = $1`, paused.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.pool.Exec(context.Background(),
		`UPDATE events SET status = 'cancelled', cancel_reason = 'Venue flooded', status_changed_at = now() WHERE id = $1`, cancelled.ID); err != nil {
		t.Fatal(err)
	}

	for _, path := range []string{"", "/seats", "/sections"} {
		if code, _, raw := s.call(http.MethodGet, "/api/v1/events/"+draft.ID.String()+path, nil); code != http.StatusNotFound {
			t.Fatalf("GET draft%s = %d %s, want 404", path, code, raw)
		}
		if code, _, raw := s.call(http.MethodGet, "/api/v1/events/"+cancelled.ID.String()+path, nil); code != http.StatusOK {
			t.Fatalf("GET cancelled%s = %d %s, want 200", path, code, raw)
		}
	}

	code, _, raw := s.call(http.MethodGet, "/api/v1/events?limit=10", nil)
	page := decode[struct {
		Data       []publicEvent       `json:"data"`
		Pagination struct{ Total int } `json:"pagination"`
	}](t, raw)
	listed := map[uuid.UUID]string{}
	for _, e := range page.Data {
		listed[e.ID] = e.Status
	}
	want := map[uuid.UUID]string{onSale.ID: "on_sale", paused.ID: "paused"}
	if code != http.StatusOK || page.Pagination.Total != 2 || !maps.Equal(listed, want) {
		t.Fatalf("list = %d %s, want exactly the on_sale and the paused event", code, raw)
	}

	for _, tc := range []struct {
		event  publicEvent
		status string
		reason *string
	}{
		{onSale, "on_sale", nil},
		{paused, "paused", nil},
		{cancelled, "cancelled", ptr("Venue flooded")},
	} {
		code, _, raw := s.call(http.MethodGet, "/api/v1/events/"+tc.event.ID.String(), nil)
		got := decode[publicEvent](t, raw)
		if code != http.StatusOK || got.Status != tc.status || (got.CancelReason == nil) != (tc.reason == nil) ||
			(tc.reason != nil && *got.CancelReason != *tc.reason) || !strings.Contains(string(raw), `"cancel_reason":`) {
			t.Fatalf("GET %s event = %d %s, want status %s and cancel_reason %v", tc.status, code, raw, tc.status, tc.reason)
		}
	}
}

func ptr[T any](v T) *T { return &v }

func TestCreatingAnEventWithoutAnAdminTokenIsRefusedAndPersistsNothing(t *testing.T) {
	t.Parallel()
	s := newService(t)

	anonymous, _, _ := s.call(http.MethodPost, "/api/v1/events", layout(1, 1))
	outsider, _, _ := s.call(http.MethodPost, "/api/v1/events", layout(1, 1),
		"Authorization", common.Bearer(common.JWTKey(), uuid.New()))

	if anonymous != http.StatusUnauthorized || outsider != http.StatusForbidden {
		t.Fatalf("anonymous = %d, non-admin = %d, want 401 and 403", anonymous, outsider)
	}
	status, _, body := s.call(http.MethodGet, "/api/v1/events", nil)
	page := decode[struct {
		Pagination struct{ Total int } `json:"pagination"`
	}](t, body)
	if status != http.StatusOK || page.Pagination.Total != 0 {
		t.Fatalf("list = %d %s, want no events stored", status, body)
	}
}

func TestBadRequestsAreRejectedWithTheRightStatusAndPersistNothing(t *testing.T) {
	t.Parallel()
	s := newService(t)

	tests := []struct {
		name   string
		method string
		path   string
		body   any
		want   int
	}{
		{"malformed json", http.MethodPost, "/api/v1/events", []byte("{not json"), http.StatusBadRequest},
		{"empty layout", http.MethodPost, "/api/v1/events", layout(0, 0), http.StatusBadRequest},
		{"event created paused", http.MethodPost, "/api/v1/events", withStatus(layout(1, 1), "paused"), http.StatusBadRequest},
		{"event created with an unknown status", http.MethodPost, "/api/v1/events", withStatus(layout(1, 1), "live"), http.StatusBadRequest},
		{"layout whose seat count overflows", http.MethodPost, "/api/v1/events", layout(1<<32, 1<<32), http.StatusBadRequest},
		{"section name that is too long", http.MethodPost, "/api/v1/events", map[string]any{
			"name": "x", "venue": "y", "starts_at": "2030-06-01T19:00:00Z", "ends_at": "2030-06-01T22:00:00Z",
			"layout": map[string]any{"sections": []map[string]any{
				{"name": strings.Repeat("A", domain.MaxSectionNameLength+1), "rows": 1, "seats_per_row": 1},
			}},
		}, http.StatusBadRequest},
		{"body over the size limit", http.MethodPost, "/api/v1/events", []byte(`{"name":"` + strings.Repeat("a", 2<<20) + `"}`), http.StatusRequestEntityTooLarge},
		{"event that ends before it starts", http.MethodPost, "/api/v1/events", map[string]any{
			"name": "x", "venue": "y", "starts_at": "2030-06-01T22:00:00Z", "ends_at": "2030-06-01T19:00:00Z",
			"layout": map[string]any{"sections": []map[string]any{{"name": "A", "rows": 1, "seats_per_row": 1}}},
		}, http.StatusBadRequest},
		{"unknown event", http.MethodGet, "/api/v1/events/" + uuid.NewString(), nil, http.StatusNotFound},
		{"seats of an unknown event", http.MethodGet, "/api/v1/events/" + uuid.NewString() + "/seats", nil, http.StatusNotFound},
		{"event id that is not a uuid", http.MethodGet, "/api/v1/events/not-a-uuid", nil, http.StatusBadRequest},
		{"sections of an unknown event", http.MethodGet, "/api/v1/events/" + uuid.NewString() + "/sections", nil, http.StatusNotFound},
		{"empty seat id list", http.MethodGet, "/api/v1/events/" + uuid.NewString() + "/seats?ids=", nil, http.StatusBadRequest},
		{"seat id that is not a uuid", http.MethodGet, "/api/v1/events/" + uuid.NewString() + "/seats?ids=" + uuid.NewString() + ",seven", nil, http.StatusBadRequest},
		{"section name with a null byte", http.MethodGet, "/api/v1/events/" + uuid.NewString() + "/seats?section=a%00", nil, http.StatusBadRequest},
		{"page size below one", http.MethodGet, "/api/v1/events?limit=0", nil, http.StatusBadRequest},
		{"page size that is not a number", http.MethodGet, "/api/v1/events?limit=ten", nil, http.StatusBadRequest},
		{"negative offset", http.MethodGet, "/api/v1/events?offset=-1", nil, http.StatusBadRequest},
		{"deleting an event", http.MethodDelete, "/api/v1/events/" + uuid.NewString(), nil, http.StatusMethodNotAllowed},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if status, _, body := s.call(tc.method, tc.path, tc.body, "Authorization", common.AdminBearer()); status != tc.want {
				t.Fatalf("%s %s = %d %s, want %d", tc.method, tc.path, status, body, tc.want)
			}
		})
	}

	_, _, body := s.call(http.MethodGet, "/api/v1/events", nil)
	if total := decode[struct {
		Pagination struct{ Total int } `json:"pagination"`
	}](t, body).Pagination.Total; total != 0 {
		t.Fatalf("%d events were persisted by rejected requests, want 0", total)
	}
}

func withStatus(body map[string]any, status string) map[string]any {
	body["status"] = status
	return body
}

func TestABookingRequestHoldsItsSeatsAndAnnouncesSeatReserved(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 3)
	seats := s.seats(eventID)
	req := newBooking(eventID, seats[0].ID, seats[1].ID)

	s.mustDeliver("BookingRequested", req.payload())

	if s.statusOf(eventID, seats[0].ID) != "reserved" || s.statusOf(eventID, seats[1].ID) != "reserved" || s.statusOf(eventID, seats[2].ID) != "available" {
		t.Fatalf("seat statuses are wrong after the reservation")
	}
	published := s.tap.Events()
	if len(published) != 1 || published[0].EventType != "SeatReserved" || published[0].AggregateID != req.bookingID || published[0].AggregateType != "seat_reservation" {
		t.Fatalf("published = %+v, want one SeatReserved for the booking", published)
	}
	if got := published[0].Payload["seat_ids"].([]any); len(got) != 2 || got[0] != seats[0].ID.String() {
		t.Fatalf("payload seat_ids = %v", got)
	}
	if got := published[0].Payload["total_price_minor"]; got != float64(10000) {
		t.Fatalf("payload total_price_minor = %v, want the two reserved seats at 5000 each", got)
	}
}

func TestASeatCannotBeBookedTwiceAndTheLoserIsToldWhyWithoutHoldingAnythingElse(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 3)
	seats := s.seats(eventID)
	winner := newBooking(eventID, seats[0].ID)
	loser := newBooking(eventID, seats[0].ID, seats[1].ID)

	s.mustDeliver("BookingRequested", winner.payload())
	s.mustDeliver("BookingRequested", loser.payload())

	published := s.tap.Events()
	if len(published) != 2 || published[1].EventType != "SeatReservationFailed" || published[1].AggregateID != loser.bookingID || published[1].Payload["reason"] != "seat_unavailable" {
		t.Fatalf("published = %+v, want SeatReserved then SeatReservationFailed(seat_unavailable)", published)
	}
	if got := s.statusOf(eventID, seats[1].ID); got != "available" {
		t.Fatalf("seat %s = %s: a booking that conflicted on another seat must hold nothing", seats[1].ID, got)
	}

	s.mustDeliver("BookingCancelled", loser.withNewEventID().payload())
	if got := s.statusOf(eventID, seats[0].ID); got != "reserved" {
		t.Fatalf("seat = %s: cancelling a booking that never held the seat must not release it", got)
	}
}

func TestRequestsThatCannotBeMatchedToRealSeatsAreAnsweredWithTheRightReason(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 1)
	otherEvent := s.createEvent(1, 1)
	foreignSeat := s.seats(otherEvent)[0].ID

	s.mustDeliver("BookingRequested", newBooking(uuid.New(), uuid.New()).payload())
	s.mustDeliver("BookingRequested", newBooking(eventID, foreignSeat).payload())

	var reasons []any
	for _, p := range s.tap.Events() {
		if p.EventType != "SeatReservationFailed" {
			t.Fatalf("published %s, want only failures", p.EventType)
		}
		reasons = append(reasons, p.Payload["reason"])
	}
	if len(reasons) != 2 || reasons[0] != "event_not_found" || reasons[1] != "seat_not_found" {
		t.Fatalf("reasons = %v, want [event_not_found seat_not_found]", reasons)
	}
}

func TestACancellationReleasesTheSeatsAndAnOlderRequestRedeliveredAfterwardsIsIgnored(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 2)
	seats := s.seats(eventID)
	req := newBooking(eventID, seats[0].ID, seats[1].ID)

	s.mustDeliver("BookingRequested", req.payload())
	s.mustDeliver("BookingCancelled", req.withNewEventID().payload())
	if got := s.statusOf(eventID, seats[0].ID); got != "available" {
		t.Fatalf("seat = %s after the cancellation, want available", got)
	}
	publishedBefore := len(s.tap.Events())

	already := s.mustDeliver("BookingRequested", req.payload())

	if !already {
		t.Fatalf("a redelivered request must be recognised as already processed")
	}
	if got := s.statusOf(eventID, seats[0].ID); got != "available" {
		t.Fatalf("seat = %s: a redelivered request must not take the seat back", got)
	}
	if len(s.tap.Events()) != publishedBefore {
		t.Fatalf("a redelivered request published something new")
	}
}

func TestACancellationThatOvertakesItsRequestLeavesTheSeatsFreeAndNothingHeld(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 1)
	seatID := s.seats(eventID)[0].ID
	req := newBooking(eventID, seatID)

	s.mustDeliver("BookingCancelled", req.withNewEventID().payload())
	s.mustDeliver("BookingRequested", req.payload())

	var held int
	if err := s.pool.QueryRow(context.Background(),
		`SELECT COUNT(*) FROM seat_reservations WHERE booking_id = $1 AND status = 'held'`, req.bookingID).Scan(&held); err != nil {
		t.Fatal(err)
	}
	if got := s.statusOf(eventID, seatID); got != "available" || held != 0 || len(s.tap.Events()) != 0 {
		t.Fatalf("seat = %s, holds = %d, published = %v, want a free seat, no hold and nothing published", got, held, s.tap.Types())
	}
}

func TestAPaidSeatIsFinalAndALateCancellationIsRefusedInsteadOfReleasingIt(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 1)
	seatID := s.seats(eventID)[0].ID
	paid := newBooking(eventID, seatID)

	s.mustDeliver("BookingRequested", paid.payload())
	s.mustDeliver("BookingConfirmed", paid.withNewEventID().payload())
	if got := s.statusOf(eventID, seatID); got != "booked" {
		t.Fatalf("seat = %s after confirmation, want booked", got)
	}

	compensation := paid.withNewEventID().payload()
	compensation["reason"] = "reservation_timeout"
	_, err := s.deliver("BookingCancelled", compensation)

	if !errors.Is(err, domain.ErrReservationNotHeld) {
		t.Fatalf("err = %v, want ErrReservationNotHeld: a permanent rejection the consumer dead-letters", err)
	}
	if got := s.statusOf(eventID, seatID); got != "booked" {
		t.Fatalf("seat = %s: a paid seat must survive a late cancellation", got)
	}
}

func TestAnOwnersCancellationPutsAPaidSeatBackOnSaleEvenWhenItOvertakesTheConfirmation(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 2)
	seats := s.seats(eventID)
	paid, overtaken := newBooking(eventID, seats[0].ID), newBooking(eventID, seats[1].ID)

	s.mustDeliver("BookingRequested", paid.payload())
	s.mustDeliver("BookingConfirmed", paid.withNewEventID().payload())
	s.mustDeliver("BookingCancelled", paid.withNewEventID().payload())
	s.mustDeliver("BookingRequested", overtaken.payload())
	s.mustDeliver("BookingCancelled", overtaken.withNewEventID().payload())
	s.mustDeliver("BookingConfirmed", overtaken.withNewEventID().payload())

	for _, seat := range seats {
		if got := s.statusOf(eventID, seat.ID); got != "available" {
			t.Fatalf("seat %s = %s, want available", seat.ID, got)
		}
	}
	s.mustDeliver("BookingRequested", newBooking(eventID, seats[0].ID).payload())
	if got := s.statusOf(eventID, seats[0].ID); got != "reserved" {
		t.Fatalf("seat = %s, want it reserved by the next booking", got)
	}
}

func TestACancellationForTheEventOrByAnAdminPutsAPaidSeatBackOnSale(t *testing.T) {
	t.Parallel()
	for _, reason := range []string{"event_cancelled", "admin_cancelled"} {
		t.Run(reason, func(t *testing.T) {
			t.Parallel()
			s := newService(t)
			eventID := s.createEvent(1, 1)
			seatID := s.seats(eventID)[0].ID
			paid := newBooking(eventID, seatID)
			s.mustDeliver("BookingRequested", paid.payload())
			s.mustDeliver("BookingConfirmed", paid.withNewEventID().payload())

			cancellation := paid.withNewEventID().payload()
			cancellation["reason"] = reason
			s.mustDeliver("BookingCancelled", cancellation)

			var reservation string
			if err := s.pool.QueryRow(context.Background(),
				`SELECT status FROM seat_reservations WHERE booking_id = $1`, paid.bookingID).Scan(&reservation); err != nil {
				t.Fatal(err)
			}
			if got := s.statusOf(eventID, seatID); got != "available" || reservation != "released" {
				t.Fatalf("seat = %s, reservation = %s, want the paid seat available and the reservation released", got, reservation)
			}
		})
	}
}

func TestABookingRequestForAnEventThatIsNotOnSaleReservesNothingAndSaysWhy(t *testing.T) {
	t.Parallel()
	s := newService(t)
	wantReason := map[string]string{"draft": "event_not_found", "paused": "sales_paused", "cancelled": "event_cancelled"}
	var seatIDs []uuid.UUID
	for _, status := range []string{"draft", "paused", "cancelled"} {
		eventID := s.createEvent(1, 1)
		seatID := s.seats(eventID)[0].ID
		seatIDs = append(seatIDs, seatID)
		if _, err := s.pool.Exec(context.Background(), `UPDATE events SET status = $1 WHERE id = $2`, status, eventID); err != nil {
			t.Fatal(err)
		}

		s.mustDeliver("BookingRequested", newBooking(eventID, seatID).payload())

		published := s.tap.Events()
		last := published[len(published)-1]
		if last.EventType != "SeatReservationFailed" || last.Payload["reason"] != wantReason[status] {
			t.Fatalf("%s: published %s with reason %v, want SeatReservationFailed(%s)", status, last.EventType, last.Payload["reason"], wantReason[status])
		}
	}

	var touched int
	if err := s.pool.QueryRow(context.Background(),
		`SELECT (SELECT COUNT(*) FROM seats WHERE id = ANY($1) AND status <> 'available') + (SELECT COUNT(*) FROM seat_reservations)`,
		seatIDs).Scan(&touched); err != nil {
		t.Fatal(err)
	}
	if touched != 0 || len(s.tap.Events()) != 3 {
		t.Fatalf("touched = %d, published = %v, want no seat or reservation changed and three failures", touched, s.tap.Types())
	}
}

func TestAConfirmationThatArrivesBeforeItsReservationFailsCleanlyAndSucceedsWhenRedelivered(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 1)
	seatID := s.seats(eventID)[0].ID
	req := newBooking(eventID, seatID)
	confirmation := req.withNewEventID()

	_, err := s.deliver("BookingConfirmed", confirmation.payload())

	var repoErr *domain.RepositoryError
	if !errors.As(err, &repoErr) {
		t.Fatalf("err = %v, want a RepositoryError so the consumer retries", err)
	}
	if got := s.statusOf(eventID, seatID); got != "available" {
		t.Fatalf("seat = %s after an early confirmation, want untouched", got)
	}

	s.mustDeliver("BookingRequested", req.payload())
	already := s.mustDeliver("BookingConfirmed", confirmation.payload())

	if already {
		t.Fatalf("the failed attempt must not have been remembered as processed")
	}
	if got := s.statusOf(eventID, seatID); got != "booked" {
		t.Fatalf("seat = %s, want booked once the confirmation is redelivered", got)
	}
}

func TestMessagesTheServiceCannotParseNeverTouchSeats(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 1)
	seatID := s.seats(eventID)[0].ID

	tests := []struct {
		name    string
		payload any
	}{
		{"payload that is not json", []byte("{{ nope")},
		{"request without any seat", newBooking(eventID).payload()},
		{"seat id that is not a uuid", map[string]any{
			"event_id": uuid.NewString(), "booking_id": uuid.NewString(), "user_id": uuid.NewString(),
			"ticketed_event_id": eventID.String(), "seat_ids": []string{"seat-1"}, "requested_at": time.Now().Format(time.RFC3339),
		}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := s.deliver("BookingRequested", tc.payload); err == nil {
				t.Fatalf("the message was accepted")
			}
		})
	}

	if got := s.statusOf(eventID, seatID); got != "available" || len(s.tap.Events()) != 0 {
		t.Fatalf("seat = %s with %d events published: none of those messages may have an effect", got, len(s.tap.Events()))
	}
}

func TestAHoldPastTheTimeoutIsReportedAndKeptSoALateConfirmationStillBooksTheSeat(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 2)
	seats := s.seats(eventID)
	stale := newBooking(eventID, seats[0].ID)
	fresh := newBooking(eventID, seats[1].ID)
	s.mustDeliver("BookingRequested", stale.payload())
	s.mustDeliver("BookingRequested", fresh.payload())
	if _, err := s.pool.Exec(context.Background(),
		`UPDATE seat_reservations SET created_at = now() - interval '2 hours' WHERE booking_id = $1`, stale.bookingID); err != nil {
		t.Fatal(err)
	}

	oldest, total, err := s.app.ReportStaleHolds.Execute(context.Background())

	if err != nil || total != 1 || len(oldest) != 1 || oldest[0] != stale.bookingID {
		t.Fatalf("report = (%v, %d, %v), want only the stale booking", oldest, total, err)
	}
	if got := s.statusOf(eventID, seats[0].ID); got != "reserved" {
		t.Fatalf("seat = %s, want it still reserved for the confirmed booking", got)
	}
	s.mustDeliver("BookingConfirmed", stale.withNewEventID().payload())
	if got := s.statusOf(eventID, seats[0].ID); got != "booked" {
		t.Fatalf("seat = %s after the late confirmation, want booked", got)
	}
}

func TestEveryResponseCarriesARequestIdAndTheServiceReportsItselfHealthy(t *testing.T) {
	t.Parallel()
	s := newService(t)

	_, headers, _ := s.call(http.MethodGet, "/healthz", nil, "X-Request-Id", "req-123")
	if got := headers.Get("X-Request-Id"); got != "req-123" {
		t.Fatalf("X-Request-Id = %q, want the inbound id echoed", got)
	}
	_, headers, _ = s.call(http.MethodGet, "/healthz", nil)
	if _, err := uuid.Parse(headers.Get("X-Request-Id")); err != nil {
		t.Fatalf("X-Request-Id = %q, want a generated uuid", headers.Get("X-Request-Id"))
	}
	if status, _, _ := s.call(http.MethodGet, "/readyz", nil); status != http.StatusOK {
		t.Fatalf("/readyz = %d, want 200 with the database up", status)
	}
	s.call(http.MethodGet, "/api/v1/events", nil)
	status, _, body := s.call(http.MethodGet, "/metrics", nil)
	if status != http.StatusOK || !strings.Contains(string(body), "http_requests_total") {
		t.Fatalf("/metrics = %d, want the RED counters exposed", status)
	}
}

func TestWhenTheDatabaseIsGoneRequestsFailWithA500EventsFailRetryablyAndReadinessFails(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 1)
	seatID := s.seats(eventID)[0].ID
	s.pool.Close()

	_, err := s.deliver("BookingRequested", newBooking(eventID, seatID).payload())

	var repoErr *domain.RepositoryError
	if !errors.As(err, &repoErr) {
		t.Fatalf("err = %v, want a RepositoryError so the consumer retries", err)
	}
	if status, _, _ := s.call(http.MethodGet, "/readyz", nil); status != http.StatusServiceUnavailable {
		t.Fatalf("/readyz = %d, want 503", status)
	}
	if status, _, _ := s.call(http.MethodGet, "/api/v1/events", nil); status != http.StatusInternalServerError {
		t.Fatalf("GET events = %d, want 500", status)
	}
}

type adminEvent struct {
	Event struct {
		ID     uuid.UUID `json:"id"`
		Status string    `json:"status"`
	} `json:"event"`
	Status          string     `json:"status"`
	CancelReason    *string    `json:"cancel_reason"`
	StatusChangedAt *time.Time `json:"status_changed_at"`
	Seats           struct {
		Capacity, Available, Reserved, Booked int
	} `json:"seats"`
}

type adminEventPage struct {
	Data       []adminEvent `json:"data"`
	Pagination struct {
		Total   int
		HasMore bool `json:"has_more"`
	} `json:"pagination"`
}

func (s *service) createNamedEvent(name, status, startsAt, endsAt string, sections ...map[string]any) uuid.UUID {
	s.t.Helper()
	body := map[string]any{"name": name, "venue": "Park", "starts_at": startsAt, "ends_at": endsAt, "status": status,
		"layout": map[string]any{"sections": sections}}
	code, _, raw := s.call(http.MethodPost, "/api/v1/events", body, "Authorization", common.AdminBearer())
	if code != http.StatusCreated {
		s.t.Fatalf("create %s = %d %s, want 201", name, code, raw)
	}
	time.Sleep(5 * time.Millisecond)
	return decode[struct {
		Event struct {
			ID uuid.UUID `json:"id"`
		} `json:"event"`
	}](s.t, raw).Event.ID
}

func (s *service) exec(sql string, args ...any) {
	s.t.Helper()
	if _, err := s.pool.Exec(context.Background(), sql, args...); err != nil {
		s.t.Fatalf("%s: %v", sql, err)
	}
}

func (s *service) setSeatStatus(eventID uuid.UUID, section string, position int, status string) {
	s.t.Helper()
	s.exec(`UPDATE seats SET status = $4 WHERE id = (
		SELECT id FROM seats WHERE event_id = $1 AND section = $2 ORDER BY number OFFSET $3 LIMIT 1)`,
		eventID, section, position, status)
}

func (s *service) adminGet(path string) (int, []byte) {
	s.t.Helper()
	code, _, raw := s.call(http.MethodGet, "/api/v1/admin/events"+path, nil, "Authorization", common.AdminBearer())
	return code, raw
}

func section(name string, seats int, priceMinor int64) map[string]any {
	return map[string]any{"name": name, "rows": 1, "seats_per_row": seats, "price_minor": priceMinor}
}

func TestAdminsListEventsOfEveryStatusWithSeatCountsFilteredByStatusNameAndTime(t *testing.T) {
	t.Parallel()
	s := newService(t)
	jazz := s.createNamedEvent("100% Jazz", "draft", "2030-06-01T19:00:00Z", "2030-06-01T22:00:00Z", section("A", 3, 5000))
	club := s.createNamedEvent("1000 jazz club", "on_sale", "2030-07-01T19:00:00Z", "2030-07-01T22:00:00Z", section("A", 1, 5000))
	rock := s.createNamedEvent("Rock", "on_sale", "2020-06-01T19:00:00Z", "2020-06-01T22:00:00Z", section("A", 2, 5000))
	s.exec(`UPDATE events SET status = 'cancelled', cancel_reason = 'Storm', status_changed_at = now() WHERE id = $1`, rock)
	s.setSeatStatus(jazz, "A", 0, "reserved")
	s.setSeatStatus(jazz, "A", 1, "booked")

	for _, tc := range []struct {
		query string
		want  []uuid.UUID
	}{
		{"", []uuid.UUID{rock, club, jazz}},
		{"?q=JAZZ", []uuid.UUID{club, jazz}},
		{"?q=100%25", []uuid.UUID{jazz}},
		{"?q=_", nil},
		{"?status=draft&status=cancelled", []uuid.UUID{rock, jazz}},
		{"?when=past", []uuid.UUID{rock}},
		{"?when=upcoming&status=on_sale", []uuid.UUID{club}},
	} {
		code, raw := s.adminGet(tc.query)
		page := decode[adminEventPage](t, raw)
		var got []uuid.UUID
		for _, e := range page.Data {
			got = append(got, e.Event.ID)
		}
		if code != http.StatusOK || page.Pagination.Total != len(tc.want) || !slices.Equal(got, tc.want) {
			t.Fatalf("list%s = %d %s, want %v newest first", tc.query, code, raw, tc.want)
		}
	}

	code, raw := s.adminGet("?limit=1&offset=2")
	page := decode[adminEventPage](t, raw)
	if code != http.StatusOK || len(page.Data) != 1 || page.Data[0].Event.ID != jazz || page.Pagination.Total != 3 || page.Pagination.HasMore {
		t.Fatalf("last page = %d %s, want only the draft", code, raw)
	}
	counts := page.Data[0].Seats
	if page.Data[0].Event.Status != "draft" || counts.Capacity != 3 || counts.Available != 1 || counts.Reserved != 1 || counts.Booked != 1 {
		t.Fatalf("draft = %+v, want 3 seats: one available, one reserved, one booked", page.Data[0])
	}
}

func TestAnAdminReadsEventsInAnyStatusTheirSeatSummaryAndTheirHistoryNewestFirst(t *testing.T) {
	t.Parallel()
	s := newService(t)
	draft := s.createNamedEvent("Gala", "draft", "2030-06-01T19:00:00Z", "2030-06-01T22:00:00Z",
		section("A", 2, 5000), section("B", 1, 7000))
	cancelled := s.createNamedEvent("Fair", "", "2030-06-01T19:00:00Z", "2030-06-01T22:00:00Z", section("A", 1, 100))
	s.exec(`UPDATE events SET status = 'cancelled', cancel_reason = 'Venue flooded', status_changed_at = now() WHERE id = $1`, cancelled)
	s.setSeatStatus(draft, "A", 0, "booked")
	s.setSeatStatus(draft, "A", 1, "reserved")
	s.setSeatStatus(draft, "B", 0, "booked")

	code, raw := s.adminGet("/" + draft.String())
	got := decode[adminEvent](t, raw)
	if code != http.StatusOK || got.Event.ID != draft || got.Status != "draft" || got.CancelReason != nil || got.StatusChangedAt != nil ||
		!strings.Contains(string(raw), `"status_changed_at":null`) {
		t.Fatalf("draft = %d %s, want it readable with no status change yet", code, raw)
	}
	code, raw = s.adminGet("/" + cancelled.String())
	got = decode[adminEvent](t, raw)
	if code != http.StatusOK || got.Event.ID != cancelled || got.Status != "cancelled" || got.CancelReason == nil || *got.CancelReason != "Venue flooded" || got.StatusChangedAt == nil {
		t.Fatalf("cancelled = %d %s, want its reason and the time of the change", code, raw)
	}

	code, raw = s.adminGet("/" + draft.String() + "/summary")
	want := `{"sections":[` +
		`{"name":"A","capacity":2,"available":0,"reserved":1,"booked":1,"booked_value_minor":5000},` +
		`{"name":"B","capacity":1,"available":0,"reserved":0,"booked":1,"booked_value_minor":7000}],` +
		`"totals":{"capacity":3,"available":0,"reserved":1,"booked":2,"booked_value_minor":12000}}`
	if code != http.StatusOK || strings.TrimSpace(string(raw)) != want {
		t.Fatalf("summary = %d %s, want %s", code, raw, want)
	}

	for i, action := range []string{"published", "updated", "paused"} {
		s.exec(`INSERT INTO event_changes (id, event_id, actor_id, action, from_status, to_status, changed_fields, occurred_at)
			VALUES ($1, $2, $3, $4, 'on_sale', 'on_sale', $5, now() + make_interval(secs => $6))`,
			uuid.New(), draft, common.AdminID, action, []string{"venue"}, float64(i+1))
	}
	type changePage struct {
		Data []struct {
			Action        string   `json:"action"`
			ActorID       string   `json:"actor_id"`
			ChangedFields []string `json:"changed_fields"`
		} `json:"data"`
		Pagination struct {
			Total   int
			HasMore bool `json:"has_more"`
		} `json:"pagination"`
	}
	var actions []string
	for _, query := range []string{"?limit=3", "?limit=3&offset=3"} {
		code, raw = s.adminGet("/" + draft.String() + "/history" + query)
		page := decode[changePage](t, raw)
		if code != http.StatusOK || page.Pagination.Total != 4 || page.Pagination.HasMore != (query == "?limit=3") {
			t.Fatalf("history%s = %d %s, want 4 entries in two pages", query, code, raw)
		}
		for _, c := range page.Data {
			if c.ActorID != common.AdminID.String() || c.ChangedFields == nil {
				t.Fatalf("history entry %+v, want the admin and a changed_fields list", c)
			}
			actions = append(actions, c.Action)
		}
	}
	if !slices.Equal(actions, []string{"paused", "updated", "published", "created"}) {
		t.Fatalf("history = %v, want newest first", actions)
	}
}

func TestAdminEventRoutesRefuseCallersWithoutAdminRightsAndRejectBadRequests(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createEvent(1, 1)
	known := "/api/v1/admin/events/" + eventID.String()
	unknown := "/api/v1/admin/events/" + uuid.NewString()
	forgedKey := common.NewRSAKey()

	for _, path := range []string{"/api/v1/admin/events", known, known + "/summary", known + "/history"} {
		anonymous, headers, _ := s.call(http.MethodGet, path, nil)
		buyer, _, _ := s.call(http.MethodGet, path, nil, "Authorization", common.Bearer(common.JWTKey(), uuid.New()))
		forged, _, _ := s.call(http.MethodGet, path, nil, "Authorization", common.Bearer(forgedKey, common.AdminID))
		if anonymous != http.StatusUnauthorized || forged != http.StatusUnauthorized || buyer != http.StatusForbidden ||
			headers.Get("WWW-Authenticate") != "Bearer" {
			t.Fatalf("GET %s: anonymous %d, forged %d, buyer %d, want 401, 401 and 403", path, anonymous, forged, buyer)
		}
	}

	for _, tc := range []struct {
		path string
		want int
	}{
		{"/api/v1/admin/events?status=live", http.StatusBadRequest},
		{"/api/v1/admin/events?when=soon", http.StatusBadRequest},
		{"/api/v1/admin/events?q=" + url.QueryEscape(strings.Repeat("a", domain.MaxEventSearchLength+1)), http.StatusBadRequest},
		{"/api/v1/admin/events?q=a%00", http.StatusBadRequest},
		{"/api/v1/admin/events?q=" + url.QueryEscape(strings.Repeat("é", domain.MaxEventSearchLength)), http.StatusOK},
		{"/api/v1/admin/events?limit=-1", http.StatusBadRequest},
		{"/api/v1/admin/events/not-a-uuid", http.StatusBadRequest},
		{known + "/history?offset=x", http.StatusBadRequest},
		{unknown, http.StatusNotFound},
		{unknown + "/summary", http.StatusNotFound},
		{unknown + "/history", http.StatusNotFound},
	} {
		if code, _, raw := s.call(http.MethodGet, tc.path, nil, "Authorization", common.AdminBearer()); code != tc.want {
			t.Fatalf("GET %s = %d %s, want %d", tc.path, code, raw, tc.want)
		}
	}
}

func (s *service) adminWrite(method, path string, body any) (int, []byte) {
	s.t.Helper()
	code, _, raw := s.call(method, "/api/v1/admin/events"+path, body, "Authorization", common.AdminBearer())
	return code, raw
}

func TestAnAdminPublishesPausesResumesAndEditsAnEventAndEachChangeIsRecorded(t *testing.T) {
	t.Parallel()
	s := newService(t)
	eventID := s.createNamedEvent("Gala", "draft", "2030-06-01T19:00:00Z", "2030-06-01T22:00:00Z", section("A", 2, 5000))
	id := eventID.String()
	details := func(name string) map[string]any {
		return map[string]any{"name": name, "description": "", "venue": "Park",
			"starts_at": "2030-06-01T19:00:00Z", "ends_at": "2030-06-01T22:00:00Z"}
	}

	steps := []struct {
		method, path string
		body         any
		want         int
		status       string
	}{
		{http.MethodPost, "/" + id + "/publish", nil, http.StatusOK, "on_sale"},
		{http.MethodPost, "/" + id + "/publish", nil, http.StatusConflict, ""},
		{http.MethodPost, "/" + id + "/pause", nil, http.StatusOK, "paused"},
		{http.MethodPost, "/" + id + "/pause", nil, http.StatusConflict, ""},
		{http.MethodPost, "/" + id + "/resume", nil, http.StatusOK, "on_sale"},
		{http.MethodPut, "/" + id, details("Gala Night"), http.StatusOK, "on_sale"},
		{http.MethodPut, "/" + id, map[string]any{"name": "Gala", "venue": "Park", "starts_at": "2019-06-01T19:00:00Z", "ends_at": "2019-06-01T22:00:00Z"}, http.StatusBadRequest, ""},
		{http.MethodPost, "/" + uuid.NewString() + "/publish", nil, http.StatusNotFound, ""},
	}
	for _, step := range steps {
		code, raw := s.adminWrite(step.method, step.path, step.body)
		if code != step.want {
			t.Fatalf("%s %s = %d %s, want %d", step.method, step.path, code, raw, step.want)
		}
		if step.status != "" {
			var gotStatus string
			switch {
			case step.method == http.MethodPut:
				got := decode[struct {
					Event struct {
						ID     uuid.UUID `json:"id"`
						Status string    `json:"status"`
					} `json:"event"`
				}](t, raw)
				if got.Event.ID != eventID {
					t.Fatalf("PUT %s returned event id %s, want %s", step.path, got.Event.ID, eventID)
				}
				gotStatus = got.Event.Status
			case strings.HasSuffix(step.path, "/publish"):
				got := decode[struct {
					ID     uuid.UUID `json:"id"`
					Status string    `json:"status"`
				}](t, raw)
				if got.ID != eventID {
					t.Fatalf("POST %s returned id %s, want %s", step.path, got.ID, eventID)
				}
				gotStatus = got.Status
			default:
				gotStatus = decode[struct {
					Status string `json:"status"`
				}](t, raw).Status
			}
			if gotStatus != step.status {
				t.Fatalf("%s %s answered %s, want status %s", step.method, step.path, raw, step.status)
			}
		}
	}

	code, raw := s.adminGet("/" + id + "/history")
	type entry struct {
		Action        string    `json:"action"`
		ActorID       uuid.UUID `json:"actor_id"`
		FromStatus    *string   `json:"from_status"`
		ToStatus      *string   `json:"to_status"`
		ChangedFields []string  `json:"changed_fields"`
	}
	var got []string
	for _, e := range decode[struct {
		Data []entry `json:"data"`
	}](t, raw).Data {
		if e.ActorID != common.AdminID {
			t.Fatalf("history entry %+v not by the admin", e)
		}
		got = append(got, strings.Join([]string{e.Action, ptrText(e.FromStatus), ptrText(e.ToStatus), strings.Join(e.ChangedFields, ",")}, "|"))
	}
	want := []string{"updated|||name", "resumed|paused|on_sale|", "paused|on_sale|paused|", "published|draft|on_sale|", "created||draft|"}
	if code != http.StatusOK || !slices.Equal(got, want) {
		t.Fatalf("history = %d %v, want %v", code, got, want)
	}
}

func ptrText(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func TestAnEventThatIsCancelledOrHasEndedRefusesEveryLifecycleChangeAndKeepsItsState(t *testing.T) {
	t.Parallel()
	s := newService(t)
	cancelled := s.createNamedEvent("Fair", "", "2030-06-01T19:00:00Z", "2030-06-01T22:00:00Z", section("A", 1, 100))
	s.exec(`UPDATE events SET status = 'cancelled', cancel_reason = 'Venue flooded', status_changed_at = now() WHERE id = $1`, cancelled)
	id := cancelled.String()

	for _, path := range []string{"/" + id + "/publish", "/" + id + "/pause", "/" + id + "/resume"} {
		if code, raw := s.adminWrite(http.MethodPost, path, nil); code != http.StatusConflict {
			t.Fatalf("POST %s on a cancelled event = %d %s, want 409", path, code, raw)
		}
	}
	edit := map[string]any{"name": "Renamed", "venue": "Park", "starts_at": "2030-06-01T19:00:00Z", "ends_at": "2030-06-01T22:00:00Z"}
	if code, raw := s.adminWrite(http.MethodPut, "/"+id, edit); code != http.StatusConflict {
		t.Fatalf("PUT on a cancelled event = %d %s, want 409", code, raw)
	}

	var status, name string
	var changes int
	if err := s.pool.QueryRow(context.Background(),
		`SELECT e.status, e.name, (SELECT count(*) FROM event_changes WHERE event_id = e.id) FROM events e WHERE e.id = $1`, cancelled,
	).Scan(&status, &name, &changes); err != nil {
		t.Fatal(err)
	}
	if status != "cancelled" || name != "Fair" || changes != 1 {
		t.Fatalf("after the refusals the event is %s %q with %d history rows, want cancelled, Fair and only its creation", status, name, changes)
	}
}

func TestCancellingAnEventRecordsWhyAndAnnouncesItOnce(t *testing.T) {
	t.Parallel()
	s := newService(t)
	onSale := s.createEvent(1, 1)
	draft := s.createEventAs("draft").ID
	cancel := func(id uuid.UUID) string { return "/" + id.String() + "/cancel" }
	because := map[string]any{"reason": " The venue is flooded "}

	path := "/api/v1/admin/events" + cancel(onSale)
	anonymous, _, _ := s.call(http.MethodPost, path, because)
	buyer, _, _ := s.call(http.MethodPost, path, because, "Authorization", common.Bearer(common.JWTKey(), uuid.New()))
	if anonymous != http.StatusUnauthorized || buyer != http.StatusForbidden {
		t.Fatalf("POST %s: anonymous %d, buyer %d, want 401 and 403", path, anonymous, buyer)
	}
	for _, step := range []struct {
		path string
		body any
		want int
	}{
		{cancel(onSale), []byte(`{`), http.StatusBadRequest},
		{cancel(onSale), map[string]any{}, http.StatusBadRequest},
		{cancel(onSale), map[string]any{"reason": strings.Repeat("a", domain.MaxCancelReasonLength+1)}, http.StatusBadRequest},
		{"/not-a-uuid/cancel", because, http.StatusBadRequest},
		{cancel(uuid.New()), because, http.StatusNotFound},
		{cancel(draft), because, http.StatusConflict},
		{cancel(onSale), because, http.StatusOK},
		{cancel(onSale), because, http.StatusConflict},
	} {
		code, raw := s.adminWrite(http.MethodPost, step.path, step.body)
		if code != step.want {
			t.Fatalf("POST %s with %v = %d %s, want %d", step.path, step.body, code, raw, step.want)
		}
		if code == http.StatusOK && decode[struct {
			Status string `json:"status"`
		}](t, raw).Status != "cancelled" {
			t.Fatalf("POST %s answered %s, want status cancelled", step.path, raw)
		}
	}

	_, _, raw := s.call(http.MethodGet, "/api/v1/events/"+onSale.String(), nil)
	public := decode[publicEvent](t, raw)
	if public.Status != "cancelled" || public.CancelReason == nil || *public.CancelReason != "The venue is flooded" {
		t.Fatalf("public read = %s, want cancelled with the trimmed reason", raw)
	}

	_, raw = s.adminGet("/" + onSale.String() + "/history")
	history := decode[struct {
		Data []struct {
			Action     string    `json:"action"`
			ActorID    uuid.UUID `json:"actor_id"`
			FromStatus *string   `json:"from_status"`
			ToStatus   *string   `json:"to_status"`
			Reason     *string   `json:"reason"`
		} `json:"data"`
	}](t, raw).Data
	if len(history) != 2 || history[0].Action != "cancelled" || history[0].ActorID != common.AdminID ||
		ptrText(history[0].FromStatus) != "on_sale" || ptrText(history[0].ToStatus) != "cancelled" ||
		ptrText(history[0].Reason) != "The venue is flooded" {
		t.Fatalf("history = %s, want the cancellation by the admin with its reason above the creation", raw)
	}

	published := s.tap.Events()
	if len(published) != 1 {
		t.Fatalf("published = %v, want one EventCancelled", s.tap.Types())
	}
	got := published[0]
	if got.EventType != "EventCancelled" || got.AggregateType != "event" || got.AggregateID != onSale ||
		got.Payload["event_id"] != got.ID.String() || got.Payload["ticketed_event_id"] != onSale.String() ||
		got.Payload["reason"] != "The venue is flooded" || got.Payload["cancelled_at"] == nil {
		t.Fatalf("published %+v, want EventCancelled for %s", got, onSale)
	}
}

func TestOnlyMovingTheDatesOfAnEventOnSaleOrPausedAnnouncesARescheduling(t *testing.T) {
	t.Parallel()
	s := newService(t)
	const (
		start, end      = "2030-06-01T19:00:00Z", "2030-06-01T22:00:00Z"
		later, laterEnd = "2030-07-01T19:00:00Z", "2030-07-01T22:00:00Z"
		latest          = "2030-07-01T23:00:00Z"
	)
	gala := s.createNamedEvent("Gala", "", start, end, section("A", 1, 100))
	draft := s.createNamedEvent("Fair", "draft", start, end, section("A", 1, 100))

	edit := func(id uuid.UUID, name, venue, startsAt, endsAt string, want int) {
		t.Helper()
		code, raw := s.adminWrite(http.MethodPut, "/"+id.String(),
			map[string]any{"name": name, "description": "", "venue": venue, "starts_at": startsAt, "ends_at": endsAt})
		if code != want {
			t.Fatalf("PUT %s %s %s %s = %d %s, want %d", name, venue, startsAt, endsAt, code, raw, want)
		}
	}
	edit(gala, "Gala Night", "Hall", start, end, http.StatusOK)
	edit(gala, "Gala Night", "Hall", start, end, http.StatusOK)
	edit(draft, "Fair", "Park", later, laterEnd, http.StatusOK)
	edit(gala, "Gala Night", "Hall", end, start, http.StatusBadRequest)
	if published := s.tap.Types(); len(published) != 0 {
		t.Fatalf("published = %v before any date of an event on sale moved, want nothing", published)
	}

	edit(gala, "Gala Ball", "Arena", later, laterEnd, http.StatusOK)
	if code, raw := s.adminWrite(http.MethodPost, "/"+gala.String()+"/pause", nil); code != http.StatusOK {
		t.Fatalf("pause = %d %s, want 200", code, raw)
	}
	edit(gala, "Gala Ball", "Arena", later, latest, http.StatusOK)

	published := s.tap.Events()
	if len(published) != 2 {
		t.Fatalf("published = %v, want one EventRescheduled per moved date", s.tap.Types())
	}
	for i, want := range []map[string]any{
		{"old_starts_at": start, "old_ends_at": end, "new_starts_at": later, "new_ends_at": laterEnd},
		{"old_starts_at": later, "old_ends_at": laterEnd, "new_starts_at": later, "new_ends_at": latest},
	} {
		got := published[i]
		want["event_id"], want["ticketed_event_id"] = got.ID.String(), gala.String()
		want["name"], want["venue"] = "Gala Ball", "Arena"
		rescheduledAt, _ := got.Payload["rescheduled_at"].(string)
		if _, err := time.Parse(time.RFC3339Nano, rescheduledAt); err != nil {
			t.Fatalf("rescheduled_at = %q: %v", rescheduledAt, err)
		}
		want["rescheduled_at"] = rescheduledAt
		if got.EventType != "EventRescheduled" || got.AggregateType != "event" || got.AggregateID != gala || !maps.Equal(got.Payload, want) {
			t.Fatalf("published %+v, want EventRescheduled for %s with %v", got, gala, want)
		}
	}
}
