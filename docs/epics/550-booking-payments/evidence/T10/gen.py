#!/usr/bin/env python3
import hashlib
import hmac
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).parent
AMOUNT = 5000


def sign(secret, payment_id, outcome):
    return hmac.new(secret.encode(), f"{payment_id}.{outcome}".encode(), hashlib.sha256).hexdigest()


def login():
    return {"name": "log in owner", "method": "POST", "path": "/api/v1/auth/login",
            "body": {"email": "e2e-t10-{{uid}}@example.com", "password": "{{uid}}{{uid}}"}, "expect": 200, "save": {"owner": "token"}}


def setup():
    return {"title": "T10 setup", "steps": [
        {"name": "register owner", "method": "POST", "path": "/api/v1/auth/register",
         "body": {"email": "e2e-t10-{{uid}}@example.com", "password": "{{uid}}{{uid}}"}, "expect": 201},
        login(),
        {"name": "admin publishes an event", "method": "POST", "path": "/api/v1/events", "as": "admin", "expect": 201,
         "save": {"event": "event.id"},
         "body": {"name": "T10 refunds {{uid}}", "description": "payment evidence", "venue": "Test Arena",
                  "starts_at": "2031-01-01T19:00:00Z", "ends_at": "2031-01-01T22:00:00Z",
                  "layout": {"sections": [{"name": "A", "rows": 1, "seats_per_row": 6, "price_minor": AMOUNT}]}}},
        {"name": "list seats", "method": "GET", "path": "/api/v1/events/{{event}}/seats?limit=10", "expect": 200,
         "save": {f"seat{i}": f"data.{i - 1}.id" for i in range(1, 7)}},
    ]}


def setup_ids():
    event, seats = None, []
    for r in json.loads((HERE / "api.json").read_text()):
        if r["passed"] and r["method"] == "POST" and r["path"] == "/api/v1/events":
            event = r["response"]["event"]["id"]
        if r["passed"] and r["method"] == "GET" and r["path"].startswith("/api/v1/events/") and "/seats" in r["path"]:
            seats = [x["id"] for x in r["response"]["data"]]
    return event, seats


def booked_and_paid(tag, seat):
    b = f"booking{tag}"
    event, seats = setup_ids()
    return [
        {"name": f"owner books a seat for {tag}", "method": "POST", "path": "/api/v1/bookings", "as": "owner", "expect": 202,
         "save": {b: "id"}, "body": {"event_id": event, "seat_ids": [seats[seat - 1]]}},
        {"name": f"booking {tag} is held", "method": "GET", "path": f"/api/v1/bookings/{{{{{b}}}}}", "as": "owner",
         "expect": 200, "match": {"status": "held"}, "within": 90},
        {"name": f"owner starts checkout for {tag}", "method": "POST", "path": f"/api/v1/bookings/{{{{{b}}}}}/checkout",
         "as": "owner", "expect": 202},
        {"name": f"payable attempt appears for {tag}", "method": "GET", "path": f"/api/v1/payments?booking_id={{{{{b}}}}}",
         "as": "owner", "expect": 200, "match": {"data.0.status": "payable"}, "within": 60},
        {"name": f"owner pays {tag} by card", "method": "POST", "path": "/api/v1/payments", "as": "owner", "expect": 201,
         "save": {f"payment{tag}": "id"}, "body": {"booking_id": f"{{{{{b}}}}}", "method": "card"}},
    ]


def recorded(tag):
    ids = {}
    for r in json.loads((HERE / "api.json").read_text()):
        if not r["passed"]:
            continue
        if r["method"] == "POST" and r["path"] == "/api/v1/payments" and r["name"].split()[2] == tag:
            ids["payment"] = r["response"]["id"]
        if r["method"] == "POST" and r["path"] == "/api/v1/bookings" and r["name"].split()[-1] == tag:
            ids["booking"] = r["response"]["id"]
    return ids


def settle_and_cancel(tag, expect_after):
    ids = recorded(tag)
    secret = os.environ["PAYMENT_STUB_SECRET"]
    return [
        login(),
        {"name": f"stub webhook settles {tag} as succeeded", "method": "POST", "path": "/api/v1/payment-webhooks/stub",
         "expect": 303, "no_redirect": True,
         "form": {"payment_id": ids["payment"], "outcome": "succeed", "signature": sign(secret, ids["payment"], "succeed")}},
        {"name": f"booking {tag} is confirmed", "method": "GET", "path": f"/api/v1/bookings/{ids['booking']}", "as": "owner",
         "expect": 200, "match": {"status": "confirmed"}, "within": 90},
        {"name": f"owner cancels the paid booking {tag}", "method": "POST", "path": f"/api/v1/bookings/{ids['booking']}/cancel",
         "as": "owner", "expect": 200},
        {"name": f"payment {tag} " + expect_after[0], "method": "GET", "path": f"/api/v1/payments/{ids['payment']}", "as": "owner",
         "expect": 200, "match": expect_after[1], "within": 120},
    ]


CASES = {
    "ok": ("A", 1, ("is refunded with a provider reference", {"status": "succeeded", "refund_status": "refunded", "refund_attempts": 0})),
    "transient": ("B", 2, ("is back to pending with one attempt counted", {"status": "succeeded", "refund_status": "pending", "refund_attempts": 1})),
    "permanent": ("C", 3, ("has a failed refund", {"status": "succeeded", "refund_status": "failed", "refund_attempts": 1})),
}


if __name__ == "__main__":
    kind, name = sys.argv[1], sys.argv[2]
    if kind == "setup":
        out = setup()
    else:
        tag, seat, expect = CASES[name]
        steps = [login()] + booked_and_paid(tag, seat) if kind == "pay" else settle_and_cancel(tag, expect)
        out = {"title": f"T10 refund, provider {name}, {kind}", "steps": steps}
    (HERE / f"scenario-{kind}-{name}.json").write_text(json.dumps(out, indent=2) + "\n")
