#!/usr/bin/env python3
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.parse
from pathlib import Path

HERE = Path(__file__).parent
AMOUNT = 5000
BOOKINGS = ["A", "B", "C", "D", "E"]
METHODS = {"A": "vnpay", "B": "card", "C": "card", "D": "card", "E": "card"}


def setup():
    steps = [
        {"name": "register owner", "method": "POST", "path": "/api/v1/auth/register",
         "body": {"email": "e2e-t9-{{uid}}@example.com", "password": "{{uid}}{{uid}}"}, "expect": 201},
        {"name": "log in owner", "method": "POST", "path": "/api/v1/auth/login",
         "body": {"email": "e2e-t9-{{uid}}@example.com", "password": "{{uid}}{{uid}}"}, "expect": 200, "save": {"owner": "token"}},
        {"name": "admin publishes an event", "method": "POST", "path": "/api/v1/events", "as": "admin", "expect": 201,
         "save": {"event": "event.id"},
         "body": {"name": "T9 webhooks {{uid}}", "description": "payment evidence", "venue": "Test Arena",
                  "starts_at": "2031-01-01T19:00:00Z", "ends_at": "2031-01-01T22:00:00Z",
                  "layout": {"sections": [{"name": "A", "rows": 1, "seats_per_row": 6, "price_minor": AMOUNT}]}}},
        {"name": "list seats", "method": "GET", "path": "/api/v1/events/{{event}}/seats?limit=10", "expect": 200,
         "save": {f"seat{i}": f"data.{i - 1}.id" for i in range(1, 7)}},
    ]
    for i, b in enumerate(BOOKINGS, start=1):
        steps += [
            {"name": f"owner books a seat for {b}", "method": "POST", "path": "/api/v1/bookings", "as": "owner", "expect": 202,
             "save": {f"booking{b}": "id"}, "body": {"event_id": "{{event}}", "seat_ids": [f"{{{{seat{i}}}}}"]}},
            {"name": f"booking {b} is held", "method": "GET", "path": f"/api/v1/bookings/{{{{booking{b}}}}}", "as": "owner",
             "expect": 200, "match": {"status": "held"}, "within": 90},
            {"name": f"owner starts checkout for {b}", "method": "POST", "path": f"/api/v1/bookings/{{{{booking{b}}}}}/checkout",
             "as": "owner", "expect": 202},
            {"name": f"payable attempt appears for {b}", "method": "GET", "path": f"/api/v1/payments?booking_id={{{{booking{b}}}}}",
             "as": "owner", "expect": 200, "match": {"data.0.status": "payable"}, "within": 60},
            {"name": f"owner pays {b} by {METHODS[b]}", "method": "POST", "path": "/api/v1/payments", "as": "owner", "expect": 201,
             "save": {f"payment{b}": "id"}, "body": {"booking_id": f"{{{{booking{b}}}}}", "method": METHODS[b]}},
        ]
    steps += [
        {"name": "owner cancels booking C", "method": "POST", "path": "/api/v1/bookings/{{bookingC}}/cancel", "as": "owner", "expect": 200},
        {"name": "the attempt of C is cancelled", "method": "GET", "path": "/api/v1/payments/{{paymentC}}", "as": "owner",
         "expect": 200, "match": {"status": "cancelled"}, "within": 60},
    ]
    return {"title": "T9 setup: five held bookings with a pending attempt each (stub mode)", "steps": steps}


def login():
    return {"name": "log in owner", "method": "POST", "path": "/api/v1/auth/login",
            "body": {"email": "e2e-t9-{{uid}}@example.com", "password": "{{uid}}{{uid}}"}, "expect": 200, "save": {"owner": "token"}}


def payments():
    ids = {}
    for r in json.loads((HERE / "api.json").read_text()):
        if r["method"] == "POST" and r["path"] == "/api/v1/payments" and r["passed"]:
            ids[r["name"].split()[2]] = r["response"]["id"]
    return ids


def bookings():
    ids = {}
    for r in json.loads((HERE / "api.json").read_text()):
        if r["method"] == "POST" and r["path"] == "/api/v1/bookings" and r["passed"]:
            ids[r["name"].split()[-1]] = r["response"]["id"]
    return ids


def stub_sign(secret, payment_id, outcome):
    return hmac.new(secret.encode(), f"{payment_id}.{outcome}".encode(), hashlib.sha256).hexdigest()


def stub():
    secret, ids = os.environ["PAYMENT_STUB_SECRET"], payments()
    path = "/api/v1/payment-webhooks/stub"

    def post(name, pid, outcome, signature, expect):
        return {"name": name, "method": "POST", "path": path, "expect": expect, "no_redirect": True,
                "form": {"payment_id": pid, "outcome": outcome, "signature": signature}}

    steps = [
        login(),
        post("stub webhook with a wrong signature is refused", ids["D"], "succeed", "0" * 64, 400),
        {"name": "the refused webhook left D pending", "method": "GET", "path": f"/api/v1/payments/{ids['D']}", "as": "owner",
         "expect": 200, "match": {"status": "pending"}},
        post("stub webhook settles D as succeeded", ids["D"], "succeed", stub_sign(secret, ids["D"], "succeed"), 303),
        post("the same stub webhook again changes nothing", ids["D"], "succeed", stub_sign(secret, ids["D"], "succeed"), 303),
        {"name": "D is succeeded", "method": "GET", "path": f"/api/v1/payments/{ids['D']}", "as": "owner", "expect": 200,
         "match": {"status": "succeeded", "refund_status": "none"}},
        {"name": "booking D is confirmed", "method": "GET", "path": f"/api/v1/bookings/{bookings()['D']}", "as": "owner", "expect": 200,
         "match": {"status": "confirmed"}, "within": 90},
        post("stub webhook fails E", ids["E"], "fail", stub_sign(secret, ids["E"], "fail"), 303),
        {"name": "booking E is still held", "method": "GET", "path": f"/api/v1/bookings/{bookings()['E']}", "as": "owner", "expect": 200,
         "match": {"status": "held"}},
        {"name": "E is failed", "method": "GET", "path": f"/api/v1/payments/{ids['E']}", "as": "owner", "expect": 200,
         "match": {"status": "failed", "failure_reason": "provider_failed"}},
    ]
    return {"title": "T9 stub webhook (stub mode)", "steps": steps}


def vnpay_query(secret, payment_id, amount):
    params = {"vnp_TmnCode": "TMN", "vnp_TxnRef": payment_id, "vnp_Amount": str(amount * 100), "vnp_ResponseCode": "00",
              "vnp_TransactionStatus": "00", "vnp_TransactionNo": "14000001"}
    data = "&".join(f"{urllib.parse.quote_plus(k)}={urllib.parse.quote_plus(params[k])}" for k in sorted(params))
    params["vnp_SecureHash"] = hmac.new(secret.encode(), data.encode(), hashlib.sha512).hexdigest()
    return urllib.parse.urlencode(params)


def stripe_event(secret, event_id, payment_id, amount):
    body = json.dumps({"id": f"{event_id}_{os.environ['EVIDENCE_UID']}", "type": "checkout.session.completed", "data": {"object": {
        "id": "cs_evidence", "client_reference_id": payment_id, "payment_status": "paid", "amount_total": amount, "currency": "vnd"}}})
    stamp = str(int(time.time()))
    digest = hmac.new(secret.encode(), f"{stamp}.{body}".encode(), hashlib.sha256).hexdigest()
    return json.loads(body), {"Stripe-Signature": f"t={stamp},v1={digest}"}


def live():
    vn, st, ids, books = os.environ["VNPAY_HASH_SECRET"], os.environ["STRIPE_WEBHOOK_SECRET"], payments(), bookings()
    forged = vnpay_query(vn, ids["A"], AMOUNT).replace("vnp_SecureHash=", "vnp_SecureHash=00")
    route = "/api/v1/payment-webhooks/vnpay"

    def ipn(name, query, code):
        return {"name": name, "method": "GET", "path": f"{route}?{query}", "expect": 200, "match": {"RspCode": code}}

    def stripe(name, event_id, pid, amount, expect, wrong_key=False):
        body, headers = stripe_event(("0" * 32) if wrong_key else st, event_id, pid, amount)
        return {"name": name, "method": "POST", "path": "/api/v1/payment-webhooks/stripe", "expect": expect, "body": body, "headers": headers}

    unknown = "00000000-0000-4000-8000-000000000001"
    steps = [
        login(),
        {"name": "booking A is still held", "method": "GET", "path": f"/api/v1/bookings/{books['A']}", "as": "owner",
         "expect": 200, "match": {"status": "held"}},
        {"name": "booking B is still held", "method": "GET", "path": f"/api/v1/bookings/{books['B']}", "as": "owner",
         "expect": 200, "match": {"status": "held"}},
        ipn("VNPay IPN with a bad signature answers 97", forged, "97"),
        ipn("VNPay IPN for an unknown payment answers 01", vnpay_query(vn, unknown, AMOUNT), "01"),
        ipn("VNPay IPN with a differing amount answers 04", vnpay_query(vn, ids["A"], AMOUNT - 1), "04"),
        {"name": "A is still pending", "method": "GET", "path": f"/api/v1/payments/{ids['A']}", "as": "owner", "expect": 200,
         "match": {"status": "pending"}},
        ipn("VNPay IPN settles A", vnpay_query(vn, ids["A"], AMOUNT), "00"),
        ipn("VNPay IPN replay answers 02", vnpay_query(vn, ids["A"], AMOUNT), "02"),
        {"name": "A is succeeded", "method": "GET", "path": f"/api/v1/payments/{ids['A']}", "as": "owner", "expect": 200,
         "match": {"status": "succeeded", "refund_status": "none"}},
        {"name": "booking A is confirmed by the PaymentSucceeded consumer", "method": "GET", "path": f"/api/v1/bookings/{books['A']}",
         "as": "owner", "expect": 200, "match": {"status": "confirmed"}, "within": 90},
        stripe("Stripe webhook with a bad signature is refused", "evt_bad_signature", ids["B"], AMOUNT, 400, wrong_key=True),
        stripe("Stripe webhook with a differing amount is refused", "evt_bad_amount", ids["B"], AMOUNT + 1, 400),
        {"name": "B is still pending", "method": "GET", "path": f"/api/v1/payments/{ids['B']}", "as": "owner", "expect": 200,
         "match": {"status": "pending"}},
        stripe("Stripe webhook settles B", "evt_settle_b", ids["B"], AMOUNT, 200),
        stripe("the same Stripe event again changes nothing", "evt_settle_b", ids["B"], AMOUNT, 200),
        {"name": "B is succeeded", "method": "GET", "path": f"/api/v1/payments/{ids['B']}", "as": "owner", "expect": 200,
         "match": {"status": "succeeded", "refund_status": "none"}},
        {"name": "booking B is confirmed", "method": "GET", "path": f"/api/v1/bookings/{books['B']}", "as": "owner", "expect": 200,
         "match": {"status": "confirmed"}, "within": 90},
        stripe("a late Stripe success arrives for the cancelled attempt C", "evt_late_c", ids["C"], AMOUNT, 200),
        {"name": "C is succeeded and marked for refund", "method": "GET", "path": f"/api/v1/payments/{ids['C']}", "as": "owner",
         "expect": 200, "match": {"status": "succeeded", "refund_status": "pending"}},
        {"name": "booking C stays cancelled", "method": "GET", "path": f"/api/v1/bookings/{books['C']}", "as": "owner", "expect": 200,
         "match": {"status": "cancelled"}},
    ]
    return {"title": "T9 VNPay and Stripe webhooks (live mode with run-time secrets)", "steps": steps}


if __name__ == "__main__":
    out = {"setup": setup, "stub": stub, "live": live}[sys.argv[1]]()
    (HERE / f"scenario-{sys.argv[1]}.json").write_text(json.dumps(out, indent=2) + "\n")
