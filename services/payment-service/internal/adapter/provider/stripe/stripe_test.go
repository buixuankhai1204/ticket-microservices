package stripe

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strconv"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

func randomKey() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

var (
	webhookKey = randomKey()
	fixedNow   = time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	paymentID  = uuid.MustParse("11111111-1111-1111-1111-111111111111")
)

func newProvider(secret, webhook string) *Provider {
	return New(Config{SecretKey: secret, WebhookSecret: webhook, Currency: "VND", Now: func() time.Time { return fixedNow }})
}

func sign(key string, at time.Time, body string) string {
	ts := strconv.FormatInt(at.Unix(), 10)
	m := hmac.New(sha256.New, []byte(key))
	m.Write([]byte(ts + "." + body))
	return "t=" + ts + ",v1=" + hex.EncodeToString(m.Sum(nil))
}

func request(header, body string) domain.WebhookRequest {
	h := map[string][]string{}
	if header != "" {
		h[SignatureHeader] = []string{header}
	}
	return domain.WebhookRequest{Header: h, Body: []byte(body)}
}

func lookup(amount int64) domain.AmountLookup {
	return func(id uuid.UUID) (int64, bool) {
		if id == paymentID {
			return amount, true
		}
		return 0, false
	}
}

func eventBody(id, kind, payStatus string, amount int64) string {
	return fmt.Sprintf(`{"id":%q,"type":%q,"data":{"object":{"id":"cs_1","client_reference_id":%q,"payment_status":%q,"amount_total":%d,"currency":"vnd"}}}`,
		id, kind, paymentID.String(), payStatus, amount)
}

func TestParseWebhookVerifiesTheRawBodySignatureBeforeAnyLookup(t *testing.T) {
	body := eventBody("evt_1", "checkout.session.completed", "paid", 10000)
	lookedUp := false
	spy := func(uuid.UUID) (int64, bool) { lookedUp = true; return 10000, true }
	p := newProvider("sk", webhookKey)
	good := sign(webhookKey, fixedNow, body)

	tests := []struct {
		name   string
		header string
		body   string
	}{
		{"missing header", "", body},
		{"wrong secret", sign(randomKey(), fixedNow, body), body},
		{"body altered after signing", good, body + " "},
		{"stale timestamp", sign(webhookKey, fixedNow.Add(-6*time.Minute), body), body},
		{"future timestamp", sign(webhookKey, fixedNow.Add(6*time.Minute), body), body},
		{"no v1 part", "t=" + strconv.FormatInt(fixedNow.Unix(), 10), body},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, err := p.ParseWebhook(request(tc.header, tc.body), spy)
			if !errors.Is(err, domain.ErrInvalidSignature) {
				t.Fatalf("want ErrInvalidSignature, got %v", err)
			}
		})
	}
	if lookedUp {
		t.Fatal("amount lookup ran before the signature was verified")
	}
	if _, err := p.ParseWebhook(request(good, body), lookup(10000)); err != nil {
		t.Fatalf("valid signature rejected: %v", err)
	}
}

func TestParseWebhookAcceptsAnyMatchingV1DuringSecretRotation(t *testing.T) {
	body := eventBody("evt_1", "checkout.session.completed", "paid", 10000)
	good := sign(webhookKey, fixedNow, body)
	header := good + ",v1=" + hex.EncodeToString([]byte("not the signature"))
	if _, err := newProvider("sk", webhookKey).ParseWebhook(request(header, body), lookup(10000)); err != nil {
		t.Fatalf("unexpected error %v", err)
	}
}

func TestParseWebhookMapsEventsAndChecksTheAmount(t *testing.T) {
	p := newProvider("sk", webhookKey)
	tests := []struct {
		name    string
		kind    string
		pay     string
		amount  int64
		want    domain.ProviderOutcome
		wantErr error
	}{
		{"paid", "checkout.session.completed", "paid", 10000, domain.OutcomePaid, nil},
		{"completed but unpaid stays pending", "checkout.session.completed", "unpaid", 10000, domain.OutcomePending, nil},
		{"async paid", "checkout.session.async_payment_succeeded", "paid", 10000, domain.OutcomePaid, nil},
		{"async failed", "checkout.session.async_payment_failed", "unpaid", 10000, domain.OutcomeFailed, nil},
		{"expired", "checkout.session.expired", "unpaid", 10000, domain.OutcomeExpired, nil},
		{"amount differs", "checkout.session.completed", "paid", 9999, "", domain.ErrAmountMismatch},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			body := eventBody("evt_9", tc.kind, tc.pay, tc.amount)
			ev, err := p.ParseWebhook(request(sign(webhookKey, fixedNow, body), body), lookup(10000))
			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("want %v, got %v", tc.wantErr, err)
			}
			if err == nil && (ev.Outcome != tc.want || ev.Key != "evt_9" || ev.PaymentID != paymentID || ev.ProviderRef != "cs_1" || ev.Amount != 10000) {
				t.Fatalf("unexpected event %+v", ev)
			}
		})
	}
}

func TestParseWebhookRefusesAnUnknownPaymentAndIgnoresUnrelatedEvents(t *testing.T) {
	p := newProvider("sk", webhookKey)
	body := eventBody("evt_1", "checkout.session.completed", "paid", 10000)
	_, err := p.ParseWebhook(request(sign(webhookKey, fixedNow, body), body), func(uuid.UUID) (int64, bool) { return 0, false })
	if !errors.Is(err, domain.ErrUnknownPayment) {
		t.Fatalf("want ErrUnknownPayment, got %v", err)
	}

	other := `{"id":"evt_2","type":"charge.refunded","data":{"object":{"id":"ch_1"}}}`
	ev, err := p.ParseWebhook(request(sign(webhookKey, fixedNow, other), other), lookup(1))
	if err != nil || ev.Outcome != domain.OutcomePending || ev.Key != "evt_2" || ev.PaymentID != uuid.Nil {
		t.Fatalf("unrelated event should be a pending no-op, got %+v %v", ev, err)
	}

	bad := `not json`
	if _, err := p.ParseWebhook(request(sign(webhookKey, fixedNow, bad), bad), lookup(1)); !errors.Is(err, domain.ErrMalformedWebhook) {
		t.Fatalf("want ErrMalformedWebhook, got %v", err)
	}
}

func TestEveryMethodReportsNotConfiguredWhenASecretIsEmpty(t *testing.T) {
	for _, p := range []*Provider{newProvider("", webhookKey), newProvider("sk", ""), newProvider("", "")} {
		body := eventBody("evt_1", "checkout.session.completed", "paid", 10000)
		if _, err := p.CreateSession(context.Background(), domain.SessionRequest{}); !errors.Is(err, domain.ErrNotConfigured) {
			t.Fatalf("CreateSession: %v", err)
		}
		if err := p.ExpireSession(context.Background(), "cs_1"); !errors.Is(err, domain.ErrNotConfigured) {
			t.Fatalf("ExpireSession: %v", err)
		}
		if _, err := p.QueryStatus(context.Background(), domain.StatusQuery{}); !errors.Is(err, domain.ErrNotConfigured) {
			t.Fatalf("QueryStatus: %v", err)
		}
		if _, err := p.Refund(context.Background(), domain.RefundRequest{}); !errors.Is(err, domain.ErrNotConfigured) {
			t.Fatalf("Refund: %v", err)
		}
		if _, err := p.ParseWebhook(request(sign(webhookKey, fixedNow, body), body), lookup(10000)); !errors.Is(err, domain.ErrNotConfigured) {
			t.Fatalf("ParseWebhook: %v", err)
		}
	}
}

func TestParseWebhookRequiresTheConfiguredCurrencyOnPaidEvents(t *testing.T) {
	p := newProvider("sk", webhookKey)
	tests := []struct {
		name     string
		currency string
		wantErr  error
	}{
		{"empty currency", "", domain.ErrMalformedWebhook},
		{"another currency", "usd", domain.ErrAmountMismatch},
		{"same currency in upper case", "VND", nil},
	}
	for _, kind := range []string{"checkout.session.completed", "checkout.session.async_payment_succeeded"} {
		for _, tc := range tests {
			t.Run(kind+" "+tc.name, func(t *testing.T) {
				body := fmt.Sprintf(`{"id":"evt_1","type":%q,"data":{"object":{"id":"cs_1","client_reference_id":%q,"payment_status":"paid","amount_total":10000,"currency":%q}}}`,
					kind, paymentID.String(), tc.currency)
				_, err := p.ParseWebhook(request(sign(webhookKey, fixedNow, body), body), lookup(10000))
				if !errors.Is(err, tc.wantErr) {
					t.Fatalf("want %v, got %v", tc.wantErr, err)
				}
			})
		}
	}
}
