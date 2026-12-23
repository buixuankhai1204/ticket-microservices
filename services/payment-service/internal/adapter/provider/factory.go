package provider

import (
	"fmt"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/httpx"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/stripe"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/stub"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/vnpay"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/config"
)

type Factory struct {
	vnpay  domain.PaymentProvider
	stripe domain.PaymentProvider
	stub   *stub.Provider
}

var _ domain.ProviderRegistry = (*Factory)(nil)

func NewFactory(cfg config.Config) *Factory {
	preregister(string(domain.MethodVNPay))
	preregister(string(domain.MethodCard))
	if cfg.ProviderMode == config.ProviderModeStub {
		preregister(stubMethodLabel)
	}
	if cfg.ProviderMode == config.ProviderModeStub {
		return &Factory{stub: stub.New(stub.Config{
			Secret:     cfg.StubSecret,
			PublicURL:  cfg.PublicURL,
			FailCreate: cfg.StubFailCreate,
			RefundMode: cfg.StubRefundMode,
			QueryMode:  cfg.StubQueryMode,
		})}
	}
	return &Factory{
		stripe: instrument(string(domain.MethodCard), stripe.New(stripe.Config{
			SecretKey:     cfg.StripeSecretKey,
			WebhookSecret: cfg.StripeWebhookSecret,
			Currency:      cfg.Currency,
			ReturnURL:     cfg.ReturnURL,
			HTTP:          httpx.DefaultOptions(),
		})),
		vnpay: instrument(string(domain.MethodVNPay), vnpay.New(vnpay.Config{
			TmnCode:    cfg.VNPayTmnCode,
			HashSecret: cfg.VNPayHashSecret,
			PayURL:     cfg.VNPayPayURL,
			APIURL:     cfg.VNPayAPIURL,
			ReturnURL:  cfg.ReturnURL,
			HTTP:       httpx.DefaultOptions(),
		})),
	}
}

func (f *Factory) For(method domain.Method) (domain.PaymentProvider, error) {
	if f.stub != nil {
		if method != domain.MethodVNPay && method != domain.MethodCard {
			return nil, domain.ErrInvalidMethod
		}
		return instrument(string(method), f.stub), nil
	}
	switch method {
	case domain.MethodVNPay:
		return f.vnpay, nil
	case domain.MethodCard:
		return f.stripe, nil
	}
	return nil, fmt.Errorf("%w: %q", domain.ErrInvalidMethod, string(method))
}

func (f *Factory) StubWebhooks() domain.PaymentProvider {
	if f.stub == nil {
		return nil
	}
	return instrument(stubMethodLabel, f.stub)
}

func (f *Factory) Stub() *stub.Provider {
	return f.stub
}
