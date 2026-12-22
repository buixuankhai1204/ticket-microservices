package httpx

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

func fast(o Options) Options {
	o.Sleep = func(context.Context, time.Duration) error { return nil }
	return o
}

func TestTransientStatusesAreRetriedUpToTheCapThenReportedTransient(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer srv.Close()
	c := New(fast(Options{MaxAttempts: 3, BreakerThreshold: 100}))
	_, err := c.Do(context.Background(), http.MethodPost, srv.URL, nil, nil)
	if !domain.IsTransientProviderError(err) || calls.Load() != 3 {
		t.Fatalf("err %v calls %d", err, calls.Load())
	}
}

func TestAClientErrorIsPermanentAndNotRetried(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer srv.Close()
	_, err := New(fast(Options{})).Do(context.Background(), http.MethodGet, srv.URL, nil, nil)
	if err == nil || domain.IsTransientProviderError(err) || calls.Load() != 1 {
		t.Fatalf("err %v calls %d", err, calls.Load())
	}
}

func TestARecoveringProviderSucceedsOnTheRetry(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if calls.Add(1) == 1 {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		_, _ = w.Write([]byte("ok"))
	}))
	defer srv.Close()
	res, err := New(fast(Options{})).Do(context.Background(), http.MethodGet, srv.URL, nil, nil)
	if err != nil || string(res.Body) != "ok" {
		t.Fatalf("res %+v err %v", res, err)
	}
}

func TestTheBreakerOpensAfterTheThresholdAndClosesAfterTheCooldown(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer srv.Close()
	now := time.Now()
	c := New(fast(Options{MaxAttempts: 1, BreakerThreshold: 2, BreakerCooldown: time.Minute, Now: func() time.Time { return now }}))
	for i := 0; i < 2; i++ {
		_, _ = c.Do(context.Background(), http.MethodGet, srv.URL, nil, nil)
	}
	before := calls.Load()
	_, err := c.Do(context.Background(), http.MethodGet, srv.URL, nil, nil)
	if !domain.IsTransientProviderError(err) || calls.Load() != before {
		t.Fatalf("open breaker still called the provider: err %v calls %d", err, calls.Load())
	}
	now = now.Add(2 * time.Minute)
	_, _ = c.Do(context.Background(), http.MethodGet, srv.URL, nil, nil)
	if calls.Load() != before+1 {
		t.Fatalf("breaker did not close after cooldown, calls %d", calls.Load())
	}
}

func TestASlowProviderTimesOutAsTransient(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(2 * time.Second):
		}
	}))
	defer srv.Close()
	_, err := New(fast(Options{Timeout: 50 * time.Millisecond, MaxAttempts: 1})).Do(context.Background(), http.MethodGet, srv.URL, nil, nil)
	if !domain.IsTransientProviderError(err) {
		t.Fatalf("got %v", err)
	}
}

func TestAnInvalidRequestIsPermanentAndDoesNotCountTowardTheBreaker(t *testing.T) {
	c := New(fast(Options{MaxAttempts: 3, BreakerThreshold: 1}))
	for i := 0; i < 3; i++ {
		_, err := c.Do(context.Background(), "BAD METHOD", "http://127.0.0.1:1", nil, nil)
		if err == nil || domain.IsTransientProviderError(err) {
			t.Fatalf("attempt %d: got %v", i, err)
		}
	}
}
