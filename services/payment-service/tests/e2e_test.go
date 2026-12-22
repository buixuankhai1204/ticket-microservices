//go:build e2e

package tests

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/tests/common"
)

func gateway(t *testing.T) string {
	t.Helper()
	base := os.Getenv("E2E_BASE_URL")
	if base == "" {
		t.Fatal("set E2E_BASE_URL to the Kong gateway of a running stack")
	}
	return strings.TrimRight(base, "/")
}

func e2eCall(t *testing.T, method, target string, body any, authorization string) (int, []byte, http.Header) {
	t.Helper()
	var reader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		reader = bytes.NewReader(raw)
	}
	req, err := http.NewRequest(method, target, reader)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	if authorization != "" {
		req.Header.Set("Authorization", authorization)
	}
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		t.Fatalf("%s %s: %v", method, target, err)
	}
	defer res.Body.Close()
	out, _ := io.ReadAll(res.Body)
	return res.StatusCode, out, res.Header
}

func decode(t *testing.T, raw []byte) map[string]any {
	t.Helper()
	out := map[string]any{}
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("not JSON: %s", raw)
	}
	return out
}

func TestAStubPaymentSettledThroughTheGatewayPublishesPaymentSucceededOnItsTopic(t *testing.T) {
	base := gateway(t)
	key, err := common.ReadPrivateKey(os.Getenv("E2E_JWT_PRIVATE_KEY_FILE"))
	if err != nil {
		t.Fatalf("set E2E_JWT_PRIVATE_KEY_FILE: %v", err)
	}
	adminID, err := uuid.Parse(os.Getenv("E2E_EVENT_ADMIN_USER_ID"))
	if err != nil {
		t.Fatal("set E2E_EVENT_ADMIN_USER_ID")
	}
	admin, user := common.Bearer(key, adminID), common.Bearer(key, uuid.New())

	status, raw, _ := e2eCall(t, http.MethodPost, base+"/api/v1/events", map[string]any{
		"name": "Payment e2e", "venue": "E2E Arena", "starts_at": "2031-06-01T19:00:00Z", "ends_at": "2031-06-01T22:00:00Z",
		"layout": map[string]any{"sections": []map[string]any{{"name": "A", "rows": 1, "seats_per_row": 2, "price_minor": 5000}}},
	}, admin)
	if status != http.StatusCreated {
		t.Fatalf("create event %d %s", status, raw)
	}
	eventID := decode(t, raw)["event"].(map[string]any)["id"].(string)

	status, raw, _ = e2eCall(t, http.MethodGet, base+"/api/v1/events/"+eventID+"/seats?limit=10", nil, "")
	if status != http.StatusOK {
		t.Fatalf("list seats %d %s", status, raw)
	}
	seat := decode(t, raw)["data"].([]any)[0].(map[string]any)["id"].(string)
	status, raw, _ = e2eCall(t, http.MethodPost, base+"/api/v1/bookings", map[string]any{"event_id": eventID, "seat_ids": []string{seat}}, user)
	if status != http.StatusAccepted {
		t.Fatalf("book %d %s", status, raw)
	}
	booking := decode(t, raw)["id"].(string)

	common.Eventually(t, 90*time.Second, "the booking is held", func() bool {
		_, raw, _ := e2eCall(t, http.MethodGet, base+"/api/v1/bookings/"+booking, nil, user)
		return decode(t, raw)["status"] == "held"
	})
	if status, raw, _ = e2eCall(t, http.MethodPost, base+"/api/v1/bookings/"+booking+"/checkout", nil, user); status != http.StatusAccepted {
		t.Fatalf("checkout %d %s", status, raw)
	}
	common.Eventually(t, 60*time.Second, "the payable attempt appears", func() bool {
		_, raw, _ := e2eCall(t, http.MethodGet, base+"/api/v1/payments?booking_id="+booking, nil, user)
		data, _ := decode(t, raw)["data"].([]any)
		return len(data) == 1
	})
	status, raw, _ = e2eCall(t, http.MethodPost, base+"/api/v1/payments", map[string]string{"booking_id": booking, "method": "card"}, user)
	if status != http.StatusCreated {
		t.Fatalf("pay %d %s", status, raw)
	}
	payment := decode(t, raw)
	redirect, err := url.Parse(payment["redirect_url"].(string))
	if err != nil {
		t.Fatal(err)
	}

	_, page, _ := e2eCall(t, http.MethodGet, base+redirect.Path, nil, "")
	m := regexp.MustCompile(`name="outcome" value="succeed"><input type="hidden" name="signature" value="([0-9a-f]+)"`).FindSubmatch(page)
	if m == nil {
		t.Fatalf("no signed succeed button in %s", page)
	}
	form := url.Values{"payment_id": {payment["id"].(string)}, "outcome": {"succeed"}, "signature": {string(m[1])}}
	req, _ := http.NewRequest(http.MethodPost, base+"/api/v1/payment-webhooks/stub", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := (&http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}).Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusSeeOther {
		t.Fatalf("stub webhook %d", res.StatusCode)
	}

	common.Eventually(t, 60*time.Second, "PaymentSucceeded reaches payment.events keyed by the booking", func() bool {
		for _, m := range common.ReadAllPartitions(t, "payment.events") {
			if string(m.Key) != booking || common.Header(m, "event_type") != "PaymentSucceeded" {
				continue
			}
			var body map[string]any
			return json.Unmarshal(m.Value, &body) == nil && body["payment_id"] == payment["id"] && body["method"] == "card" && body["amount_minor"] == float64(5000)
		}
		return false
	})

	common.Eventually(t, 60*time.Second, "the booking is confirmed by the PaymentSucceeded consumer", func() bool {
		_, raw, _ := e2eCall(t, http.MethodGet, base+"/api/v1/bookings/"+booking, nil, user)
		return decode(t, raw)["status"] == "confirmed"
	})
}
