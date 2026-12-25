#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
env_id="${E2E_ENV:-web-e2e}"
ticket_env() { python3 "$root/scripts/ticket-env.py" "$@"; }

cleanup() {
  status=$?
  if [[ $status -ne 0 ]]; then
    ticket_env status "$env_id" || true
    ticket_env logs "$env_id" --tail 80 || true
  fi
  if [[ -z "${E2E_ENV:-}${E2E_KEEP_STACK:-}" ]]; then
    ticket_env down "$env_id" || true
  fi
  exit $status
}

npm --prefix "$root/web" ci --no-audit --no-fund
(cd "$root/web" && npx playwright install chromium)

trap cleanup EXIT

refresh_gateway() {
  local path="$1" what="$2" token ready=0 kong
  kong="$(docker ps -q --filter "label=com.docker.compose.project=tkt-$env_id" --filter "label=com.docker.compose.service=kong")"
  [[ -n "$kong" ]] && docker restart "$kong" > /dev/null
  token="$(ticket_env token "$env_id")"
  for _ in $(seq 1 60); do
    if [[ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" "$E2E_BASE_URL$path")" == "200" ]]; then
      ready=1
      break
    fi
    sleep 2
  done
  if [[ $ready -ne 1 ]]; then
    echo "run-web-e2e: $what did not answer through the gateway within 120 s after its restart" >&2
    exit 1
  fi
}

settings=(--set BOOKING_REAPER_INTERVAL=2 --set PAYMENTS_ENABLED=true --set PAYMENT_PROVIDER_MODE=stub --set BOOKING_HOLD_TIMEOUT=600)
up=(up "$env_id" --checkout "$root" --services web,product,payment "${settings[@]}")
[[ -n "${E2E_ENV:-}" ]] || up+=(--fresh)
ticket_env "${up[@]}"
eval "$(ticket_env env "$env_id")"

ticket_env up "$env_id" --checkout "$root" --services web,product,payment "${settings[@]}" \
  --set "PAYMENT_PUBLIC_URL=$E2E_BASE_URL" --set "PAYMENT_RETURN_URL=$E2E_BASE_URL/payments/return"
eval "$(ticket_env env "$env_id")"
refresh_gateway "/api/v1/payments?limit=1" payment-service

npm --prefix "$root/web" run test:e2e -- "$@"

ticket_env up "$env_id" --checkout "$root" --services web,product,payment "${settings[@]}" \
  --set "PAYMENT_PUBLIC_URL=$E2E_BASE_URL" --set "PAYMENT_RETURN_URL=$E2E_BASE_URL/payments/return" \
  --set BOOKING_HOLD_TIMEOUT=90
eval "$(ticket_env env "$env_id")"
refresh_gateway "/api/v1/bookings" booking-service
E2E_SHORT_HOLD=1 npm --prefix "$root/web" run test:e2e -- payment-expiry.spec.ts
