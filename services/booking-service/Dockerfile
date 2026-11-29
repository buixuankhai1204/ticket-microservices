FROM rust:1-bookworm AS builder
# rdkafka builds a vendored librdkafka from C source: needs a C/C++ toolchain.
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential pkg-config \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY migrations ./migrations
RUN cargo build --release --locked

FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /app/target/release/booking-service ./booking-service
EXPOSE 8083
USER 65532:65532
CMD ["./booking-service"]
