#!/bin/sh
set -eu
env_id="${1:?usage: run.sh <env id>}"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../../../.." && pwd)"
cd "$root"

PAYMENT_STUB_SECRET="$(openssl rand -hex 16)"
EVIDENCE_UID="$(openssl rand -hex 4)"
export PAYMENT_STUB_SECRET EVIDENCE_UID

wait_for_payment() {
  i=0
  until case "$(curl -s -o /dev/null -w '%{http_code}' "$E2E_BASE_URL/api/v1/payment-webhooks/stub/00000000-0000-4000-8000-000000000000")" in 000 | 502 | 503 | 504) false ;; *) true ;; esac; do
    i=$((i + 1))
    [ "$i" -lt 120 ] || { echo "payment-service did not come up" >&2; exit 1; }
    sleep 2
  done
}

bring_up() {
  mode="$1"
  shift
  python3 scripts/ticket-env.py up "$env_id" --services payment,booking,user,event "$@" \
    --set PAYMENTS_ENABLED=true --set BOOKING_HOLD_TIMEOUT=3600 --set BOOKING_REAPER_INTERVAL=3600 \
    --set PAYMENT_PROVIDER_MODE=stub --set "PAYMENT_STUB_SECRET=$PAYMENT_STUB_SECRET" \
    --set "PAYMENT_STUB_REFUND_MODE=$mode" --set PAYMENT_REFUND_INTERVAL=3s >/dev/null
  eval "$(python3 scripts/ticket-env.py env "$env_id")"
  wait_for_payment
}

scenario() {
  python3 "$here/gen.py" "$1" "$2"
  python3 scripts/evidence.py run "$here/scenario-$1-$2.json" ${3:+"$3"}
}

rm -f "$here/api.json" "$here/api.md"

bring_up "" --fresh
scenario setup none
scenario pay ok --append
scenario settle ok --append

bring_up transient
scenario pay transient --append
scenario settle transient --append

bring_up permanent
scenario pay permanent --append
scenario settle permanent --append

{
  echo
  echo "## How this was run"
  echo
  echo "Environment: \`ticket-env.py up $env_id --services payment,booking,user,event\` with \`PAYMENTS_ENABLED=true\`, a one-hour hold, \`PAYMENT_PROVIDER_MODE=stub\`, a run-time \`PAYMENT_STUB_SECRET\` and \`PAYMENT_REFUND_INTERVAL=3s\`. The same \`up\` is run three times, from scratch the first time and on the same databases after that, with \`PAYMENT_STUB_REFUND_MODE\` empty (the stub provider accepts the refund), \`transient\` (it answers a 503) and \`permanent\` (it rejects the refund). Each time a booking is paid through the stub webhook, then cancelled, and the payment is read back."
  echo
  echo "[\`run.sh\`](run.sh) runs everything and calls [\`gen.py\`](gen.py), which writes each scenario from the ids of the earlier steps and signs the stub webhook with the secret \`run.sh\` generated. The generated scenario files are not committed because they carry the run-time signature, and the signature is redacted in this report."
} >> "$here/api.md"
