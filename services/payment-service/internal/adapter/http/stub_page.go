package http

import (
	"html/template"
	"net/http"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/stub"
)

type StubSigner interface {
	Sign(paymentID uuid.UUID, outcome string) string
}

type StubPageHandler struct {
	signer StubSigner
}

func NewStubPageHandler(signer StubSigner) *StubPageHandler {
	return &StubPageHandler{signer: signer}
}

type stubButton struct {
	Outcome   string
	Signature string
}

type stubPageData struct {
	PaymentID string
	Action    string
	Buttons   []stubButton
}

var stubPage = template.Must(template.New("stub").Parse(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Stub payment</title></head>
<body><main><h1>Stub payment page</h1><p>Payment {{.PaymentID}}</p>
{{range .Buttons}}<form method="post" action="{{$.Action}}"><input type="hidden" name="payment_id" value="{{$.PaymentID}}"><input type="hidden" name="outcome" value="{{.Outcome}}"><input type="hidden" name="signature" value="{{.Signature}}"><button type="submit">{{.Outcome}}</button></form>
{{end}}</main></body></html>`))

func (h *StubPageHandler) Page(w http.ResponseWriter, r *http.Request) {
	if h == nil || h.signer == nil {
		http.NotFound(w, r)
		return
	}
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	data := stubPageData{PaymentID: id.String(), Action: stub.SubmitPath}
	for _, o := range stub.Outcomes {
		data.Buttons = append(data.Buttons, stubButton{Outcome: o, Signature: h.signer.Sign(id, o)})
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_ = stubPage.Execute(w, data)
}
