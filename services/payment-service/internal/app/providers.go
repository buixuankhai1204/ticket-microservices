package app

import (
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/httpx"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/stub"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/vnpay"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/config"
)

type Providers struct {
	VNPay domain.PaymentProvider
	Stub  *stub.Provider
}

func NewProviders(cfg config.Config) Providers {
	if cfg.ProviderMode == config.ProviderModeStub {
		return Providers{Stub: stub.New(stub.Config{
			Secret:     cfg.StubSecret,
			PublicURL:  cfg.PublicURL,
			FailCreate: cfg.StubFailCreate,
		})}
	}
	return Providers{VNPay: vnpay.New(vnpay.Config{
		TmnCode:    cfg.VNPayTmnCode,
		HashSecret: cfg.VNPayHashSecret,
		PayURL:     cfg.VNPayPayURL,
		APIURL:     cfg.VNPayAPIURL,
		ReturnURL:  cfg.ReturnURL,
		HTTP:       httpx.DefaultOptions(),
	})}
}
