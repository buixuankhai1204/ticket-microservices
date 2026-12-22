//go:build component

package tests

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	httpadapter "github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/http"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/vnpay"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/config"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/tests/common"
)

func runtimeSecret() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

type webhookFixture struct {
	*paymentsFixture
	tap       *common.OutboxTap
	stub      *provider.Factory
	live      *provider.Factory
	liveCfg   config.Config
	stubSrv   *httptest.Server
	liveSrv   *httptest.Server
	hooksStub *httptest.Server
}

func newWebhookFixture(t *testing.T) *webhookFixture {
	t.Helper()
	f := &webhookFixture{paymentsFixture: newPaymentsFixture(t)}
	f.tap = common.TapOutbox(t, f.pool)
	f.stub = provider.NewFactory(config.Config{ProviderMode: config.ProviderModeStub, StubSecret: componentKey, PublicURL: "http://kong"})
	f.liveCfg = config.Config{
		ProviderMode: config.ProviderModeLive, Currency: "VND",
		StripeSecretKey: runtimeSecret(), StripeWebhookSecret: runtimeSecret(),
		VNPayTmnCode: "TMN", VNPayHashSecret: runtimeSecret(),
	}
	f.live = provider.NewFactory(f.liveCfg)
	f.stubSrv = f.serveHooks(t, f.stub, true)
	f.liveSrv = f.serveHooks(t, f.live, false)
	return f
}

func (f *webhookFixture) serveHooks(t *testing.T, providers *provider.Factory, withStub bool) *httptest.Server {
	t.Helper()
	var stubProvider domain.PaymentProvider
	if p := providers.Stub(); p != nil && withStub {
		stubProvider = p
	}
	hooks := httpadapter.NewWebhookHandler(usecase.NewHandleProviderEventUseCase(f.pool, f.repo), providers, stubProvider, "http://return/done", common.SilentLogger{})
	payments := httpadapter.NewPaymentHandler(
		usecase.NewCreatePaymentUseCase(f.pool, f.repo, providers, "http://return"),
		usecase.NewGetPaymentUseCase(f.pool, f.repo),
		usecase.NewListPaymentsUseCase(f.pool, f.repo),
		common.SilentLogger{}, false,
	)
	srv := httptest.NewServer(httpadapter.NewRouterWithRoutes(httpadapter.Routes{
		Health: httpadapter.NewHealthHandler(f.pool), Payments: payments, Webhooks: hooks,
		Auth: httpadapter.NewAuth(&paymentsKey.PublicKey, common.JWTIssuer),
	}))
	t.Cleanup(srv.Close)
	return srv
}

type seeded struct {
	user    uuid.UUID
	booking uuid.UUID
	payment uuid.UUID
}

func (f *webhookFixture) pending(t *testing.T, method string) seeded {
	t.Helper()
	user := uuid.New()
	booking := f.seedPayable(t, user, time.Now().UTC().Add(10*time.Minute))
	status, created := call(t, f.stubSrv, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": booking.String(), "method": method})
	if status != http.StatusCreated {
		t.Fatalf("create %d %v", status, created)
	}
	return seeded{user: user, booking: booking, payment: uuid.MustParse(created["id"].(string))}
}

func (f *webhookFixture) row(t *testing.T, id uuid.UUID) (status, refund string) {
	t.Helper()
	if err := f.pool.QueryRow(context.Background(), `SELECT status, refund_status FROM payments WHERE id = $1`, id).Scan(&status, &refund); err != nil {
		t.Fatal(err)
	}
	return
}

func (f *webhookFixture) published(t *testing.T) int {
	t.Helper()
	return len(f.tap.Types())
}

func postStub(t *testing.T, srv *httptest.Server, id uuid.UUID, outcome, signature string) *http.Response {
	t.Helper()
	body := url.Values{"payment_id": {id.String()}, "outcome": {outcome}, "signature": {signature}}.Encode()
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Post(srv.URL+"/api/v1/payment-webhooks/stub", "application/x-www-form-urlencoded", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { res.Body.Close() })
	return res
}

func (f *webhookFixture) stubSign(id uuid.UUID, outcome string) string {
	return f.stub.Stub().Sign(id, outcome)
}

func TestStubWebhookSettlesOncePublishesOnceAndRedirects(t *testing.T) {
	f := newWebhookFixture(t)
	s := f.pending(t, "card")

	if res := postStub(t, f.stubSrv, s.payment, "succeed", "00"); res.StatusCode != http.StatusBadRequest {
		t.Fatalf("bad signature %d", res.StatusCode)
	}
	if status, _ := f.row(t, s.payment); status != "pending" || f.published(t) != 0 {
		t.Fatalf("a rejected webhook wrote: %s, %d events", status, f.published(t))
	}

	for i := 0; i < 2; i++ {
		res := postStub(t, f.stubSrv, s.payment, "succeed", f.stubSign(s.payment, "succeed"))
		if res.StatusCode != http.StatusSeeOther || res.Header.Get("Location") != "http://return/done" {
			t.Fatalf("round %d: %d %q", i, res.StatusCode, res.Header.Get("Location"))
		}
	}
	if status, refund := f.row(t, s.payment); status != "succeeded" || refund != "none" {
		t.Fatalf("row %s %s", status, refund)
	}
	events := f.tap.Events()
	if len(events) != 1 || events[0].EventType != "PaymentSucceeded" || events[0].AggregateType != "payment" || events[0].AggregateID != s.booking {
		t.Fatalf("events %+v", events)
	}
	p := events[0].Payload
	if p["payment_id"] != s.payment.String() || p["booking_id"] != s.booking.String() || p["user_id"] != s.user.String() ||
		p["amount_minor"] != float64(500000) || p["currency"] != "VND" || p["method"] != "card" || p["event_id"] != events[0].ID.String() || p["occurred_at"] == nil {
		t.Fatalf("payload %v", p)
	}
}

func TestStubFailedAndExpiredOutcomesMarkTheAttemptFailedWithoutAnEvent(t *testing.T) {
	f := newWebhookFixture(t)
	for _, outcome := range []string{"fail", "expire"} {
		s := f.pending(t, "vnpay")
		if res := postStub(t, f.stubSrv, s.payment, outcome, f.stubSign(s.payment, outcome)); res.StatusCode != http.StatusSeeOther {
			t.Fatalf("%s: %d", outcome, res.StatusCode)
		}
		if status, _ := f.row(t, s.payment); status != "failed" {
			t.Fatalf("%s: %s", outcome, status)
		}
	}
	if f.published(t) != 0 {
		t.Fatalf("a failed outcome published %v", f.tap.Types())
	}
}

func TestTheStubWebhookIs404WhenTheServiceIsNotInStubMode(t *testing.T) {
	f := newWebhookFixture(t)
	res := postStub(t, f.liveSrv, uuid.New(), "succeed", "00")
	if res.StatusCode != http.StatusNotFound {
		t.Fatalf("status %d", res.StatusCode)
	}
}

func vnpayQuery(secret string, id uuid.UUID, amount int64, mutate func(url.Values)) url.Values {
	v := url.Values{
		"vnp_TmnCode": {"TMN"}, "vnp_TxnRef": {id.String()}, "vnp_Amount": {strconv.FormatInt(amount*100, 10)},
		"vnp_ResponseCode": {"00"}, "vnp_TransactionStatus": {"00"}, "vnp_TransactionNo": {"14000001"},
	}
	if mutate != nil {
		mutate(v)
	}
	keys := make([]string, 0, len(v))
	for k := range v {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, url.QueryEscape(k)+"="+url.QueryEscape(v.Get(k)))
	}
	v.Set("vnp_SecureHash", vnpay.HMACSHA512(secret, strings.Join(parts, "&")))
	return v
}

func getJSON(t *testing.T, srv *httptest.Server, path string) (int, map[string]any) {
	t.Helper()
	res, err := http.Get(srv.URL + path)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	out := map[string]any{}
	_ = json.NewDecoder(res.Body).Decode(&out)
	return res.StatusCode, out
}

func TestVNPayIPNAnswersEachCaseWithItsCodeAndSettlesOnce(t *testing.T) {
	f := newWebhookFixture(t)
	s := f.pending(t, "vnpay")
	secret := f.liveCfg.VNPayHashSecret
	ipn := func(v url.Values) string {
		status, body := getJSON(t, f.liveSrv, "/api/v1/payment-webhooks/vnpay?"+v.Encode())
		if status != http.StatusOK {
			t.Fatalf("status %d", status)
		}
		return body["RspCode"].(string)
	}

	forged := vnpayQuery(secret, s.payment, 500000, nil)
	forged.Set("vnp_SecureHash", strings.Repeat("0", 128))
	cases := []struct {
		name string
		q    url.Values
		code string
	}{
		{"bad signature", forged, "97"},
		{"unknown payment", vnpayQuery(secret, uuid.New(), 500000, nil), "01"},
		{"amount mismatch", vnpayQuery(secret, s.payment, 400000, nil), "04"},
	}
	for _, tc := range cases {
		if got := ipn(tc.q); got != tc.code {
			t.Fatalf("%s: RspCode %s, want %s", tc.name, got, tc.code)
		}
	}
	if status, _ := f.row(t, s.payment); status != "pending" || f.published(t) != 0 {
		t.Fatalf("a rejected IPN wrote: %s, %d events", status, f.published(t))
	}

	good := vnpayQuery(secret, s.payment, 500000, nil)
	if got := ipn(good); got != "00" {
		t.Fatalf("success RspCode %s", got)
	}
	if got := ipn(good); got != "02" {
		t.Fatalf("replay RspCode %s", got)
	}
	if status, refund := f.row(t, s.payment); status != "succeeded" || refund != "none" || f.published(t) != 1 {
		t.Fatalf("row %s %s, %d events", status, refund, f.published(t))
	}
}

func stripeEvent(t *testing.T, secret, eventID, kind string, id uuid.UUID, amount int64) (string, http.Header) {
	t.Helper()
	body := fmt.Sprintf(`{"id":%q,"type":%q,"data":{"object":{"id":"cs_x","client_reference_id":%q,"payment_status":"paid","amount_total":%d,"currency":"vnd"}}}`, eventID, kind, id.String(), amount)
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(ts + "." + body))
	h := http.Header{}
	h.Set("Stripe-Signature", "t="+ts+",v1="+hex.EncodeToString(mac.Sum(nil)))
	return body, h
}

func postStripe(t *testing.T, srv *httptest.Server, body string, h http.Header) (int, map[string]any) {
	t.Helper()
	req, _ := http.NewRequest(http.MethodPost, srv.URL+"/api/v1/payment-webhooks/stripe", strings.NewReader(body))
	for k, v := range h {
		req.Header[k] = v
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	out := map[string]any{}
	_ = json.NewDecoder(res.Body).Decode(&out)
	return res.StatusCode, out
}

func TestStripeWebhookRejectsBadInputWithoutWritingAndSettlesAGoodOneOnce(t *testing.T) {
	f := newWebhookFixture(t)
	s := f.pending(t, "card")
	secret := f.liveCfg.StripeWebhookSecret

	badBody, _ := stripeEvent(t, secret, "evt_a", "checkout.session.completed", s.payment, 500000)
	_, wrongKey := stripeEvent(t, runtimeSecret(), "evt_a", "checkout.session.completed", s.payment, 500000)
	wrongAmount, wrongAmountHeader := stripeEvent(t, secret, "evt_b", "checkout.session.completed", s.payment, 1)
	unknown, unknownHeader := stripeEvent(t, secret, "evt_c", "checkout.session.completed", uuid.New(), 500000)
	vnpayOnly := f.pending(t, "vnpay")
	otherMethod, otherMethodHeader := stripeEvent(t, secret, "evt_d", "checkout.session.completed", vnpayOnly.payment, 500000)
	for name, c := range map[string]struct {
		body string
		h    http.Header
	}{
		"bad signature": {badBody, wrongKey}, "amount mismatch": {wrongAmount, wrongAmountHeader},
		"unknown payment": {unknown, unknownHeader}, "payment of another method": {otherMethod, otherMethodHeader},
	} {
		if status, _ := postStripe(t, f.liveSrv, c.body, c.h); status != http.StatusBadRequest {
			t.Fatalf("%s: status %d", name, status)
		}
	}
	if status, _ := f.row(t, s.payment); status != "pending" || f.published(t) != 0 {
		t.Fatalf("a rejected webhook wrote: %s, %d events", status, f.published(t))
	}

	body, header := stripeEvent(t, secret, "evt_ok", "checkout.session.completed", s.payment, 500000)
	for i := 0; i < 2; i++ {
		if status, _ := postStripe(t, f.liveSrv, body, header); status != http.StatusOK {
			t.Fatalf("round %d: status %d", i, status)
		}
	}
	if status, _ := f.row(t, s.payment); status != "succeeded" || f.published(t) != 1 {
		t.Fatalf("row %s, %d events", status, f.published(t))
	}

	other, otherHeader := stripeEvent(t, secret, "evt_unrelated", "customer.created", uuid.New(), 1)
	if status, _ := postStripe(t, f.liveSrv, other, otherHeader); status != http.StatusOK || f.published(t) != 1 {
		t.Fatalf("an unrelated event: status %d, %d events", status, f.published(t))
	}
}

func TestAWebhookForAProviderWithoutASecretAnswers503AndAFailureAnswersAFixed500(t *testing.T) {
	f := newWebhookFixture(t)
	bare := f.serveHooks(t, provider.NewFactory(config.Config{ProviderMode: config.ProviderModeLive, Currency: "VND"}), false)
	if status, _ := postStripe(t, bare, `{}`, http.Header{}); status != http.StatusServiceUnavailable {
		t.Fatalf("not configured: %d", status)
	}

	s := f.pending(t, "card")
	body, header := stripeEvent(t, f.liveCfg.StripeWebhookSecret, "evt_db", "checkout.session.completed", s.payment, 500000)
	f.pool.Close()
	status, out := postStripe(t, f.liveSrv, body, header)
	if status != http.StatusInternalServerError || out["error"] != "internal server error" {
		t.Fatalf("db gone: %d %v", status, out)
	}
}

func (f *webhookFixture) cancelBooking(t *testing.T, s seeded) {
	t.Helper()
	_, err := usecase.NewCancelForBookingUseCase(f.pool, f.repo, "VND").Execute(context.Background(), domain.BookingCancelled{
		EventID: uuid.New(), BookingID: s.booking, UserID: s.user, TicketedEventID: uuid.New(),
	})
	if err != nil {
		t.Fatal(err)
	}
}

func (f *webhookFixture) succeed(t *testing.T, s seeded) {
	t.Helper()
	if res := postStub(t, f.stubSrv, s.payment, "succeed", f.stubSign(s.payment, "succeed")); res.StatusCode != http.StatusSeeOther {
		t.Fatalf("status %d", res.StatusCode)
	}
}

func TestALateSuccessIsStoredForRefundWithoutAnEventInEveryCancelledOrSupersededCase(t *testing.T) {
	f := newWebhookFixture(t)

	cancelled := f.pending(t, "card")
	f.cancelBooking(t, cancelled)
	f.succeed(t, cancelled)
	if status, refund := f.row(t, cancelled.payment); status != "succeeded" || refund != "pending" {
		t.Fatalf("cancelled booking: %s %s", status, refund)
	}

	superseded := f.pending(t, "vnpay")
	status, second := call(t, f.stubSrv, superseded.user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": superseded.booking.String(), "method": "card"})
	if status != http.StatusCreated {
		t.Fatalf("retry %d", status)
	}
	f.succeed(t, superseded)
	if status, refund := f.row(t, superseded.payment); status != "succeeded" || refund != "pending" {
		t.Fatalf("superseded: %s %s", status, refund)
	}
	if st, rf := f.row(t, uuid.MustParse(second["id"].(string))); st != "pending" || rf != "none" {
		t.Fatalf("the live attempt changed: %s %s", st, rf)
	}

	failedWhileOtherLive := f.pending(t, "card")
	if _, err := f.pool.Exec(context.Background(), `UPDATE payments SET status = 'failed' WHERE id = $1`, failedWhileOtherLive.payment); err != nil {
		t.Fatal(err)
	}
	_, retried := call(t, f.stubSrv, failedWhileOtherLive.user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": failedWhileOtherLive.booking.String(), "method": "card"})
	f.succeed(t, failedWhileOtherLive)
	if status, refund := f.row(t, failedWhileOtherLive.payment); status != "succeeded" || refund != "pending" {
		t.Fatalf("failed while another is pending: %s %s", status, refund)
	}
	if st, _ := f.row(t, uuid.MustParse(retried["id"].(string))); st != "pending" {
		t.Fatalf("the live attempt changed: %s", st)
	}

	if f.published(t) != 0 {
		t.Fatalf("a late success published %v", f.tap.Types())
	}
}

func TestASuccessOnAFailedOrLocallyExpiredAttemptWithNothingElseLiveSettlesAsANormalSuccess(t *testing.T) {
	f := newWebhookFixture(t)
	for _, status := range []string{"failed", "expired"} {
		s := f.pending(t, "card")
		if _, err := f.pool.Exec(context.Background(), `UPDATE payments SET status = $2 WHERE id = $1`, s.payment, status); err != nil {
			t.Fatal(err)
		}
		f.succeed(t, s)
		if got, refund := f.row(t, s.payment); got != "succeeded" || refund != "none" {
			t.Fatalf("%s: %s %s", status, got, refund)
		}
	}
	if f.published(t) != 2 {
		t.Fatalf("published %v", f.tap.Types())
	}
}

func TestSuccessAndCancellationRacingEndSucceededWithTheRefundOwedOrNotAtAll(t *testing.T) {
	f := newWebhookFixture(t)
	for i := 0; i < 8; i++ {
		s := f.pending(t, "card")
		before := f.published(t)
		var wg sync.WaitGroup
		wg.Add(2)
		go func() { defer wg.Done(); f.succeed(t, s) }()
		go func() { defer wg.Done(); f.cancelBooking(t, s) }()
		wg.Wait()

		status, refund := f.row(t, s.payment)
		if status != "succeeded" || refund != "pending" {
			t.Fatalf("round %d: %s %s", i, status, refund)
		}
		if n := f.published(t) - before; n > 1 {
			t.Fatalf("round %d published %d events", i, n)
		}
	}
}

func TestAFailedAttemptCancelledWithTheBookingStillStoresALatePaymentForRefundWithoutAnEvent(t *testing.T) {
	f := newWebhookFixture(t)
	s := f.pending(t, "card")
	if res := postStub(t, f.stubSrv, s.payment, "fail", f.stubSign(s.payment, "fail")); res.StatusCode != http.StatusSeeOther {
		t.Fatalf("fail %d", res.StatusCode)
	}
	f.cancelBooking(t, s)
	if status, _ := f.row(t, s.payment); status != "cancelled" {
		t.Fatalf("the cancellation left %s", status)
	}

	f.succeed(t, s)
	if status, refund := f.row(t, s.payment); status != "succeeded" || refund != "pending" {
		t.Fatalf("late success: %s %s", status, refund)
	}
	if f.published(t) != 0 {
		t.Fatalf("published %v", f.tap.Types())
	}
}
