#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
a="$root/services/event-service/internal/adapter/http"
b="$root/services/analytics-service/internal/adapter/http"
status=0

for f in health.go metrics.go auth.go middleware.go; do
  if ! diff <(sed 's#services/event-service/#services/SERVICE/#' "$a/$f") \
            <(sed 's#services/analytics-service/#services/SERVICE/#' "$b/$f") >/dev/null; then
    echo "diverged: $f differs between event-service and analytics-service" >&2
    status=1
  fi
done

exit $status
