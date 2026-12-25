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
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/httpx"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/vnpay"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/repository/postgres"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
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
		name          string
		fields        map[string]string
		secret        string
		want          domain.ProviderOutcome
		errNil        bool
		wantTransient bool
	}{
		{"paid", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "00"}, providerKey, domain.OutcomePaid, true, false},
		{"still pending", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "01"}, providerKey, domain.OutcomePending, true, false},
		{"failed", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "02"}, providerKey, domain.OutcomeFailed, true, false},
		{"status 04", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "04"}, providerKey, "", false, true},
		{"status 05", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "05"}, providerKey, domain.OutcomePending, true, false},
		{"status 06", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "06"}, providerKey, domain.OutcomePending, true, false},
		{"status 07", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "07"}, providerKey, "", false, true},
		{"status 09", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "09"}, providerKey, "", false, true},
		{"unknown status", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "42"}, providerKey, "", false, true},
		{"not found is reported as no transaction", map[string]string{"vnp_ResponseCode": "91"}, providerKey, domain.OutcomeNoTransaction, true, false},
		{"forged signature", map[string]string{"vnp_ResponseCode": "00", "vnp_TransactionStatus": "00"}, providerKey + "x", "", false, false},
	}
	for _, tc := range tests {
		f := &fakeVNPay{responses: []map[string]string{signedResponse(tc.secret, tc.fields)}}
		srv := httptest.NewServer(f.handler())
		got, err := vnpayAgainst(srv, providerKey).QueryStatus(context.Background(), domain.StatusQuery{PaymentID: uuid.New(), CreatedAt: time.Now()})
		srv.Close()
		if (err == nil) != tc.errNil || got.Outcome != tc.want || (err != nil && domain.IsTransientProviderError(err) != tc.wantTransient) {
			t.Errorf("%s: got %q, %v", tc.name, got, err)
		}
		if f.lastBody["vnp_Command"] != "querydr" || f.lastBody["vnp_SecureHash"] == "" {
			t.Errorf("%s: request not signed querydr: %v", tc.name, f.lastBody)
		}
	}
}

func TestVNPayRefundRetriesATransientFailureAndTreatsARejectionAsPermanent(t *testing.T) {
	id := uuid.New()
	req := domain.RefundRequest{PaymentID: id, ProviderRef: "14000001", Amount: 10000, CreatedAt: time.Now()}

	f := &fakeVNPay{status: []int{503, 200}, responses: []map[string]string{signedResponse(providerKey, map[string]string{"vnp_ResponseCode": "00"})}}
	srv := httptest.NewServer(f.handler())
	if _, err := vnpayAgainst(srv, providerKey).Refund(context.Background(), req); err != nil {
		t.Fatalf("503 then 200: %v", err)
	}
	srv.Close()
	if f.calls.Load() != 2 || f.lastBody["vnp_Amount"] != "1000000" || f.lastBody["vnp_Command"] != "refund" {
		t.Errorf("calls %d body %v", f.calls.Load(), f.lastBody)
	}

	rejected := &fakeVNPay{responses: []map[string]string{signedResponse(providerKey, map[string]string{"vnp_ResponseCode": "93"})}}
	srv = httptest.NewServer(rejected.handler())
	defer srv.Close()
	_, err := vnpayAgainst(srv, providerKey).Refund(context.Background(), req)
	if err == nil || domain.IsTransientProviderError(err) || rejected.calls.Load() != 1 {
		t.Errorf("rejection: err %v calls %d", err, rejected.calls.Load())
	}

	systemErr := &fakeVNPay{responses: []map[string]string{signedResponse(providerKey, map[string]string{"vnp_ResponseCode": "99"})}}
	srv2 := httptest.NewServer(systemErr.handler())
	defer srv2.Close()
	if _, err := vnpayAgainst(srv2, providerKey).Refund(context.Background(), req); !domain.IsTransientProviderError(err) {
		t.Errorf("system error should be transient: %v", err)
	}
}

func TestVNPayRefundDuplicateRequestIsNeverSuccess(t *testing.T) {
	req := domain.RefundRequest{PaymentID: uuid.New(), ProviderRef: "14000001", Amount: 10000, CreatedAt: time.Now()}
	duplicate := signedResponse(providerKey, map[string]string{"vnp_ResponseCode": "94"})
	for name, status := range map[string][]int{"first attempt": {200}, "after a 503 retry": {503, 200}} {
		f := &fakeVNPay{status: status, responses: []map[string]string{duplicate}}
		srv := httptest.NewServer(f.handler())
		_, err := vnpayAgainst(srv, providerKey).Refund(context.Background(), req)
		srv.Close()
		if !domain.IsTransientProviderError(err) {
			t.Errorf("%s: got %v, want a transient error", name, err)
		}
	}
}

func TestVNPayRefundSendsItsOwnTransactionNumberAndLeavesItOutWhenUnknown(t *testing.T) {
	for _, transactionNo := range []string{"14000001", ""} {
		f := &fakeVNPay{responses: []map[string]string{signedResponse(providerKey, map[string]string{"vnp_ResponseCode": "00"})}}
		srv := httptest.NewServer(f.handler())
		id := uuid.New()
		_, err := vnpayAgainst(srv, providerKey).Refund(context.Background(), domain.RefundRequest{
			PaymentID: id, ProviderRef: id.String(), TransactionNo: transactionNo, Amount: 10000, CreatedAt: time.Now(),
		})
		srv.Close()
		if err != nil {
			t.Fatal(err)
		}
		sent, present := f.lastBody["vnp_TransactionNo"]
		if sent != transactionNo || present != (transactionNo != "") {
			t.Errorf("transaction number %q: sent %q (present %v)", transactionNo, sent, present)
		}
		signed := []string{}
		for _, k := range []string{
			"vnp_RequestId", "vnp_Version", "vnp_Command", "vnp_TmnCode", "vnp_TransactionType", "vnp_TxnRef",
			"vnp_Amount", "vnp_TransactionNo", "vnp_TransactionDate", "vnp_CreateBy", "vnp_CreateDate", "vnp_IpAddr", "vnp_OrderInfo",
		} {
			signed = append(signed, f.lastBody[k])
		}
		if f.lastBody["vnp_SecureHash"] != vnpay.HMACSHA512(providerKey, strings.Join(signed, "|")) {
			t.Errorf("transaction number %q: the signature does not keep its slot: %v", transactionNo, f.lastBody)
		}
	}
}

func TestTheTransactionNumberFromTheVNPayWebhookReachesTheRefundRequest(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	booking := uuid.New()
	if _, err := f.payable.Execute(ctx, requestedFor(booking)); err != nil {
		t.Fatal(err)
	}
	var id uuid.UUID
	if err := f.pool.QueryRow(ctx,
		`UPDATE payments SET status = 'pending', method = 'vnpay', provider_ref = id::text, provider_created_at = '2026-03-04T05:06:07Z'
		 WHERE booking_id = $1 RETURNING id`, booking).Scan(&id); err != nil {
		t.Fatal(err)
	}
	fake := &fakeVNPay{responses: []map[string]string{signedResponse(providerKey, map[string]string{"vnp_ResponseCode": "00"})}}
	srv := httptest.NewServer(fake.handler())
	defer srv.Close()
	provider := vnpayAgainst(srv, providerKey)

	query := url.Values{}
	query.Set("vnp_Amount", "75000000")
	query.Set("vnp_ResponseCode", "00")
	query.Set("vnp_TransactionNo", "14000001")
	query.Set("vnp_TransactionStatus", "00")
	query.Set("vnp_TxnRef", id.String())
	query.Set("vnp_SecureHash", vnpay.HMACSHA512(providerKey, query.Encode()))
	webhooks := usecase.NewHandleProviderEventUseCase(f.pool, postgres.New())
	if _, err := webhooks.Execute(ctx, usecase.HandleProviderEventInput{
		Provider: provider, Method: domain.MethodVNPay, Request: domain.WebhookRequest{Query: query},
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := f.cancel.Execute(ctx, cancelledFor(booking)); err != nil {
		t.Fatal(err)
	}
	if _, err := refundRunner(f, provider, 3).Execute(ctx); err != nil {
		t.Fatal(err)
	}

	if got := fake.lastBody["vnp_TransactionNo"]; got != "14000001" {
		t.Fatalf("refund sent vnp_TransactionNo %q for payment %s", got, id)
	}
	if got := fake.lastBody["vnp_TransactionDate"]; got != "20260304120607" {
		t.Fatalf("refund sent vnp_TransactionDate %q, not the create date of the session", got)
	}
	if got := f.refundRow(t, booking); got.status != "refunded" {
		t.Fatalf("row %+v", got)
	}
}
