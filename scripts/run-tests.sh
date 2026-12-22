#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tier="${1:-unit}"
target="${2:-all}"

go_services=(analytics-service event-service payment-service)
rust_services=(booking-service user-service)
node_services=(product-service)
usage="usage: $0 [unit|integration|component|contract|e2e] [analytics|event|payment|booking|user|product|all]"

run_go() {
  cd "$root/services/$1"
  case "$tier" in
    unit) go generate ./internal/usecase/ && go test ./... ;;
    integration) go test -tags integration -count=1 ./tests/ ;;
    component) go test -tags component -count=1 ./tests/ ;;
    contract) CGO_LDFLAGS="-L$HOME/.pact/lib" go test -tags contract -count=1 ./tests/ ;;
    e2e) go test -tags e2e -count=1 ./tests/ ;;
  esac
}

run_rust() {
  cd "$root/services/$1"
  case "$tier" in
    unit) cargo test ;;
    integration)
      if [[ "$1" == "booking-service" ]]; then
        cargo test --test integration_repository --test integration_kafka --test integration_seat_lock -- --ignored
      else
        cargo test --test integration_repository --test integration_kafka -- --ignored
        cargo test --test integration_gateways
      fi
      ;;
    component) cargo test --test component_in_process --test component_out_of_process -- --ignored ;;
    contract)
      cargo test --test contract_consumer
      if [[ -f tests/contract_provider.rs ]]; then
        cargo test --test contract_provider -- --ignored
      fi
      ;;
    e2e) cargo test --test e2e -- --ignored ;;
  esac
}

run_node() {
  cd "$root/services/$1"
  [[ -d node_modules ]] || npm ci --no-audit --no-fund
  case "$tier" in
    unit) npm test ;;
    integration) npm run test:integration ;;
    component) npm run test:component ;;
    *) echo "$1 has no $tier tier yet, skipping" >&2 ;;
  esac
}

case "$tier" in
  unit | integration | component | contract | e2e) ;;
  *)
    echo "$usage" >&2
    exit 2
    ;;
esac

if [[ "$tier" == "e2e" && -z "${E2E_BASE_URL:-}" ]]; then
  echo "set E2E_BASE_URL to the Kong gateway of a running stack, e.g. http://localhost:8000" >&2
  exit 2
fi

case "$target" in
  analytics) run_go analytics-service ;;
  event) run_go event-service ;;
  payment) run_go payment-service ;;
  booking) run_rust booking-service ;;
  user) run_rust user-service ;;
  product) run_node product-service ;;
  all)
    for svc in "${go_services[@]}"; do (run_go "$svc"); done
    for svc in "${rust_services[@]}"; do (run_rust "$svc"); done
    for svc in "${node_services[@]}"; do (run_node "$svc"); done
    ;;
  *)
    echo "$usage" >&2
    exit 2
    ;;
esac
