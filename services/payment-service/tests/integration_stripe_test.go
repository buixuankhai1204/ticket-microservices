//go:build integration

package tests

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/httpx"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/stripe"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

type recorded struct {
	Method string
	Path   string
	Header http.Header
	Form   url.Values
}

type fakeStripe struct {
	mu       sync.Mutex
	requests []recorded
	handle   func(call int, r recorded) (int, string)
}

func (f *fakeStripe) server(t *testing.T) *httptest.Server {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		form, _ := url.ParseQuery(string(raw))
		f.mu.Lock()
		rec := recorded{Method: r.Method, Path: r.URL.Path, Header: r.Header.Clone(), Form: form}
		f.requests = append(f.requests, rec)
		call := len(f.requests)
		f.mu.Unlock()
		status, body := f.handle(call, rec)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(srv.Close)
	return srv
}

func (f *fakeStripe) calls() []recorded {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]recorded(nil), f.requests...)
}

func stripeAgainst(srv *httptest.Server, now time.Time) domain.PaymentProvider {
	return stripe.New(stripe.Config{
		SecretKey: providerKey, WebhookSecret: providerKey + "w", APIURL: srv.URL, Currency: "VND",
		ReturnURL: "https://shop.test/return",
		Now:       func() time.Time { return now },
		HTTP: httpx.Options{
			MaxAttempts: 3, BreakerThreshold: 50, Timeout: time.Second,
			Sleep: func(context.Context, time.Duration) error { return nil },
		},
	})
}

func TestStripeCreateSessionPostsTheCheckoutSessionWithIdempotencyKeyAndZeroDecimalAmount(t *testing.T) {
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	fake := &fakeStripe{handle: func(int, recorded) (int, string) {
		return 200, `{"id":"cs_test_1","url":"https://checkout.stripe.test/c/cs_test_1","status":"open"}`
	}}
	p := stripeAgainst(fake.server(t), now)
	id, booking := uuid.New(), uuid.New()

	got, err := p.CreateSession(context.Background(), domain.SessionRequest{
		PaymentID: id, BookingID: booking, Amount: 250000, Currency: "VND", ExpiresAt: now.Add(10 * time.Minute),
	})
	if err != nil {
		t.Fatal(err)
	}
	if got.ProviderRef != "cs_test_1" || got.RedirectURL != "https://checkout.stripe.test/c/cs_test_1" {
		t.Fatalf("unexpected session %+v", got)
	}
	if !got.ExpiresAt.Equal(now.Add(10 * time.Minute)) {
		t.Fatalf("returned expiry must be the requested hold expiry, got %v", got.ExpiresAt)
	}
	late, err := p.CreateSession(context.Background(), domain.SessionRequest{PaymentID: id, BookingID: booking, Amount: 1, ExpiresAt: now.Add(48 * time.Hour)})
	if err != nil || !late.ExpiresAt.Equal(now.Add(48*time.Hour)) {
		t.Fatalf("returned expiry must stay the requested one, got %v %v", late.ExpiresAt, err)
	}
	sent := func(c recorded) string { return c.Form.Get("expires_at") }
	if sent(fake.calls()[0]) != strconv.FormatInt(now.Add(31*time.Minute).Unix(), 10) {
		t.Fatalf("a short hold must be sent to Stripe as 31 minutes, got %s", sent(fake.calls()[0]))
	}
	if sent(fake.calls()[1]) != strconv.FormatInt(now.Add(23*time.Hour).Unix(), 10) {
		t.Fatalf("a far expiry must be sent to Stripe as 23 hours, got %s", sent(fake.calls()[1]))
	}
	req := fake.calls()[0]
	if req.Method != http.MethodPost || req.Path != "/v1/checkout/sessions" {
		t.Fatalf("unexpected request %s %s", req.Method, req.Path)
	}
	if req.Header.Get("Idempotency-Key") != id.String() || req.Header.Get("Authorization") != "Bearer "+providerKey {
		t.Fatalf("unexpected headers %v", req.Header)
	}
	want := map[string]string{
		"mode":                                   "payment",
		"client_reference_id":                    id.String(),
		"line_items[0][price_data][currency]":    "vnd",
		"line_items[0][price_data][unit_amount]": "250000",
		"line_items[0][quantity]":                "1",
		"metadata[booking_id]":                   booking.String(),
	}
	for k, v := range want {
		if req.Form.Get(k) != v {
			t.Fatalf("form %s = %q, want %q", k, req.Form.Get(k), v)
		}
	}
}

func TestStripeCreateSessionRetriesATransientFailureWithTheSameIdempotencyKeyAndRejectsAPermanentOne(t *testing.T) {
	now := time.Now()
	fake := &fakeStripe{handle: func(call int, _ recorded) (int, string) {
		if call == 1 {
			return 503, `{}`
		}
		return 200, `{"id":"cs_2","url":"https://checkout.stripe.test/c/cs_2"}`
	}}
	p := stripeAgainst(fake.server(t), now)
	id := uuid.New()
	if _, err := p.CreateSession(context.Background(), domain.SessionRequest{PaymentID: id, Amount: 1, ExpiresAt: now.Add(time.Hour)}); err != nil {
		t.Fatal(err)
	}
	calls := fake.calls()
	if len(calls) != 2 || calls[0].Header.Get("Idempotency-Key") != calls[1].Header.Get("Idempotency-Key") {
		t.Fatalf("expected two attempts with one key, got %d", len(calls))
	}

	rejecting := &fakeStripe{handle: func(int, recorded) (int, string) { return 400, `{"error":{"message":"bad"}}` }}
	_, err := stripeAgainst(rejecting.server(t), now).CreateSession(context.Background(), domain.SessionRequest{PaymentID: id, Amount: 1, ExpiresAt: now.Add(time.Hour)})
	if err == nil || domain.IsTransientProviderError(err) || len(rejecting.calls()) != 1 {
		t.Fatalf("a 400 must be a permanent error without retry, got %v after %d calls", err, len(rejecting.calls()))
	}
}

func TestStripeQueryStatusMapsOnlyDocumentedSessionStates(t *testing.T) {
	tests := []struct {
		name          string
		body          string
		ref           string
		want          domain.ProviderOutcome
		wantErr       bool
		wantTransient bool
		wantCalls     int
	}{
		{"paid", `{"id":"cs_1","status":"complete","payment_status":"paid"}`, "cs_1", domain.OutcomePaid, false, false, 1},
		{"complete but unpaid", `{"id":"cs_1","status":"complete","payment_status":"unpaid"}`, "cs_1", domain.OutcomePending, false, false, 1},
		{"open", `{"id":"cs_1","status":"open","payment_status":"unpaid"}`, "cs_1", domain.OutcomePending, false, false, 1},
		{"expired", `{"id":"cs_1","status":"expired","payment_status":"unpaid"}`, "cs_1", domain.OutcomeExpired, false, false, 1},
		{"unknown status is transient", `{"id":"cs_1","status":"surprise","payment_status":"paid"}`, "cs_1", "", true, true, 1},
		{"no provider ref is expired without a call", `{}`, "", domain.OutcomeExpired, false, false, 0},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			fake := &fakeStripe{handle: func(int, recorded) (int, string) { return 200, tc.body }}
			got, err := stripeAgainst(fake.server(t), time.Now()).QueryStatus(context.Background(), domain.StatusQuery{ProviderRef: tc.ref})
			if (err != nil) != tc.wantErr || got != tc.want || (err != nil && domain.IsTransientProviderError(err) != tc.wantTransient) {
				t.Fatalf("got %q %v", got, err)
			}
			if len(fake.calls()) != tc.wantCalls {
				t.Fatalf("calls = %d, want %d", len(fake.calls()), tc.wantCalls)
			}
		})
	}
}

func TestStripeExpireSessionNeverReportsACompletedSessionAsExpired(t *testing.T) {
	tests := []struct {
		name    string
		expire  func() (int, string)
		session string
		wantErr error
		wantNil bool
	}{
		{"open session is expired", func() (int, string) { return 200, `{"id":"cs_1","status":"expired"}` }, "", nil, true},
		{"already expired is idempotent", func() (int, string) { return 400, `{"error":{}}` }, `{"id":"cs_1","status":"expired"}`, nil, true},
		{"completed session is not expired", func() (int, string) { return 400, `{"error":{}}` }, `{"id":"cs_1","status":"complete","payment_status":"paid"}`, domain.ErrSessionCompleted, false},
		{"expire answering complete is not expired", func() (int, string) { return 200, `{"id":"cs_1","status":"complete"}` }, "", domain.ErrSessionCompleted, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			fake := &fakeStripe{handle: func(_ int, r recorded) (int, string) {
				if strings.HasSuffix(r.Path, "/expire") {
					return tc.expire()
				}
				return 200, tc.session
			}}
			err := stripeAgainst(fake.server(t), time.Now()).ExpireSession(context.Background(), "cs_1")
			if tc.wantNil && err != nil {
				t.Fatalf("unexpected %v", err)
			}
			if tc.wantErr != nil && err != tc.wantErr {
				t.Fatalf("want %v, got %v", tc.wantErr, err)
			}
		})
	}
}

func TestStripeRefundOnlySucceedsOnAConfirmedRefundAndUsesTheIdempotencyKey(t *testing.T) {
	id := uuid.New()
	tests := []struct {
		name          string
		refund        string
		refundStatus  int
		wantErr       bool
		wantTransient bool
	}{
		{"succeeded", `{"id":"re_1","status":"succeeded"}`, 200, false, false},
		{"pending is not yet success", `{"id":"re_1","status":"pending"}`, 200, true, true},
		{"requires action is not success", `{"id":"re_1","status":"requires_action"}`, 200, true, true},
		{"unknown status is not success", `{"id":"re_1","status":"surprise"}`, 200, true, true},
		{"failed", `{"id":"re_1","status":"failed"}`, 200, true, false},
		{"already refunded elsewhere is not success", `{"error":{"code":"charge_already_refunded"}}`, 400, true, false},
		{"concurrent identical request is transient", `{"error":{"code":"idempotency_key_in_use"}}`, 409, true, true},
		{"empty body is transient", ``, 200, true, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			fake := &fakeStripe{handle: func(_ int, r recorded) (int, string) {
				if r.Method == http.MethodGet {
					return 200, `{"id":"cs_1","status":"complete","payment_status":"paid","payment_intent":"pi_1"}`
				}
				return tc.refundStatus, tc.refund
			}}
			_, err := stripeAgainst(fake.server(t), time.Now()).Refund(context.Background(), domain.RefundRequest{PaymentID: id, ProviderRef: "cs_1", Amount: 5000})
			if (err != nil) != tc.wantErr || (err != nil && domain.IsTransientProviderError(err) != tc.wantTransient) {
				t.Fatalf("got %v", err)
			}
			var post recorded
			for _, c := range fake.calls() {
				if c.Method == http.MethodPost {
					post = c
				}
			}
			if post.Path != "/v1/refunds" || post.Form.Get("payment_intent") != "pi_1" || post.Form.Get("amount") != "5000" ||
				post.Header.Get("Idempotency-Key") != "refund-"+id.String() {
				t.Fatalf("unexpected refund request %+v", post)
			}
		})
	}
}

func TestStripeRefundOfASessionThatWasNeverPaidIsRefusedWithoutCreatingARefund(t *testing.T) {
	fake := &fakeStripe{handle: func(int, recorded) (int, string) {
		return 200, `{"id":"cs_1","status":"open","payment_status":"unpaid"}`
	}}
	_, err := stripeAgainst(fake.server(t), time.Now()).Refund(context.Background(), domain.RefundRequest{PaymentID: uuid.New(), ProviderRef: "cs_1", Amount: 1})
	if err == nil || domain.IsTransientProviderError(err) {
		t.Fatalf("want a permanent error, got %v", err)
	}
	for _, c := range fake.calls() {
		if c.Method == http.MethodPost {
			t.Fatal("a refund was posted for an unpaid session")
		}
	}
}

func TestStripeCreateSessionRefusesAnotherCurrencyWithoutCallingStripe(t *testing.T) {
	fake := &fakeStripe{handle: func(int, recorded) (int, string) { return 200, `{}` }}
	now := time.Now()
	_, err := stripeAgainst(fake.server(t), now).CreateSession(context.Background(), domain.SessionRequest{PaymentID: uuid.New(), Amount: 1, Currency: "USD", ExpiresAt: now.Add(time.Hour)})
	if err == nil || domain.IsTransientProviderError(err) || len(fake.calls()) != 0 {
		t.Fatalf("want a permanent error and no call, got %v after %d calls", err, len(fake.calls()))
	}
}
