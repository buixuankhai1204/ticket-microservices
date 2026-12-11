package http

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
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
