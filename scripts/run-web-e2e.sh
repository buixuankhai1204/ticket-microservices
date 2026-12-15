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

up=(up "$env_id" --checkout "$root" --services web,product --set BOOKING_REAPER_INTERVAL=2)
[[ -n "${E2E_ENV:-}" ]] || up+=(--fresh)
ticket_env "${up[@]}"
exports="$(ticket_env env "$env_id")"
eval "$exports"

npm --prefix "$root/web" run test:e2e -- "$@"
