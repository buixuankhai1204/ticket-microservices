import json
import subprocess
import sys
import time
import uuid

ENV = sys.argv[1]
GROUP = sys.argv[2] if len(sys.argv) > 2 else "booking-service-PaymentSucceeded"
P = "tkt-" + ENV
KAFKA = P + "-kafka-1"
BIN = "/opt/bitnami/kafka/bin/"
TOPIC = "payment.events"


def sql(query):
    out = subprocess.run(
        ["docker", "exec", P + "-postgres-booking-1", "psql", "-U", "booking_service", "-d", "booking_service", "-At", "-c", query],
        capture_output=True, text=True,
    ).stdout
    return [line.split("|") for line in out.split("\n") if line]


def inject(booking_id, user_id):
    event = {
        "event_id": str(uuid.uuid4()),
        "payment_id": str(uuid.uuid4()),
        "booking_id": booking_id,
        "user_id": user_id,
        "amount_minor": 5000,
        "currency": "VND",
        "method": "vnpay",
        "occurred_at": "2030-05-01T12:00:00Z",
    }
    message = "event_type:PaymentSucceeded\t%s\t%s\n" % (booking_id, json.dumps(event))
    subprocess.run(
        ["docker", "exec", "-i", KAFKA, BIN + "kafka-console-producer.sh", "--bootstrap-server", "localhost:9092",
         "--topic", TOPIC, "--property", "parse.headers=true", "--property", "parse.key=true"],
        input=message, text=True, capture_output=True, check=True,
    )
    print("injected PaymentSucceeded for", booking_id, time.strftime("%X"), flush=True)


def lag_is_zero():
    out = subprocess.run(
        ["docker", "exec", KAFKA, BIN + "kafka-consumer-groups.sh", "--bootstrap-server", "localhost:9092", "--describe", "--group", GROUP],
        capture_output=True, text=True,
    ).stdout
    rows = [row.split() for row in out.split("\n") if row.startswith(GROUP + " ") and TOPIC in row]
    return bool(rows) and all(r[5] == "0" or (r[5] == "-" and r[4] == "0") for r in rows)


def wait_consumed():
    while not lag_is_zero():
        time.sleep(1)
    print("group", GROUP, "has lag 0 on", TOPIC, time.strftime("%X"), flush=True)


done = [row[0] for row in sql("select id from bookings")]
first_seen = {}
step = 0
while step < 3:
    for booking_id, user_id, expired in sql("select id, user_id, hold_expires_at < now() from bookings where status = 'held' order by created_at"):
        if booking_id in done:
            continue
        first_seen.setdefault(booking_id, time.time())
        due = {0: time.time() - first_seen[booking_id] >= 4, 1: expired == "t", 2: True}[step]
        if due:
            inject(booking_id, user_id)
            done.append(booking_id)
            step += 1
            wait_consumed()
    time.sleep(1)
