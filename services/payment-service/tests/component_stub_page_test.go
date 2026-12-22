//go:build component

package tests

import (
	"crypto/rand"
	"encoding/hex"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"regexp"
	"testing"

	"github.com/google/uuid"

	httpadapter "github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/http"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/config"
)

var componentKey = func() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}()

func serve(t *testing.T, mode string) *httptest.Server {
	t.Helper()
	cfg := config.Config{ProviderMode: mode, StubSecret: componentKey, PublicURL: "http://kong"}
	var page *httpadapter.StubPageHandler
	if stubProvider := provider.NewFactory(cfg).Stub(); stubProvider != nil {
		page = httpadapter.NewStubPageHandler(stubProvider)
	}
	srv := httptest.NewServer(httpadapter.NewRouterWithStub(nil, page))
	t.Cleanup(srv.Close)
	return srv
}

func TestStubPageServesSignedOutcomesThatTheStubProviderAccepts(t *testing.T) {
	srv := serve(t, config.ProviderModeStub)
	id := uuid.New()

	res, err := http.Get(srv.URL + "/api/v1/payment-webhooks/stub/" + id.String())
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status %d", res.StatusCode)
	}
	html, _ := io.ReadAll(res.Body)
	m := regexp.MustCompile(`name="outcome" value="succeed"><input type="hidden" name="signature" value="([0-9a-f]+)"`).FindSubmatch(html)
	if m == nil {
		t.Fatalf("no signed succeed button in page")
	}

	body := url.Values{"payment_id": {id.String()}, "outcome": {"succeed"}, "signature": {string(m[1])}}.Encode()
	stubProvider := provider.NewFactory(config.Config{ProviderMode: config.ProviderModeStub, StubSecret: componentKey}).Stub()
	ev, err := stubProvider.ParseWebhook(domain.WebhookRequest{Body: []byte(body)}, func(uuid.UUID) (int64, bool) { return 1, true })
	if err != nil || ev.Outcome != domain.OutcomePaid {
		t.Fatalf("page signature rejected: %+v %v", ev, err)
	}
}

func TestStubPageIs404WhenStubModeIsOff(t *testing.T) {
	srv := serve(t, config.ProviderModeLive)
	res, err := http.Get(srv.URL + "/api/v1/payment-webhooks/stub/" + uuid.New().String())
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusNotFound {
		t.Fatalf("status %d", res.StatusCode)
	}
}
