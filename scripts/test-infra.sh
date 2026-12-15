#!/usr/bin/env bash
set -euo pipefail

pg_name="${TEST_INFRA_PREFIX:-tkt-testinfra}-postgres"
kafka_name="${TEST_INFRA_PREFIX:-tkt-testinfra}-kafka"
pg_port="${TEST_INFRA_PG_PORT:-35432}"
kafka_port="${TEST_INFRA_KAFKA_PORT:-39092}"
bind="${HOST_BIND_IP:-127.0.0.1}"

running() { [[ -n "$(docker ps -q --filter "name=^$1\$")" ]]; }

up() {
  if ! running "$pg_name"; then
    docker rm -f "$pg_name" >/dev/null 2>&1 || true
    docker run -d --name "$pg_name" --label tkt.testinfra=1 --memory 768m --tmpfs /var/lib/postgresql/data \
      -e POSTGRES_PASSWORD=postgres -p "$bind:$pg_port:5432" postgres:16-alpine \
      -c max_connections=600 -c fsync=off -c synchronous_commit=off -c full_page_writes=off >/dev/null
  fi
  if ! running "$kafka_name"; then
    docker rm -f "$kafka_name" >/dev/null 2>&1 || true
    docker run -d --name "$kafka_name" --label tkt.testinfra=1 --memory 1g -p "$bind:$kafka_port:9092" \
      -e KAFKA_NODE_ID=1 -e KAFKA_PROCESS_ROLES=broker,controller \
      -e KAFKA_LISTENERS=PLAINTEXT://:9092,CONTROLLER://:9093 \
      -e KAFKA_ADVERTISED_LISTENERS="PLAINTEXT://localhost:$kafka_port" \
      -e KAFKA_CONTROLLER_LISTENER_NAMES=CONTROLLER \
      -e KAFKA_LISTENER_SECURITY_PROTOCOL_MAP=CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT \
      -e KAFKA_CONTROLLER_QUORUM_VOTERS=1@localhost:9093 \
      -e KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR=1 -e KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR=1 \
      -e KAFKA_TRANSACTION_STATE_LOG_MIN_ISR=1 -e KAFKA_AUTO_CREATE_TOPICS_ENABLE=false \
      -e KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS=0 apache/kafka-native:3.8.0 >/dev/null
  fi
  for _ in $(seq 1 60); do
    if docker exec "$pg_name" pg_isready -U postgres >/dev/null 2>&1 &&
      docker exec "$kafka_name" bash -c 'exec 3<>/dev/tcp/localhost/9092' >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "test infrastructure did not become ready" >&2
  return 1
}

case "${1:-}" in
  up) up ;;
  env)
    echo "export TEST_DATABASE_URL='postgres://postgres:postgres@localhost:$pg_port/postgres?sslmode=disable'"
    echo "export TEST_KAFKA_BROKERS='localhost:$kafka_port'"
    ;;
  status) docker ps --filter label=tkt.testinfra=1 --format '{{.Names}} {{.Status}}' ;;
  down) docker rm -f -v "$pg_name" "$kafka_name" >/dev/null 2>&1 || true ;;
  *)
    echo "usage: $0 up|env|status|down   (then: eval \"\$($0 env)\"; scripts/run-tests.sh <tier> <service>)" >&2
    exit 2
    ;;
esac
