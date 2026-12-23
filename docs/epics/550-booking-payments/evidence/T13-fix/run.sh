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
  echo
  echo "Only the \`Location\` header and the 200 are proven above: the body is the web app's shell, which every unknown path also returns."
  echo
  echo "## Rate limit on the payment routes"
  echo
  echo "80 \`GET /api/v1/payments\` in a row through Kong (the old limit was 60 a minute), counted by status, then the limit header Kong answers with:"
  echo
  echo '```'
  token="$(python3 scripts/ticket-env.py token "$env_id")"
  for _ in $(seq 1 80); do
    curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $token" "$E2E_BASE_URL/api/v1/payments"
  done | sort | uniq -c
  curl -s -D - -o /dev/null -H "Authorization: Bearer $token" "$E2E_BASE_URL/api/v1/payments" | tr -d '\r' | grep -iE '^(x-)?ratelimit-limit'
  echo '```'
  echo
  echo "## Provider counters and alert rule"
  echo
  echo "Prometheus, query \`payment_provider_requests_total > 0\` (method, operation, outcome, count):"
  echo
  echo '```'
  sleep 30
  curl -s "http://127.0.0.1:$TICKET_ENV_PROMETHEUS_PORT/api/v1/query" --data-urlencode 'query=payment_provider_requests_total > 0' |
    python3 -c 'import json, sys
for r in json.load(sys.stdin)["data"]["result"]:
    print(r["metric"]["method"], r["metric"]["operation"], r["metric"]["outcome"], r["value"][1])'
  echo '```'
  echo
  echo "Grafana, provisioned alert rules whose uid starts with \`payment\`:"
  echo
  echo '```'
  grafana="$(docker ps -q --filter "label=com.docker.compose.project=tkt-$env_id" --filter label=com.docker.compose.service=grafana)"
  docker exec "$grafana" sh -c 'curl -s -u "$GF_SECURITY_ADMIN_USER:$GF_SECURITY_ADMIN_PASSWORD" http://localhost:3000/api/v1/provisioning/alert-rules' |
    python3 -c 'import json, sys
for r in json.load(sys.stdin):
    if r["uid"].startswith("payment"):
        print(r["uid"], "-", r["title"])'
  echo '```'
} >> "$here/api.md"
rm -f "$signed" "$signed.form"
python3 - "$here/api.json" "$here/api.md" <<'PY'
import pathlib, re, sys

for name in sys.argv[1:]:
    path = pathlib.Path(name)
    path.write_text(re.sub(r'(name=\\?"signature\\?" value=\\?")[0-9a-f]+', r"\1<redacted>", path.read_text()))
PY
