package httpx

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"sync"
	"time"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

const maxBody = 1 << 20

var errBuildRequest = errors.New("build request")

type Options struct {
	Timeout          time.Duration
	MaxAttempts      int
	BackoffBase      time.Duration
	BackoffCap       time.Duration
	BreakerThreshold int
	BreakerCooldown  time.Duration
	Now              func() time.Time
	Sleep            func(ctx context.Context, d time.Duration) error
}

func DefaultOptions() Options {
	return Options{
		Timeout:          10 * time.Second,
		MaxAttempts:      3,
		BackoffBase:      200 * time.Millisecond,
		BackoffCap:       2 * time.Second,
		BreakerThreshold: 5,
		BreakerCooldown:  30 * time.Second,
	}
}

type Client struct {
	http *http.Client
	opts Options

	mu          sync.Mutex
	failures    int
	openedUntil time.Time
}

func New(opts Options) *Client {
	d := DefaultOptions()
	if opts.Timeout <= 0 {
		opts.Timeout = d.Timeout
	}
	if opts.MaxAttempts <= 0 {
		opts.MaxAttempts = d.MaxAttempts
	}
	if opts.BackoffBase <= 0 {
		opts.BackoffBase = d.BackoffBase
	}
	if opts.BackoffCap <= 0 {
		opts.BackoffCap = d.BackoffCap
	}
	if opts.BreakerThreshold <= 0 {
		opts.BreakerThreshold = d.BreakerThreshold
	}
	if opts.BreakerCooldown <= 0 {
		opts.BreakerCooldown = d.BreakerCooldown
	}
	if opts.Now == nil {
		opts.Now = time.Now
	}
	if opts.Sleep == nil {
		opts.Sleep = sleepContext
	}
	return &Client{http: &http.Client{Timeout: opts.Timeout}, opts: opts}
}

func sleepContext(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}

type Response struct {
	Status int
	Body   []byte
}

func (c *Client) Do(ctx context.Context, method, url string, headers map[string]string, body []byte) (Response, error) {
	var last error
	for attempt := 1; attempt <= c.opts.MaxAttempts; attempt++ {
		if !c.allow() {
			return Response{}, &domain.ProviderError{Transient: true, Reason: "circuit open"}
		}
		resp, err := c.once(ctx, method, url, headers, body)
		switch {
		case err == nil && resp.Status < 500 && resp.Status != http.StatusTooManyRequests:
			c.record(true)
			if resp.Status >= 400 {
				return resp, &domain.ProviderError{Reason: "status " + http.StatusText(resp.Status)}
			}
			return resp, nil
		case err == nil:
			c.record(false)
			last = &domain.ProviderError{Transient: true, Reason: "status " + http.StatusText(resp.Status)}
		case errors.Is(err, errBuildRequest):
			return Response{}, &domain.ProviderError{Reason: "invalid request"}
		case ctx.Err() != nil:
			return Response{}, &domain.ProviderError{Transient: true, Reason: "request cancelled"}
		default:
			c.record(false)
			last = &domain.ProviderError{Transient: true, Reason: "request failed"}
		}
		if attempt < c.opts.MaxAttempts {
			if err := c.opts.Sleep(ctx, c.backoff(attempt)); err != nil {
				return Response{}, &domain.ProviderError{Transient: true, Reason: "request cancelled"}
			}
		}
	}
	return Response{}, last
}

func (c *Client) once(ctx context.Context, method, url string, headers map[string]string, body []byte) (Response, error) {
	req, err := http.NewRequestWithContext(ctx, method, url, bytes.NewReader(body))
	if err != nil {
		return Response{}, errBuildRequest
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	res, err := c.http.Do(req)
	if err != nil {
		return Response{}, err
	}
	defer res.Body.Close()
	data, err := io.ReadAll(io.LimitReader(res.Body, maxBody))
	if err != nil {
		return Response{}, errors.New("read body")
	}
	return Response{Status: res.StatusCode, Body: data}, nil
}

func (c *Client) backoff(attempt int) time.Duration {
	d := c.opts.BackoffBase << (attempt - 1)
	if d > c.opts.BackoffCap || d <= 0 {
		return c.opts.BackoffCap
	}
	return d
}

func (c *Client) allow() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return !c.opts.Now().Before(c.openedUntil)
}

func (c *Client) record(ok bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if ok {
		c.failures = 0
		return
	}
	c.failures++
	if c.failures >= c.opts.BreakerThreshold {
		c.openedUntil = c.opts.Now().Add(c.opts.BreakerCooldown)
		c.failures = 0
	}
}
