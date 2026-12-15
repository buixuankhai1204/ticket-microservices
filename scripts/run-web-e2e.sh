#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
project="${E2E_PROJECT:-ticket-web-e2e}"
work="$(mktemp -d)"
admin_id="$(uuidgen | tr 'A-F' 'a-f')"

export EVENT_ADMIN_USER_IDS="$admin_id"
export BOOKING_ADMIN_USER_IDS="$admin_id"
export PRODUCT_ADMIN_USER_IDS="$admin_id"
export WEB_ADMIN_USER_IDS="$admin_id"
export JWT_ISSUER=user-service
export BOOKING_REAPER_INTERVAL=2

offset="${E2E_PORT_OFFSET:-20000}"
for pair in USER_DB:5433 KAFKA_EXTERNAL:9094 KAFKA_CONNECT:8083 USER_SERVICE:8081 \
  ANALYTICS_DB:5434 ANALYTICS_SERVICE:8084 EVENT_DB:5435 EVENT_SERVICE:8082 \
  BOOKING_DB:5436 BOOKING_SERVICE:8085 PRODUCT_DB:5437 PRODUCT_SERVICE:8086 \
  KONG_PROXY:8000 WEB:8087; do
  export "${pair%:*}_HOST_PORT=$((${pair#*:} + offset))"
done

compose() {
  docker compose -p "$project" --project-directory "$root" -f "$root/docker-compose.yml" "$@"
}

cleanup() {
  status=$?
  if [[ $status -ne 0 ]]; then
    compose ps -a || true
    compose logs --no-color --tail=40 || true
  fi
  if [[ -z "${E2E_KEEP_STACK:-}" ]]; then
    compose down -v --remove-orphans || true
  fi
  rm -rf "$work"
  exit $status
}
trap cleanup EXIT

wait_for() {
  local what="$1"
  shift
  for _ in $(seq 1 150); do
    if "$@" >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  echo "timed out waiting for $what" >&2
  return 1
}

connectors_running() {
  local status
  status="$(curl -sf "http://127.0.0.1:$KAFKA_CONNECT_HOST_PORT/connectors?expand=status")"
  ! grep -q '"FAILED"' <<<"$status" &&
    [[ "$(grep -o '"state":"RUNNING"' <<<"$status" | wc -l)" -ge 8 ]]
}

npm --prefix "$root/web" ci --no-audit --no-fund
(cd "$root/web" && npx playwright install chromium)

compose up -d --build web kong connect-init

for port in "$USER_SERVICE_HOST_PORT" "$EVENT_SERVICE_HOST_PORT" \
  "$BOOKING_SERVICE_HOST_PORT" "$PRODUCT_SERVICE_HOST_PORT"; do
  wait_for "the service on port $port" curl -sf "http://127.0.0.1:$port/readyz"
done
wait_for "the outbox connectors" connectors_running
wait_for "the gateway" curl -sf "http://127.0.0.1:$KONG_PROXY_HOST_PORT/api/v1/events"

compose cp user-service:/run/jwt-private/jwt-private.pem "$work/jwt-private.pem"

E2E_BASE_URL="http://127.0.0.1:$KONG_PROXY_HOST_PORT" \
  E2E_ADMIN_USER_ID="$admin_id" \
  E2E_JWT_PRIVATE_KEY_FILE="$work/jwt-private.pem" \
  npm --prefix "$root/web" run test:e2e -- "$@"
