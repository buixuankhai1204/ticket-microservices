package stub

import (
	"context"
	"errors"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

var testKey = uuid.NewString()

func found() domain.AmountLookup {
	return func(uuid.UUID) (int64, bool) { return 5000, true }
}

func form(id uuid.UUID, outcome, sig string) domain.WebhookRequest {
	v := url.Values{"payment_id": {id.String()}, "outcome": {outcome}, "signature": {sig}}
	return domain.WebhookRequest{Body: []byte(v.Encode())}
}

func TestSignedOutcomesMapToProviderOutcomes(t *testing.T) {
	p := New(Config{Secret: testKey})
	id := uuid.New()
	for outcome, want := range map[string]domain.ProviderOutcome{
		OutcomeSucceed: domain.OutcomePaid, OutcomeFail: domain.OutcomeFailed, OutcomeExpire: domain.OutcomeExpired,
	} {
		ev, err := p.ParseWebhook(form(id, outcome, p.Sign(id, outcome)), found())
		if err != nil || ev.Outcome != want || ev.Key != "stub:"+id.String()+":"+outcome {
			t.Errorf("%s: got %+v, %v", outcome, ev, err)
		}
	}
}

func TestAnOutcomeSignedForAnotherOutcomeOrWithAnEmptySecretIsRefused(t *testing.T) {
	p := New(Config{Secret: testKey})
	id := uuid.New()
	if _, err := p.ParseWebhook(form(id, OutcomeSucceed, p.Sign(id, OutcomeFail)), found()); !errors.Is(err, domain.ErrInvalidSignature) {
		t.Errorf("swapped outcome: %v", err)
	}
	empty := New(Config{})
	if _, err := empty.ParseWebhook(form(id, OutcomeSucceed, empty.Sign(id, OutcomeSucceed)), found()); !errors.Is(err, domain.ErrNotConfigured) {
		t.Errorf("empty secret: %v", err)
	}
}

func TestForcedCreateFailureIsTransientAndOtherwiseTheSessionPointsAtTheStubPage(t *testing.T) {
	id := uuid.New()
	_, err := New(Config{Secret: testKey, FailCreate: true}).CreateSession(context.Background(), domain.SessionRequest{PaymentID: id})
	if !domain.IsTransientProviderError(err) {
		t.Fatalf("got %v", err)
	}
	s, err := New(Config{Secret: testKey, PublicURL: "http://kong:8000/"}).CreateSession(context.Background(), domain.SessionRequest{PaymentID: id, ExpiresAt: time.Now()})
	if err != nil || !strings.HasSuffix(s.RedirectURL, "/api/v1/payment-webhooks/stub/"+id.String()) || strings.Contains(s.RedirectURL, "8000//") {
		t.Fatalf("got %+v, %v", s, err)
	}
}
