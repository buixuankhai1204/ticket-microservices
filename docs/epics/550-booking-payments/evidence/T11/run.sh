#!/bin/sh
set -eu
env_id="${1:?usage: run.sh <env id>}"
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/../../../../.."

up() {
  python3 scripts/ticket-env.py up "$env_id" --services payment,booking,event,user --fresh "$@" >/dev/null
  eval "$(python3 scripts/ticket-env.py env "$env_id")"
  token=$(python3 scripts/ticket-env.py token "$env_id")
  for path in /api/v1/users /api/v1/events /api/v1/bookings /api/v1/payments; do
    i=0
    until [ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" "$E2E_BASE_URL$path")" = 200 ]; do
      i=$((i + 1))
      [ "$i" -lt 120 ] || { echo "$path did not come up" >&2; exit 1; }
      sleep 2
    done
  done
}

up --set PAYMENTS_ENABLED=true --set BOOKING_HOLD_TIMEOUT=45 --set BOOKING_REAPER_INTERVAL=3600 \
  --set PAYMENT_PROVIDER_MODE=stub --set PAYMENT_RECONCILE_INTERVAL=5s --set PAYMENT_STUB_QUERY_MODE=paid
rm -f "$here/api.json" "$here/api.md"
python3 scripts/evidence.py run "$here/scenario.json"

up --set PAYMENT_STUB_QUERY_MODE=
python3 scripts/evidence.py run "$here/scenario-expired.json" --append

up --set PAYMENT_STUB_QUERY_MODE=unreachable
python3 scripts/evidence.py run "$here/scenario-unreachable.json" --append

{
  echo
  echo "## How this was run"
  echo
  echo "[\`run.sh\`](run.sh) \`<env id>\` runs the three scenarios, each on a fresh environment, changing only the stub provider's answer to status queries between them. The environment keeps the earlier \`--set\` values:"
  echo
  echo '```'
  echo "ticket-env.py up <env id> --services payment,booking,event,user --fresh"
  echo "  --set PAYMENTS_ENABLED=true"
  echo "  --set BOOKING_HOLD_TIMEOUT=45"
  echo "  --set BOOKING_REAPER_INTERVAL=3600"
  echo "  --set PAYMENT_PROVIDER_MODE=stub"
  echo "  --set PAYMENT_RECONCILE_INTERVAL=5s"
  echo "  --set PAYMENT_STUB_QUERY_MODE=paid          scenario.json"
  echo "ticket-env.py up <env id> --services payment,booking,event,user --fresh --set PAYMENT_STUB_QUERY_MODE=             scenario-expired.json"
  echo "ticket-env.py up <env id> --services payment,booking,event,user --fresh --set PAYMENT_STUB_QUERY_MODE=unreachable  scenario-unreachable.json"
  echo '```'
  echo
  echo "The 45s hold is also the provider session's expiry, so the attempt becomes overdue during the run. The one hour reaper interval keeps the booking held, so the late answer is not turned into a refund. Each scenario's last step polls until the attempt reaches the state it asserts."
} >> "$here/api.md"
