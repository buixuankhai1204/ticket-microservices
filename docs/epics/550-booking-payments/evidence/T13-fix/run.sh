#!/bin/sh
set -eu
env_id="${1:?usage: run.sh <env id>}"
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/../../../../.."

PAYMENT_STUB_SECRET="$(openssl rand -hex 16)"
export PAYMENT_STUB_SECRET
python3 scripts/ticket-env.py up "$env_id" --services payment,booking,event,user,web --with monitoring \
  --set PAYMENTS_ENABLED=true --set BOOKING_HOLD_TIMEOUT=600 --set "PAYMENT_STUB_SECRET=$PAYMENT_STUB_SECRET" >/dev/null
eval "$(python3 scripts/ticket-env.py env "$env_id")"

rm -f "$here/api.json" "$here/api.md"
python3 scripts/evidence.py run "$here/scenario.json"

signed="$here/scenario-signed.json"
python3 - "$here/api.json" "$signed" <<'PY'
import hashlib, hmac, json, os, sys

steps = json.load(open(sys.argv[1]))
steps = steps.get("steps", steps) if isinstance(steps, dict) else steps
payment = next(s["response"]["id"] for s in steps if s["name"] == "start a VNPay payment")
signature = hmac.new(os.environ["PAYMENT_STUB_SECRET"].encode(), f"{payment}.succeed".encode(), hashlib.sha256).hexdigest()
form = {"payment_id": payment, "outcome": "succeed", "signature": signature}
submit = {"method": "POST", "path": "/api/v1/payment-webhooks/stub", "form": form}
json.dump({"title": "T13-fix", "steps": [
    {"name": "stub outcome is answered with a 303", "expect": 303, "no_redirect": True, **submit},
    {"name": "following the 303 lands on the web app", "expect": 200, **submit},
    ]}, open(sys.argv[2], "w"))
with open(sys.argv[2] + ".form", "w") as out:
    out.write("&".join(f"{k}={v}" for k, v in form.items()))
PY
python3 scripts/evidence.py run "$signed" --append

{
  echo
  echo "## Where the 303 points"
  echo
  echo "\`PAYMENT_RETURN_URL\` is not set for this environment, so it is the compose default. The same outcome posted once more with \`curl -D -\` answers:"
  echo
  echo '```'
  curl -s -D - -o /dev/null -X POST --data @"$signed.form" "$E2E_BASE_URL/api/v1/payment-webhooks/stub" | tr -d '\r' | grep -iE '^(HTTP/|location:)'
  echo '```'
} >> "$here/api.md"
rm -f "$signed" "$signed.form"
python3 - "$here/api.json" "$here/api.md" <<'PY'
import pathlib, re, sys

for name in sys.argv[1:]:
    path = pathlib.Path(name)
    path.write_text(re.sub(r'(name=\\?"signature\\?" value=\\?")[0-9a-f]+', r"\1<redacted>", path.read_text()))
PY
