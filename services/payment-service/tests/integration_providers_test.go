//go:build integration

package tests

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/httpx"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/vnpay"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

var providerKey = func() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}()

type fakeVNPay struct {
	responses []map[string]string
	status    []int
	calls     atomic.Int32
	lastBody  map[string]string
}

func (f *fakeVNPay) handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		i := int(f.calls.Add(1)) - 1
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &f.lastBody)
		if i < len(f.status) && f.status[i] != 200 {
			w.WriteHeader(f.status[i])
			return
		}
		_ = json.NewEncoder(w).Encode(f.responses[min(i, len(f.responses)-1)])
	})
}

func signedResponse(secret string, fields map[string]string) map[string]string {
	order := []string{
		"vnp_ResponseId", "vnp_Command", "vnp_ResponseCode", "vnp_Message", "vnp_TmnCode", "vnp_TxnRef", "vnp_Amount", "vnp_BankCode",
		"vnp_PayDate", "vnp_TransactionNo", "vnp_TransactionType", "vnp_TransactionStatus", "vnp_OrderInfo", "vnp_PromotionCode", "vnp_PromotionAmount",
	}
	data := ""
	for i, k := range order {
		if i > 0 {
			data += "|"
		}
		data += fields[k]
	}
	out := map[string]string{}
	for k, v := range fields {
		out[k] = v
	}
	out["vnp_SecureHash"] = vnpay.HMACSHA512(secret, data)
	return out
}

func vnpayAgainst(srv *httptest.Server, secret string) domain.PaymentProvider {
	return vnpay.New(vnpay.Config{
		TmnCode: "TMN", HashSecret: secret, APIURL: srv.URL,
		HTTP: httpx.Options{
			MaxAttempts: 3, BreakerThreshold: 50, Timeout: time.Second,
			Sleep: func(context.Context, time.Duration) error { return nil },
		},
	})
}

func TestVNPayQueryStatusMapsProviderAnswersAndRejectsAForgedResponse(t *testing.T) {
	tests := []struct {
		name   string
		fields map[string]string
		secret string
		want   domain.ProviderOutcome
		errNil bool
	}{
		{"paid", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "00"}, providerKey, domain.OutcomePaid, true},
		{"still pending", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "01"}, providerKey, domain.OutcomePending, true},
		{"failed", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "02"}, providerKey, domain.OutcomeFailed, true},
		{"no transaction", map[string]string{"vnp_ResponseCode": "91"}, providerKey, domain.OutcomeExpired, true},
		{"forged signature", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "00"}, providerKey + "x", "", false},
	}
	for _, tc := range tests {
		f := &fakeVNPay{responses: []map[string]string{signedResponse(tc.secret, tc.fields)}}
		srv := httptest.NewServer(f.handler())
		got, err := vnpayAgainst(srv, providerKey).QueryStatus(context.Background(), domain.StatusQuery{PaymentID: uuid.New(), CreatedAt: time.Now()})
		srv.Close()
		if (err == nil) != tc.errNil || got != tc.want {
			t.Errorf("%s: got %q, %v", tc.name, got, err)
		}
		if f.lastBody["vnp_Command"] != "querydr" || f.lastBody["vnp_SecureHash"] == "" {
			t.Errorf("%s: request not signed querydr: %v", tc.name, f.lastBody)
		}
	}
}

func TestVNPayRefundRetriesATransientFailureAndTreatsARejectionAsPermanent(t *testing.T) {
	id := uuid.New()
	req := domain.RefundRequest{PaymentID: id, ProviderRef: "14000001", Amount: 10000, PaidAt: time.Now()}

	f := &fakeVNPay{status: []int{503, 200}, responses: []map[string]string{signedResponse(providerKey, map[string]string{"vnp_ResponseCode": "00"})}}
	srv := httptest.NewServer(f.handler())
	if err := vnpayAgainst(srv, providerKey).Refund(context.Background(), req); err != nil {
		t.Fatalf("503 then 200: %v", err)
	}
	srv.Close()
	if f.calls.Load() != 2 || f.lastBody["vnp_Amount"] != "1000000" || f.lastBody["vnp_Command"] != "refund" {
		t.Errorf("calls %d body %v", f.calls.Load(), f.lastBody)
	}

	rejected := &fakeVNPay{responses: []map[string]string{signedResponse(providerKey, map[string]string{"vnp_ResponseCode": "93"})}}
	srv = httptest.NewServer(rejected.handler())
	defer srv.Close()
	err := vnpayAgainst(srv, providerKey).Refund(context.Background(), req)
	if err == nil || domain.IsTransientProviderError(err) || rejected.calls.Load() != 1 {
		t.Errorf("rejection: err %v calls %d", err, rejected.calls.Load())
	}

	systemErr := &fakeVNPay{responses: []map[string]string{signedResponse(providerKey, map[string]string{"vnp_ResponseCode": "99"})}}
	srv2 := httptest.NewServer(systemErr.handler())
	defer srv2.Close()
	if err := vnpayAgainst(srv2, providerKey).Refund(context.Background(), req); !domain.IsTransientProviderError(err) {
		t.Errorf("system error should be transient: %v", err)
	}
}
