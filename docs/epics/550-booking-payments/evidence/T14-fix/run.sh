#!/bin/sh
set -eu
env_id="${1:?usage: run.sh <env id>}"
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/../../../../.."

python3 scripts/ticket-env.py up "$env_id" --services payment,booking,event,user --fresh \
  --set PAYMENTS_ENABLED=true --set BOOKING_HOLD_TIMEOUT=90 --set PAYMENT_PROVIDER_MODE=stub \
  --set PAYMENT_STUB_QUERY_MODE=paid --set PAYMENT_RECONCILE_INTERVAL=5s --set PAYMENT_REFUND_INTERVAL=1h >/dev/null
eval "$(python3 scripts/ticket-env.py env "$env_id")"

for path in /api/v1/users /api/v1/payments; do
  i=0
  until [ "$(curl -s -o /dev/null -w '%{http_code}' "$E2E_BASE_URL$path")" = 401 ]; do
    i=$((i + 1))
    [ "$i" -lt 120 ] || { echo "$path did not come up" >&2; exit 1; }
    sleep 2
  done
done

rm -f "$here/api.json" "$here/api.md"
python3 scripts/evidence.py run "$here/scenario.json"

{
  echo
  echo "## How this was run"
  echo
  echo "[\`run.sh\`](run.sh) \`<env id>\` starts a fresh environment and runs [\`scenario.json\`](scenario.json). The scenario needs these settings and does not pass on a default environment, where a hold lasts 600s and the last step waits 150s:"
  echo
  echo '```'
  echo "ticket-env.py up <env id> --services payment,booking,event,user --fresh"
  echo "  --set PAYMENTS_ENABLED=true"
  echo "  --set BOOKING_HOLD_TIMEOUT=90"
  echo "  --set PAYMENT_PROVIDER_MODE=stub"
  echo "  --set PAYMENT_STUB_QUERY_MODE=paid"
  echo "  --set PAYMENT_RECONCILE_INTERVAL=5s"
  echo "  --set PAYMENT_REFUND_INTERVAL=1h"
  echo '```'
  echo
  echo "The 90s hold makes the session expire during the run, the stub provider answers every status query with paid, and the one hour refund interval keeps the refund \`pending\` while it is read."
} >> "$here/api.md"
