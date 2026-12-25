FROM golang:1.27.5-alpine AS builder
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/payment-service ./cmd

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /out/payment-service /payment-service
EXPOSE 8087
USER nonroot:nonroot
ENTRYPOINT ["/payment-service"]
