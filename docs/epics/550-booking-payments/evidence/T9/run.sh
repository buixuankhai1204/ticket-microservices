#!/bin/sh
set -eu
env_id="${1:?usage: run.sh <env id>}"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../../../.." && pwd)"
cd "$root"

PAYMENT_STUB_SECRET="$(openssl rand -hex 16)"
STRIPE_WEBHOOK_SECRET="$(openssl rand -hex 16)"
STRIPE_SECRET_KEY="$(openssl rand -hex 16)"
VNPAY_HASH_SECRET="$(openssl rand -hex 16)"
EVIDENCE_UID="$(openssl rand -hex 4)"
export PAYMENT_STUB_SECRET STRIPE_WEBHOOK_SECRET VNPAY_HASH_SECRET EVIDENCE_UID


wait_for_payment() {
  i=0
  until case "$(curl -s -o /dev/null -w '%{http_code}' "$E2E_BASE_URL/api/v1/payment-webhooks/stub/00000000-0000-4000-8000-000000000000")" in 000 | 502 | 503 | 504) false ;; *) true ;; esac; do
    i=$((i + 1))
    [ "$i" -lt 120 ] || { echo "payment-service did not come up" >&2; exit 1; }
    sleep 2
  done
}

rm -f "$here/api.json" "$here/api.md"

python3 scripts/ticket-env.py up "$env_id" --services payment,booking,user,event \
  --fresh --set PAYMENTS_ENABLED=true --set BOOKING_HOLD_TIMEOUT=3600 --set BOOKING_REAPER_INTERVAL=3600 --set PAYMENT_PROVIDER_MODE=stub --set "PAYMENT_STUB_SECRET=$PAYMENT_STUB_SECRET" >/dev/null
eval "$(python3 scripts/ticket-env.py env "$env_id")"
wait_for_payment

python3 "$here/gen.py" setup
python3 scripts/evidence.py run "$here/scenario-setup.json"
python3 "$here/gen.py" stub
python3 scripts/evidence.py run "$here/scenario-stub.json" --append

python3 scripts/ticket-env.py up "$env_id" --services payment,booking,user,event \
  --set BOOKING_HOLD_TIMEOUT=3600 --set BOOKING_REAPER_INTERVAL=3600 \
  --set PAYMENT_PROVIDER_MODE=live \
  --set "STRIPE_SECRET_KEY=$STRIPE_SECRET_KEY" \
  --set "STRIPE_WEBHOOK_SECRET=$STRIPE_WEBHOOK_SECRET" \
  --set VNPAY_TMN_CODE=TMN \
  --set "VNPAY_HASH_SECRET=$VNPAY_HASH_SECRET" >/dev/null
eval "$(python3 scripts/ticket-env.py env "$env_id")"
wait_for_payment
python3 "$here/gen.py" live
python3 scripts/evidence.py run "$here/scenario-live.json" --append

{
  echo
  echo "## How this was run"
  echo
  echo "Environment: \`ticket-env.py up $env_id --services payment,booking,user,event\` with \`PAYMENTS_ENABLED=true\`, \`PAYMENT_PROVIDER_MODE=stub\` and a run-time \`PAYMENT_STUB_SECRET\` for the first two scenarios, then the same \`up\` with \`PAYMENT_PROVIDER_MODE=live\`, \`VNPAY_TMN_CODE\`, and run-time \`VNPAY_HASH_SECRET\`, \`STRIPE_SECRET_KEY\` and \`STRIPE_WEBHOOK_SECRET\` for the third. Payments are created in stub mode, whose rows the live service then settles. The environment is brought up from scratch (\`--fresh\`) with a one-hour hold (\`BOOKING_HOLD_TIMEOUT=3600\`) and a one-hour reaper interval, so the holds outlast the stack restart into live mode; the live scenario still starts by checking that bookings A and B are held."
  echo
  echo "[\`run.sh\`](run.sh) runs everything and calls [\`gen.py\`](gen.py), which writes each scenario from the payment ids of the earlier steps and signs with the secrets \`run.sh\` generated with \`openssl rand\`. No secret or signature is committed, signature fields and the \`vnp_SecureHash\` query value are redacted in this report, and the generated scenario files are not committed because they carry those run-time signatures. \`scripts/evidence.py\` gained \`headers\`, \`form\`, \`no_redirect\` and the \`EVIDENCE_UID\` variable for this."
} >> "$here/api.md"
