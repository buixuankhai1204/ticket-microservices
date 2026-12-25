#!/bin/bash
set -eu
ENV_ID=${1:?usage: run.sh <env id>}
DIR=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$DIR/../../../../.." && pwd)
cd "$ROOT"
python3 scripts/ticket-env.py up "$ENV_ID" --services booking,event,user --fresh \
  --set PAYMENTS_ENABLED=true --set BOOKING_HOLD_TIMEOUT=45 --set BOOKING_REAPER_INTERVAL=3600 >/dev/null
eval "$(python3 scripts/ticket-env.py env "$ENV_ID")"
token=$(python3 scripts/ticket-env.py token "$ENV_ID")
for path in /api/v1/users /api/v1/events /api/v1/bookings; do
  i=0
  until [ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" "$E2E_BASE_URL$path")" = 200 ]; do
    i=$((i + 1))
    [ "$i" -lt 120 ] || { echo "$path did not come up" >&2; exit 1; }
    sleep 2
  done
done
rm -f "$DIR/api.json" "$DIR/api.md"
python3 "$DIR/inject.py" "$ENV_ID" > "$DIR/inject.log" 2>&1 &
INJECTOR=$!
trap 'kill "$INJECTOR" 2>/dev/null || true' EXIT
python3 scripts/evidence.py run "$DIR/scenario.json"
wait "$INJECTOR"
{
  echo
  echo "## How this was run"
  echo
  echo "[\`run.sh\`](run.sh) \`<env id>\` starts a fresh environment and runs [\`scenario.json\`](scenario.json):"
  echo
  echo '```'
  echo "ticket-env.py up <env id> --services booking,event,user --fresh"
  echo "  --set PAYMENTS_ENABLED=true"
  echo "  --set BOOKING_HOLD_TIMEOUT=45"
  echo "  --set BOOKING_REAPER_INTERVAL=3600"
  echo '```'
  echo
  echo "It starts \`inject.py\` in the background, runs the scenario, and waits for the injector. The injector reads the booking DB and the booking-service access log and publishes a \`PaymentSucceeded\` (key = booking id, header \`event_type\`) to \`payment.events\` through the broker container's console producer. After each one it waits until \`kafka-consumer-groups.sh --describe\` shows lag 0 for \`booking-service-PaymentSucceeded\`:"
  echo
  echo "1. the first held booking, once the access log shows the scenario's plain confirm answered 409;"
  echo "2. the second booking, once its 45 second hold has expired (a no-op);"
  echo "3. the third booking, once the access log shows the scenario has read it again after it was held. The scenario then waits to see it \`confirmed\` before it reads the second booking."
  echo
  echo "Because step 3 is published only after the lag of step 2 reached 0, the second booking's last read happens after its event was consumed."
  echo
  echo "### Injector output"
  echo
  echo '```'
  cat "$DIR/inject.log"
  echo '```'
  echo
  echo "### Consumer log lines"
  echo
  echo '```'
  docker logs "tkt-$ENV_ID-booking-service-1" 2>&1 | grep 'saga event processed' | grep 'PaymentSucceeded' | python3 -c "
import sys, json
for line in sys.stdin:
    d = json.loads(line)
    s = d.get('span', {})
    print(d['timestamp'], d['fields']['message'], s.get('group'), s.get('aggregate_id'))
"
  echo '```'
} >> "$DIR/api.md"
rm -f "$DIR/inject.log"
