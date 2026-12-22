//go:build component

package tests

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	httpadapter "github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/http"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/repository/postgres"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/config"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/tests/common"
)

var paymentsKey = common.NewRSAKey()

type paymentsFixture struct {
	pool *pgxpool.Pool
	repo *postgres.Repository
}

func newPaymentsFixture(t *testing.T) *paymentsFixture {
	t.Helper()
	return &paymentsFixture{pool: common.NewDatabase(t), repo: postgres.New()}
}

func (f *paymentsFixture) serve(t *testing.T, failCreate bool) *httptest.Server {
	t.Helper()
	return f.serveWith(t, provider.NewFactory(config.Config{ProviderMode: config.ProviderModeStub, StubSecret: componentKey, PublicURL: "http://kong", StubFailCreate: failCreate}))
}

func (f *paymentsFixture) serveWith(t *testing.T, providers domain.ProviderRegistry) *httptest.Server {
	t.Helper()
	return f.serveWithRepo(t, providers, f.repo)
}

func (f *paymentsFixture) serveWithRepo(t *testing.T, providers domain.ProviderRegistry, repo port.Repository) *httptest.Server {
	t.Helper()
	handler := httpadapter.NewPaymentHandler(
		usecase.NewCreatePaymentUseCase(f.pool, repo, providers, "http://return"),
		usecase.NewGetPaymentUseCase(f.pool, repo),
		usecase.NewListPaymentsUseCase(f.pool, repo),
		common.SilentLogger{},
		false,
	)
	srv := httptest.NewServer(httpadapter.NewRouterWithRoutes(httpadapter.Routes{
		Health:   httpadapter.NewHealthHandler(f.pool),
		Payments: handler,
		Auth:     httpadapter.NewAuth(&paymentsKey.PublicKey, common.JWTIssuer),
	}))
	t.Cleanup(srv.Close)
	return srv
}

func (f *paymentsFixture) seedPayable(t *testing.T, user uuid.UUID, hold time.Time) uuid.UUID {
	t.Helper()
	booking := uuid.New()
	_, err := usecase.NewRecordPayableUseCase(f.pool, f.repo).Execute(context.Background(), domain.BookingPaymentRequested{
		EventID: uuid.New(), BookingID: booking, UserID: user, TicketedEventID: uuid.New(),
		AmountMinor: 500000, Currency: "VND", HoldExpiresAt: hold,
	})
	if err != nil {
		t.Fatal(err)
	}
	return booking
}

func (f *paymentsFixture) attempts(t *testing.T, booking uuid.UUID) map[int]string {
	t.Helper()
	rows, err := f.pool.Query(context.Background(), `SELECT attempt, status FROM payments WHERE booking_id = $1`, booking)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	out := map[int]string{}
	for rows.Next() {
		var n int
		var s string
		if err := rows.Scan(&n, &s); err != nil {
			t.Fatal(err)
		}
		out[n] = s
	}
	return out
}

func call(t *testing.T, srv *httptest.Server, user uuid.UUID, method, path string, body any) (int, map[string]any) {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&buf).Encode(body)
	}
	req, err := http.NewRequest(method, srv.URL+path, &buf)
	if err != nil {
		t.Fatal(err)
	}
	if user != uuid.Nil {
		req.Header.Set("Authorization", common.Bearer(paymentsKey, user))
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

func TestOwnerPaysThenReadsTheAttemptByIdAndInTheFilteredList(t *testing.T) {
	f := newPaymentsFixture(t)
	srv := f.serve(t, false)
	user := uuid.New()
	hold := time.Now().UTC().Add(10 * time.Minute).Truncate(time.Microsecond)
	booking := f.seedPayable(t, user, hold)

	status, created := call(t, srv, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": booking.String(), "method": "vnpay"})
	if status != http.StatusCreated || created["status"] != "pending" || created["redirect_url"] == "" || created["method"] != "vnpay" {
		t.Fatalf("create %d %v", status, created)
	}
	if _, leaked := created["provider_ref"]; leaked {
		t.Fatalf("response carries provider data: %v", created)
	}
	id := created["id"].(string)

	var session time.Time
	var ref string
	if err := f.pool.QueryRow(context.Background(), `SELECT session_expires_at, provider_ref FROM payments WHERE id = $1`, id).Scan(&session, &ref); err != nil {
		t.Fatal(err)
	}
	if !session.Equal(hold) || ref != id {
		t.Fatalf("session_expires_at %v provider_ref %q", session, ref)
	}

	status, got := call(t, srv, user, http.MethodGet, "/api/v1/payments/"+id, nil)
	if status != http.StatusOK || got["id"] != id || got["redirect_url"] != nil {
		t.Fatalf("get %d %v", status, got)
	}
	status, list := call(t, srv, user, http.MethodGet, "/api/v1/payments?booking_id="+booking.String()+"&limit=1", nil)
	meta := list["pagination"].(map[string]any)
	if status != http.StatusOK || len(list["data"].([]any)) != 1 || meta["total"] != float64(1) || meta["has_more"] != false {
		t.Fatalf("list %d %v", status, list)
	}
}

func TestAnotherUserSeesNothingOfTheBookingOrItsPayments(t *testing.T) {
	f := newPaymentsFixture(t)
	srv := f.serve(t, false)
	owner, stranger := uuid.New(), uuid.New()
	booking := f.seedPayable(t, owner, time.Now().Add(10*time.Minute))
	_, created := call(t, srv, owner, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": booking.String(), "method": "card"})
	id := created["id"].(string)

	if status, _ := call(t, srv, stranger, http.MethodGet, "/api/v1/payments/"+id, nil); status != http.StatusNotFound {
		t.Fatalf("get status %d", status)
	}
	status, list := call(t, srv, stranger, http.MethodGet, "/api/v1/payments?booking_id="+booking.String(), nil)
	if status != http.StatusOK || len(list["data"].([]any)) != 0 {
		t.Fatalf("list %d %v", status, list)
	}
	other := f.seedPayable(t, owner, time.Now().Add(10*time.Minute))
	if status, _ := call(t, srv, stranger, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": other.String(), "method": "card"}); status != http.StatusNotFound {
		t.Fatalf("post status %d", status)
	}
	if got := f.attempts(t, other); got[1] != "payable" || len(got) != 1 {
		t.Fatalf("attempts %v", got)
	}
}

func TestRefusalsWriteNothingAndAFailedAttemptIsRetriedAsTheNextOne(t *testing.T) {
	f := newPaymentsFixture(t)
	good, down := f.serve(t, false), f.serve(t, true)
	user := uuid.New()
	hold := time.Now().Add(10 * time.Minute)

	bad := f.seedPayable(t, user, hold)
	if status, _ := call(t, good, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": bad.String(), "method": "paypal"}); status != http.StatusBadRequest {
		t.Fatalf("unknown method status %d", status)
	}
	if status, _ := call(t, good, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": uuid.NewString(), "method": "card"}); status != http.StatusNotFound {
		t.Fatalf("unknown booking status %d", status)
	}

	expired := f.seedPayable(t, user, time.Now().Add(-time.Minute))
	if status, _ := call(t, good, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": expired.String(), "method": "card"}); status != http.StatusConflict {
		t.Fatalf("expired hold status %d", status)
	}
	if got := f.attempts(t, expired); got[1] != "payable" || len(got) != 1 {
		t.Fatalf("attempts after refusal %v", got)
	}

	cancelled := f.seedPayable(t, user, hold)
	if _, err := usecase.NewCancelForBookingUseCase(f.pool, f.repo, "VND").Execute(context.Background(), domain.BookingCancelled{EventID: uuid.New(), BookingID: cancelled, UserID: user}); err != nil {
		t.Fatal(err)
	}
	if status, _ := call(t, good, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": cancelled.String(), "method": "card"}); status != http.StatusConflict {
		t.Fatalf("cancelled booking status %d", status)
	}

	status, _ := call(t, down, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": bad.String(), "method": "card"})
	if status != http.StatusBadGateway {
		t.Fatalf("provider down status %d", status)
	}
	var reason string
	if err := f.pool.QueryRow(context.Background(), `SELECT failure_reason FROM payments WHERE booking_id = $1 AND attempt = 1 AND status = 'failed'`, bad).Scan(&reason); err != nil || reason != "provider_unavailable" {
		t.Fatalf("failed attempt reason %q err %v", reason, err)
	}

	status, retried := call(t, good, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": bad.String(), "method": "card"})
	if status != http.StatusCreated || retried["attempt"] != float64(2) {
		t.Fatalf("retry %d %v", status, retried)
	}

	if _, err := f.pool.Exec(context.Background(), `UPDATE payments SET status = 'succeeded' WHERE id = $1`, retried["id"]); err != nil {
		t.Fatal(err)
	}
	if status, _ := call(t, good, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": bad.String(), "method": "vnpay"}); status != http.StatusConflict {
		t.Fatalf("paid booking status %d", status)
	}
}

func TestTwoCheckoutsAtOnceLeaveExactlyOneLiveAttempt(t *testing.T) {
	f := newPaymentsFixture(t)
	srv := f.serve(t, false)
	user := uuid.New()
	booking := f.seedPayable(t, user, time.Now().Add(10*time.Minute))

	var wg sync.WaitGroup
	var created atomic.Int32
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			status, _ := call(t, srv, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": booking.String(), "method": "card"})
			if status != http.StatusCreated && status != http.StatusConflict {
				t.Errorf("status %d", status)
			}
			if status == http.StatusCreated {
				created.Add(1)
			}
		}()
	}
	wg.Wait()
	if created.Load() < 1 {
		t.Fatal("no checkout succeeded")
	}

	live := 0
	for _, s := range f.attempts(t, booking) {
		if s == "pending" {
			live++
		}
	}
	if live != 1 {
		t.Fatalf("live attempts %d in %v", live, f.attempts(t, booking))
	}
}

func TestPaymentRoutesRequireABearerToken(t *testing.T) {
	f := newPaymentsFixture(t)
	srv := f.serve(t, false)
	if status, _ := call(t, srv, uuid.Nil, http.MethodGet, "/api/v1/payments", nil); status != http.StatusUnauthorized {
		t.Fatalf("status %d", status)
	}
}

type gatedProvider struct {
	domain.PaymentProvider
	entered chan struct{}
	release chan struct{}
	once    sync.Once
	mu      sync.Mutex
	expired []string
}

func (g *gatedProvider) CreateSession(ctx context.Context, req domain.SessionRequest) (domain.Session, error) {
	first := false
	g.once.Do(func() { first = true })
	if first {
		close(g.entered)
		<-g.release
	}
	return g.PaymentProvider.CreateSession(ctx, req)
}

func (g *gatedProvider) ExpireSession(_ context.Context, ref string) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.expired = append(g.expired, ref)
	return nil
}

func (g *gatedProvider) expiredRefs() []string {
	g.mu.Lock()
	defer g.mu.Unlock()
	return append([]string(nil), g.expired...)
}

type gatedRegistry struct{ p domain.PaymentProvider }

func (r gatedRegistry) For(domain.Method) (domain.PaymentProvider, error) { return r.p, nil }

func TestCheckoutThatLosesTheRaceToASecondOneAnswers409AndExpiresItsSession(t *testing.T) {
	f := newPaymentsFixture(t)
	stubbed, err := provider.NewFactory(config.Config{ProviderMode: config.ProviderModeStub, StubSecret: componentKey, PublicURL: "http://kong"}).For(domain.MethodCard)
	if err != nil {
		t.Fatal(err)
	}
	gate := &gatedProvider{PaymentProvider: stubbed, entered: make(chan struct{}), release: make(chan struct{})}
	srv := f.serveWith(t, gatedRegistry{gate})
	user := uuid.New()
	booking := f.seedPayable(t, user, time.Now().Add(10*time.Minute))

	type result struct {
		status int
		body   map[string]any
	}
	first := make(chan result, 1)
	go func() {
		status, body := call(t, srv, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": booking.String(), "method": "card"})
		first <- result{status, body}
	}()
	<-gate.entered

	status, second := call(t, srv, user, http.MethodPost, "/api/v1/payments", map[string]string{"booking_id": booking.String(), "method": "card"})
	if status != http.StatusCreated || second["attempt"] != float64(2) {
		t.Fatalf("second %d %v", status, second)
	}
	close(gate.release)

	got := <-first
	if got.status != http.StatusConflict || got.body["redirect_url"] != nil {
		t.Fatalf("first %d %v", got.status, got.body)
	}
	if refs := gate.expiredRefs(); len(refs) != 1 {
		t.Fatalf("expired sessions %v", refs)
	}
	if attempts := f.attempts(t, booking); attempts[1] != "cancelled" || attempts[2] != "pending" {
		t.Fatalf("attempts %v", attempts)
	}
}

type gatedCancelRepo struct {
	*postgres.Repository
	entered chan struct{}
	release chan struct{}
}

func (g *gatedCancelRepo) CancelAttempt(ctx context.Context, tx pgx.Tx, id uuid.UUID, reason string, now time.Time) (string, error) {
	close(g.entered)
	<-g.release
	return g.Repository.CancelAttempt(ctx, tx, id, reason, now)
}

func TestCheckoutStoringItsRefWhileASecondOneIsAboutToCancelItAnswers409AndExpiresItsSession(t *testing.T) {
	f := newPaymentsFixture(t)
	stubbed, err := provider.NewFactory(config.Config{ProviderMode: config.ProviderModeStub, StubSecret: componentKey, PublicURL: "http://kong"}).For(domain.MethodCard)
	if err != nil {
		t.Fatal(err)
	}
	gate := &gatedProvider{PaymentProvider: stubbed, entered: make(chan struct{}), release: make(chan struct{})}
	loser := f.serveWith(t, gatedRegistry{gate})
	cancelGate := &gatedCancelRepo{Repository: f.repo, entered: make(chan struct{}), release: make(chan struct{})}
	superseder := f.serveWithRepo(t, gatedRegistry{gate}, cancelGate)
	user := uuid.New()
	booking := f.seedPayable(t, user, time.Now().Add(10*time.Minute))
	body := map[string]string{"booking_id": booking.String(), "method": "card"}

	type result struct {
		status int
		body   map[string]any
	}
	first := make(chan result, 1)
	go func() {
		status, out := call(t, loser, user, http.MethodPost, "/api/v1/payments", body)
		first <- result{status, out}
	}()
	<-gate.entered

	second := make(chan result, 1)
	go func() {
		status, out := call(t, superseder, user, http.MethodPost, "/api/v1/payments", body)
		second <- result{status, out}
	}()
	<-cancelGate.entered

	close(gate.release)
	common.Eventually(t, 10*time.Second, "the first checkout waiting for the booking lock", func() bool {
		var waiting int
		_ = f.pool.QueryRow(context.Background(), `SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND wait_event = 'advisory'`).Scan(&waiting)
		return waiting > 0
	})
	close(cancelGate.release)

	lost, won := <-first, <-second
	if lost.status != http.StatusConflict || lost.body["redirect_url"] != nil {
		t.Fatalf("first %d %v", lost.status, lost.body)
	}
	if won.status != http.StatusCreated || won.body["attempt"] != float64(2) {
		t.Fatalf("second %d %v", won.status, won.body)
	}
	if refs := gate.expiredRefs(); len(refs) != 1 {
		t.Fatalf("expired sessions %v", refs)
	}
	if attempts := f.attempts(t, booking); attempts[1] != "cancelled" || attempts[2] != "pending" {
		t.Fatalf("attempts %v", attempts)
	}
}
