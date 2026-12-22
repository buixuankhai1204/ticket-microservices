package http

import (
	"net/http/httptest"
	"testing"
)

func TestClientIPTrustsForwardingHeadersOnlyWhenConfigured(t *testing.T) {
	req := httptest.NewRequest("POST", "/api/v1/payments", nil)
	req.RemoteAddr = "10.0.0.9:4000"
	req.Header.Set("X-Real-IP", "203.0.113.7")
	req.Header.Set("X-Forwarded-For", "198.51.100.1, 10.0.0.2")

	if got := clientIP(req, false); got != "10.0.0.9" {
		t.Fatalf("untrusted: %q", got)
	}
	if got := clientIP(req, true); got != "203.0.113.7" {
		t.Fatalf("trusted real ip: %q", got)
	}
	req.Header.Del("X-Real-IP")
	if got := clientIP(req, true); got != "198.51.100.1" {
		t.Fatalf("trusted forwarded-for: %q", got)
	}
	req.Header.Del("X-Forwarded-For")
	if got := clientIP(req, true); got != "10.0.0.9" {
		t.Fatalf("trusted with no header: %q", got)
	}
}
