#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
if [ -f "$root/.env" ]; then
  set -a
  . "$root/.env"
  set +a
fi

is_loopback() {
  case "${1:-127.0.0.1}" in
    127.* | localhost | ::1) return 0 ;;
    *) return 1 ;;
  esac
}

if is_loopback "${HOST_BIND_IP:-}" && is_loopback "${KONG_PROXY_BIND_IP:-}"; then
  exit 0
fi

status=0
check() {
  local name="$1" default="$2"
  if [ "${!name:-$default}" = "$default" ]; then
    echo "default password in use: $name (ports are not bound to loopback only)" >&2
    status=1
  fi
}

check GRAFANA_ADMIN_PASSWORD admin
check USER_DB_PASSWORD user_service
check ANALYTICS_DB_PASSWORD analytics_service
check EVENT_DB_PASSWORD event_service
check BOOKING_DB_PASSWORD booking_service
check PRODUCT_DB_PASSWORD product_service

exit $status
