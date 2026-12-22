#!/bin/bash
set -eu
ENV_ID=${1:?usage: run.sh <env id>}
DIR=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$DIR/../../../../.." && pwd)
cd "$ROOT"
eval "$(python3 scripts/ticket-env.py env "$ENV_ID")"
python3 "$DIR/inject.py" "$ENV_ID" > "$DIR/inject.log" 2>&1 &
INJECTOR=$!
python3 scripts/evidence.py run "$DIR/scenario.json"
wait "$INJECTOR"
{
  echo
  echo "## How this was run"
  echo
  echo "Environment: \`python3 scripts/ticket-env.py up $ENV_ID --services booking --set PAYMENTS_ENABLED=true --set BOOKING_HOLD_TIMEOUT=30 --set BOOKING_REAPER_INTERVAL=3600\`, then \`python3 scripts/ticket-env.py add $ENV_ID user event\`."
  echo
  echo "Then \`docs/epics/550-booking-payments/evidence/T4/run.sh $ENV_ID\`. It starts \`inject.py\` in the background, runs \`scenario.json\`, and waits for the injector. The injector reads the booking DB and publishes a \`PaymentSucceeded\` (key = booking id, header \`event_type\`) to \`payment.events\` through the broker container's console producer, in this order, waiting after each one until \`kafka-consumer-groups.sh --describe\` shows lag 0 for \`booking-service-PaymentSucceeded\`:"
  echo
  echo "1. the first held booking, 4 seconds after it is seen held (the scenario's plain confirm has already answered 409);"
  echo "2. the second booking once its 30 second hold has expired (a no-op);"
  echo "3. the third booking, which the scenario waits to see \`confirmed\` before it reads the second booking again."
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
