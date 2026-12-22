#!/bin/sh
set -eu
env_id="${1:?usage: mark-paid.sh <env id> [seconds]}"
seconds="${2:-60}"
container="tkt-${env_id}-postgres-payment-1"
i=0
while [ "$i" -lt "$seconds" ]; do
  docker exec "$container" psql -U payment_service -d payment_service -qc \
    "UPDATE payments SET status = 'succeeded' WHERE status = 'pending' AND created_at > now() - interval '2 minutes'" >/dev/null
  i=$((i + 1))
  sleep 1
done
