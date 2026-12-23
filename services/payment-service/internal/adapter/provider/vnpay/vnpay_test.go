package vnpay

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha512"
	"encoding/hex"
	"errors"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

var secret = randomKey()

func randomKey() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func independentHash(key, data string) string {
	m := hmac.New(sha512.New, []byte(key))
	m.Write([]byte(data))
	return hex.EncodeToString(m.Sum(nil))
}

var vectorHash = independentHash(secret, vectorQuery)

const (
	vectorID    = "11111111-1111-1111-1111-111111111111"
	vectorQuery = "vnp_Amount=1000000&vnp_ResponseCode=00&vnp_TransactionNo=14000001&vnp_TransactionStatus=00&vnp_TxnRef=" + vectorID
)

func newProvider(hashSecret string) *Provider {
	return New(Config{TmnCode: "TMN", HashSecret: hashSecret, ReturnURL: "https://shop.test/return"})
}

func lookup(amount int64) domain.AmountLookup {
	return func(id uuid.UUID) (int64, bool) {
		if id.String() == vectorID {
			return amount, true
		}
		return 0, false
	}
}

func webhook(t *testing.T, raw string) domain.WebhookRequest {
	t.Helper()
	q, err := url.ParseQuery(raw)
	if err != nil {
		t.Fatal(err)
	}
	return domain.WebhookRequest{Query: q}
}

func TestParseWebhookAcceptsTheKnownSignatureVectorAndKeysTheEventOnTxnRefAndTransactionNo(t *testing.T) {
	ev, err := newProvider(secret).ParseWebhook(webhook(t, vectorQuery+"&vnp_SecureHash="+vectorHash), lookup(10000))
	if err != nil {
		t.Fatalf("unexpected error %v", err)
	}
	if ev.Key != vectorID+":14000001" || ev.Outcome != domain.OutcomePaid || ev.Amount != 10000 {
		t.Fatalf("unexpected event %+v", ev)
	}
}

func TestParseWebhookRefusals(t *testing.T) {
	tests := []struct {
		name   string
		secret string
		query  string
		amount int64
		want   error
	}{
		{"tampered amount", secret, strings.Replace(vectorQuery, "1000000", "100", 1) + "&vnp_SecureHash=" + vectorHash, 10000, domain.ErrInvalidSignature},
		{"no signature", secret, vectorQuery, 10000, domain.ErrInvalidSignature},
		{"wrong secret", randomKey(), vectorQuery + "&vnp_SecureHash=" + vectorHash, 10000, domain.ErrInvalidSignature},
		{"amount differs from the payment", secret, vectorQuery + "&vnp_SecureHash=" + vectorHash, 20000, domain.ErrAmountMismatch},
		{"empty secret never verifies", "", vectorQuery + "&vnp_SecureHash=" + vectorHash, 10000, domain.ErrNotConfigured},
	}
	for _, tc := range tests {
		_, err := newProvider(tc.secret).ParseWebhook(webhook(t, tc.query), lookup(tc.amount))
		if !errors.Is(err, tc.want) {
			t.Errorf("%s: got %v, want %v", tc.name, err, tc.want)
		}
	}
}

func TestParseWebhookWithAnEmptySecretRejectsASignatureMadeWithAnEmptyKey(t *testing.T) {
	forged := New(Config{TmnCode: "TMN", HashSecret: ""})
	q := vectorQuery + "&vnp_SecureHash=" + forged.sign(vectorQuery)
	if _, err := forged.ParseWebhook(webhook(t, q), lookup(10000)); !errors.Is(err, domain.ErrNotConfigured) {
		t.Fatalf("got %v, want ErrNotConfigured", err)
	}
}

func TestParseWebhookUnknownPaymentAfterAValidSignature(t *testing.T) {
	p := newProvider(secret)
	q := strings.Replace(vectorQuery, vectorID, "22222222-2222-2222-2222-222222222222", 1)
	q += "&vnp_SecureHash=" + p.sign(q)
	if _, err := p.ParseWebhook(webhook(t, q), lookup(10000)); !errors.Is(err, domain.ErrUnknownPayment) {
		t.Fatalf("got %v, want ErrUnknownPayment", err)
	}
}

func TestParseWebhookReportsAFailedPayment(t *testing.T) {
	p := newProvider(secret)
	q := strings.Replace(vectorQuery, "vnp_ResponseCode=00", "vnp_ResponseCode=24", 1)
	q += "&vnp_SecureHash=" + p.sign(q)
	ev, err := p.ParseWebhook(webhook(t, q), lookup(10000))
	if err != nil || ev.Outcome != domain.OutcomeFailed {
		t.Fatalf("got %+v, %v", ev, err)
	}
}

func TestCreateSessionBuildsASortedSignedUrlWithAmountTimesOneHundredAndExpiry(t *testing.T) {
	now := time.Date(2026, 12, 22, 3, 0, 0, 0, time.UTC)
	p := New(Config{TmnCode: "TMN", HashSecret: secret, ReturnURL: "https://shop.test/return", Now: func() time.Time { return now }})
	id := uuid.MustParse(vectorID)
	s, err := p.CreateSession(context.Background(), domain.SessionRequest{
		PaymentID: id, BookingID: uuid.New(), Amount: 250000, ExpiresAt: now.Add(15 * time.Minute),
	})
	if err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(s.RedirectURL)
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	if q.Get("vnp_Amount") != "25000000" || q.Get("vnp_TxnRef") != vectorID {
		t.Errorf("amount or reference wrong: %v", q)
	}
	if q.Get("vnp_CreateDate") != "20261222100000" || q.Get("vnp_ExpireDate") != "20261222101500" {
		t.Errorf("dates wrong: %s %s", q.Get("vnp_CreateDate"), q.Get("vnp_ExpireDate"))
	}
	raw := u.RawQuery
	idx := strings.LastIndex(raw, "&vnp_SecureHash=")
	signed, hash := raw[:idx], raw[idx+len("&vnp_SecureHash="):]
	if hash != p.sign(signed) {
		t.Error("signature does not match the signed query")
	}
	keys := strings.Split(signed, "&")
	for i := 1; i < len(keys); i++ {
		if keys[i-1] > keys[i] {
			t.Fatalf("params not sorted: %s before %s", keys[i-1], keys[i])
		}
	}
	if s.ProviderRef != vectorID {
		t.Errorf("provider ref %q", s.ProviderRef)
	}
}

func TestCreateSessionRefusesWithoutASecret(t *testing.T) {
	_, err := newProvider("").CreateSession(context.Background(), domain.SessionRequest{PaymentID: uuid.New(), Amount: 1})
	if !errors.Is(err, domain.ErrNotConfigured) {
		t.Fatalf("got %v", err)
	}
}

const (
	fixedKey  = "test-vector-key"
	fixedHash = "73e4db579bac70bc3f4345e635c545e2a72c9d3a0598b85c784f31bd9179de4974fcebd34d2c5101db13dd6b1830a50c7328a4f044989e37e948a94664318178"
)

func TestParseWebhookAcceptsAFixedSignatureVectorWithAFakeKey(t *testing.T) {
	ev, err := newProvider(fixedKey).ParseWebhook(webhook(t, vectorQuery+"&vnp_SecureHash="+fixedHash), lookup(10000))
	if err != nil || ev.Outcome != domain.OutcomePaid {
		t.Fatalf("got %+v, %v", ev, err)
	}
}

func TestExpireSessionRefusesWithoutASecretAndIsNotSupportedWhenConfigured(t *testing.T) {
	if err := newProvider("").ExpireSession(context.Background(), "x"); !errors.Is(err, domain.ErrNotConfigured) {
		t.Fatalf("unconfigured: got %v", err)
	}
	if err := newProvider(secret).ExpireSession(context.Background(), "x"); !errors.Is(err, domain.ErrNotSupported) {
		t.Fatalf("configured: got %v", err)
	}
}

func TestQueryStatusNeverAsksVNPayWithAGuessedCreateDate(t *testing.T) {
	p := New(Config{TmnCode: "TMN", HashSecret: secret, APIURL: "http://127.0.0.1:1"})
	outcome, err := p.QueryStatus(context.Background(), domain.StatusQuery{PaymentID: uuid.New(), ProviderRef: vectorID})
	var refused *domain.ProviderError
	if outcome.Outcome != "" || !errors.As(err, &refused) || !strings.Contains(refused.Reason, "create date") {
		t.Fatalf("got %q, %v", outcome, err)
	}
}

func TestParseWebhookReportsVNPaysTransactionNumberAndTreatsZeroAsUnknown(t *testing.T) {
	for given, want := range map[string]string{"14000001": "14000001", "0": ""} {
		query := "vnp_Amount=1000000&vnp_ResponseCode=00&vnp_TransactionNo=" + given + "&vnp_TransactionStatus=00&vnp_TxnRef=" + vectorID
		ev, err := newProvider(secret).ParseWebhook(webhook(t, query+"&vnp_SecureHash="+independentHash(secret, query)), lookup(10000))
		if err != nil || ev.TransactionNo != want {
			t.Errorf("transaction number %q: got %q, %v", given, ev.TransactionNo, err)
		}
	}
}

func TestRefundNeverAsksVNPayWithAGuessedCreateDate(t *testing.T) {
	p := New(Config{TmnCode: "TMN", HashSecret: secret, APIURL: "http://127.0.0.1:1"})
	_, err := p.Refund(context.Background(), domain.RefundRequest{PaymentID: uuid.New(), TransactionNo: "14000001", Amount: 10000})
	var refused *domain.ProviderError
	if !errors.As(err, &refused) || refused.Transient || !strings.Contains(refused.Reason, "create date") {
		t.Fatalf("got %v", err)
	}
}
