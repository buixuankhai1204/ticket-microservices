#!/usr/bin/env python3
import base64
import datetime
import http.client
import json
import math
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_GATEWAY = "http://localhost:8000"
LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "::1"}
ADMIN_VARIABLES = ("EVENT_ADMIN_USER_IDS", "PRODUCT_ADMIN_USER_IDS")
NIL_ID = "00000000-0000-0000-0000-000000000000"
ATTEMPTS = 8
MAX_WAIT_SECONDS = 60
LOGIN_ROUTE = "/api/v1/auth/login"
LOGIN_THROTTLE = "too many login attempts"
CANCEL_REASON = "The rooftop is closed for repairs"
STOCK_PER_PRODUCT = 100
STOCKED_SKUS = ("DEMO-DRINK-1", "DEMO-DRINK-2", "DEMO-FOOD-1", "DEMO-SNACK-1", "DEMO-MERCH-1")
ORDER_ROUTE = "/api/v1/product-orders"
BOOKING_REFERENCE_LATE = "booking not confirmed"
DEFAULT_CUSTOMER_PASSWORD = "local-demo-only"
CUSTOMERS = (("an", 3), ("binh", 3), ("chi", 2), ("dung", 2), ("ha", 2))
BOOKING_PLAN = ("confirmed",) * 8 + ("held",) * 2 + ("cancelled",) * 2
ORDERS = 5
HOLD_POLLS = 60

EVENTS = (
    ("Midnight Premiere", "on_sale", "Galaxy Cinema, Hall 1", 14, (("Premium", 3, 8, 15000), ("Standard", 4, 10, 9000))),
    ("Symphony Under Stars", "on_sale", "City Opera Lawn", 30, (("Front", 2, 10, 60000), ("Middle", 3, 10, 40000), ("Back", 3, 10, 25000))),
    ("Indie Night Live", "on_sale", "The Warehouse", 45, (("Floor", 4, 10, 35000), ("Balcony", 2, 8, 50000))),
    ("City Derby Final", "on_sale", "Thong Nhat Arena", 60, (("VIP", 2, 10, 80000), ("West", 3, 10, 30000), ("East", 3, 10, 30000))),
    ("DevConf Saigon", "on_sale", "Riverside Convention Center", 90, (("Workshop", 2, 10, 120000), ("General", 4, 12, 70000))),
    ("Comedy Gala", "paused", "Laugh Factory", 75, (("Table", 4, 6, 45000), ("Bar", 2, 10, 25000))),
    ("Jazz on the Roof", "cancelled", "Skyline Terrace", 100, (("Lounge", 3, 8, 55000), ("Standing", 2, 10, 30000))),
    ("Winter Ballet", "draft", "National Theatre", 120, (("Stalls", 4, 10, 75000), ("Circle", 3, 10, 50000))),
)

PRODUCTS = (
    ("DEMO-DRINK-1", "Iced Lemon Tea", "drink", 2500),
    ("DEMO-DRINK-2", "Craft Cola", "drink", 3000),
    ("DEMO-DRINK-3", "Mineral Water", "drink", 1500),
    ("DEMO-FOOD-1", "Chicken Banh Mi", "food", 4500),
    ("DEMO-FOOD-2", "Margherita Flatbread", "food", 8000),
    ("DEMO-FOOD-3", "Beef Sliders", "food", 9500),
    ("DEMO-SNACK-1", "Caramel Popcorn", "snack", 5000),
    ("DEMO-SNACK-2", "Salted Cashews", "snack", 4000),
    ("DEMO-MERCH-1", "Event T-Shirt", "merchandise", 25000),
    ("DEMO-MERCH-2", "Poster Print", "merchandise", 12000),
)


class SeedError(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def loopback_base(url):
    try:
        parts = urllib.parse.urlsplit(url)
        host, port = parts.hostname, parts.port
    except ValueError:
        raise SeedError("the gateway URL is not valid")
    if parts.scheme not in ("http", "https") or host not in LOOPBACK_HOSTS:
        raise SeedError("the gateway URL must be http(s) on localhost, 127.0.0.1 or ::1")
    netloc = f"[{host}]" if ":" in host else host
    return f"{parts.scheme}://{netloc}" + (f":{port}" if port else "")


def retry_delay(header, attempt):
    try:
        wait = float(header)
    except (TypeError, ValueError):
        wait = 2.0**attempt
    wait = wait if math.isfinite(wait) else 2.0**attempt
    return min(max(wait, 1.0), MAX_WAIT_SECONDS)


def retryable(path, status, payload):
    error = str(payload.get("error")) if isinstance(payload, dict) else ""
    if status == 429:
        return not (path == LOGIN_ROUTE and LOGIN_THROTTLE in error)
    return status == 409 and path == ORDER_ROUTE and error == BOOKING_REFERENCE_LATE


class Gateway:
    def __init__(self, base, sleep):
        self.base = base
        self.sleep = sleep
        self.last = None
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())

    def send(self, method, path, body, token):
        headers = {"Accept": "application/json"}
        if body is not None:
            headers["Content-Type"] = "application/json"
        if token:
            headers["Authorization"] = f"Bearer {token}"
        data = None if body is None else json.dumps(body).encode()
        try:
            request = urllib.request.Request(self.base + path, data=data, headers=headers, method=method)
            try:
                with self.opener.open(request, timeout=30) as response:
                    status, retry_after, raw = response.status, None, response.read()
            except urllib.error.HTTPError as error:
                status, retry_after, raw = error.code, error.headers.get("Retry-After"), error.read()
        except (OSError, ValueError, http.client.HTTPException):
            return 0, None, None
        try:
            return status, retry_after, json.loads(raw)
        except ValueError:
            return status, retry_after, None

    def call(self, method, path, expect, body=None, token=None):
        for attempt in range(ATTEMPTS):
            status, retry_after, payload = self.send(method, path, body, token)
            if not retryable(path, status, payload) or attempt == ATTEMPTS - 1:
                break
            wait = retry_delay(retry_after, attempt)
            print(f"{method} {path} answered {status}, waiting {wait:.0f}s", flush=True)
            self.sleep(wait)
        self.last = f"{method} {path} answered {status}"
        if status not in expect or (status < 300 and not isinstance(payload, dict)):
            raise SeedError(f"{method} {path} answered {status or 'nothing'}")
        return status, payload

    def pages(self, path, token=None):
        items = []
        while True:
            _, page = self.call("GET", f"{path}?limit=100&offset={len(items)}", (200,), token=token)
            items += page["data"]
            if not page["pagination"]["has_more"] or not page["data"]:
                return items


def subject(token):
    try:
        claims = token.split(".")[1]
        return json.loads(base64.urlsafe_b64decode(claims + "=" * (-len(claims) % 4)))["sub"]
    except (IndexError, ValueError, KeyError, TypeError):
        return "unknown (the token is not a JWT)"


def sign_in(gateway, credentials):
    status, payload = gateway.call("POST", "/api/v1/auth/register", (201, 400), credentials)
    if status == 400 and "already registered" not in str((payload or {}).get("error")):
        raise SeedError("POST /api/v1/auth/register answered 400")
    _, payload = gateway.call("POST", LOGIN_ROUTE, (200,), credentials)
    return payload["token"]


def admin_token(gateway, env):
    if env.get("SEED_ADMIN_TOKEN"):
        return env["SEED_ADMIN_TOKEN"].strip()
    email, password = env.get("SEED_ADMIN_EMAIL"), env.get("SEED_ADMIN_PASSWORD")
    if not email or not password:
        raise SeedError("set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD, or SEED_ADMIN_TOKEN")
    return sign_in(gateway, {"email": email, "password": password})


def existing_events(gateway, token):
    status, _ = gateway.call("GET", "/api/v1/admin/events?limit=1", (200, 403), token=token)
    if status == 200:
        status, _ = gateway.call("GET", f"/api/v1/products/events/{NIL_ID}/inventory", (200, 403), token=token)
    if status == 403:
        return None
    found = {}
    for item in gateway.pages("/api/v1/admin/events", token):
        found.setdefault(item["event"]["name"], item["event"])
    return found


def event_request(name, status, venue, days, sections, now):
    starts = (now + datetime.timedelta(days=days)).replace(hour=19, minute=0, second=0, microsecond=0)
    return {
        "name": name,
        "description": f"{name} at {venue}.",
        "venue": venue,
        "starts_at": starts.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "ends_at": (starts + datetime.timedelta(hours=3)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "status": "draft" if status == "draft" else "on_sale",
        "layout": {
            "sections": [
                {"name": section, "rows": rows, "seats_per_row": per_row, "price_minor": price}
                for section, rows, per_row, price in sections
            ]
        },
    }


def seed_events(gateway, token, found, count, now):
    stocked, on_sale = [], []
    for name, planned, venue, days, sections in EVENTS:
        event = found.get(name)
        if event:
            count["skipped"] += 1
            print(f"skipped event {name}")
        else:
            body = event_request(name, planned, venue, days, sections, now)
            _, payload = gateway.call("POST", "/api/v1/events", (201,), body, token)
            event = payload["event"]
            count["created"] += 1
            print(f"created event {name}")
        status = event["status"]
        route = f"/api/v1/admin/events/{event['id']}"
        if planned == "paused" and status == "on_sale":
            gateway.call("POST", f"{route}/pause", (200,), token=token)
            print(f"paused event {name}")
        elif planned == "cancelled" and status in ("on_sale", "paused"):
            gateway.call("POST", f"{route}/cancel", (200,), {"reason": CANCEL_REASON}, token)
            print(f"cancelled event {name}")
        if planned in ("on_sale", "paused") and status != "cancelled":
            stocked.append((name, event["id"]))
        if planned == "on_sale":
            on_sale.append(event["id"])
    return stocked, on_sale


def seed_products(gateway, token, count):
    ids = {product["sku"]: product["id"] for product in gateway.pages("/api/v1/products")}
    for sku, name, category, price in PRODUCTS:
        if sku in ids:
            count["skipped"] += 1
            print(f"skipped product {sku}")
            continue
        body = {"sku": sku, "name": name, "category": category, "price_minor": price}
        _, payload = gateway.call("POST", "/api/v1/products", (201,), body, token)
        ids[sku] = payload["id"]
        count["created"] += 1
        print(f"created product {sku}")
    return ids


def seed_stock(gateway, token, events, ids, count):
    for name, event_id in events:
        route = f"/api/v1/products/events/{event_id}/inventory"
        present = {entry["product_id"] for entry in gateway.pages(route, token)}
        for sku in STOCKED_SKUS:
            if ids[sku] in present:
                count["skipped"] += 1
                continue
            gateway.call("PUT", f"{route}/{ids[sku]}", (200,), {"stock_total": STOCK_PER_PRODUCT}, token)
            count["created"] += 1
            print(f"stocked {sku} for {name}")


def request_booking(gateway, token, event_id, seats):
    free = [seat["id"] for seat in gateway.pages(f"/api/v1/events/{event_id}/seats") if seat["status"] == "available"]
    if len(free) < seats:
        raise SeedError(f"GET /api/v1/events/{event_id}/seats answered 200 with fewer than {seats} available seats")
    body = {"event_id": event_id, "seat_ids": free[:seats]}
    _, booking = gateway.call("POST", "/api/v1/bookings", (202,), body, token)
    return booking


def wait_for_hold(gateway, token, booking_id):
    route = f"/api/v1/bookings/{booking_id}"
    for _ in range(HOLD_POLLS):
        _, booking = gateway.call("GET", route, (200,), token=token)
        if booking["status"] == "cancelled":
            raise SeedError(f"booking {booking_id} was cancelled by the saga, GET {route} answered 200")
        if booking["status"] != "pending":
            return booking
        gateway.sleep(1)
    raise SeedError(f"booking {booking_id} was not held in time, GET {route} answered 200 still pending")


def settle_booking(gateway, token, booking, planned):
    if booking["status"] == "pending":
        booking = wait_for_hold(gateway, token, booking["id"])
    if booking["status"] == "held" and planned != "held":
        action = "confirm" if planned == "confirmed" else "cancel"
        route = f"/api/v1/bookings/{booking['id']}/{action}"
        _, booking = gateway.call("POST", route, (200,), token=token)
        if booking["status"] != planned:
            raise SeedError(f"booking {booking['id']} is {booking['status']}, POST {route} answered 200")
        print(f"{booking['status']} booking {booking['id']}")
    return booking


def place_order(gateway, token, booking, number):
    menu = gateway.pages(f"/api/v1/products/events/{booking['event_id']}/menu")
    ids = {item["product"]["sku"]: item["product"]["id"] for item in menu}
    wanted = [STOCKED_SKUS[(number + step) % len(STOCKED_SKUS)] for step in (0, 1)]
    items = [{"product_id": ids[sku], "quantity": 1 + step} for step, sku in enumerate(wanted) if sku in ids]
    if not items:
        raise SeedError(f"GET /api/v1/products/events/{booking['event_id']}/menu answered 200 without the demo products")
    gateway.call("POST", ORDER_ROUTE, (201,), {"booking_id": booking["id"], "items": items}, token)


def seed_activity(gateway, env, events, count):
    password = env.get("SEED_CUSTOMER_PASSWORD") or DEFAULT_CUSTOMER_PASSWORD
    emails = [f"demo.{name}@example.com" for name, _ in CUSTOMERS]
    number, unconfirmed = 0, 0
    for email, (_, quota) in zip(emails, CUSTOMERS):
        token = sign_in(gateway, {"email": email, "password": password})
        bookings = {}
        for booking in gateway.pages("/api/v1/bookings", token):
            bookings.setdefault(booking["event_id"], booking)
        ordered = None
        for _ in range(quota):
            event_id = events[number % len(events)]
            booking = bookings.get(event_id)
            if booking:
                count["skipped"] += 1
                print(f"skipped booking {booking['id']} of {email}")
            else:
                booking = request_booking(gateway, token, event_id, 1 + number % 3)
                count["created"] += 1
                print(f"created booking {booking['id']} of {email}")
            planned = BOOKING_PLAN[number]
            booking = settle_booking(gateway, token, booking, planned)
            if planned != "cancelled" and booking["status"] != "confirmed":
                unconfirmed += 1
            if planned == "confirmed" and booking["status"] == "cancelled":
                print(f"booking {booking['id']} of {email} is cancelled, left as it is")
            if number < ORDERS and booking["status"] == "confirmed":
                if ordered is None:
                    ordered = {order["booking_id"] for order in gateway.pages(ORDER_ROUTE, token)}
                if booking["id"] in ordered:
                    count["skipped"] += 1
                    print(f"skipped order of booking {booking['id']}")
                else:
                    place_order(gateway, token, booking, number)
                    count["created"] += 1
                    print(f"created order of booking {booking['id']}")
            number += 1
    print(f"demo customers: {', '.join(emails)} with password {password}")
    return unconfirmed


def seed(gateway, env, now):
    token = admin_token(gateway, env)
    found = existing_events(gateway, token)
    if found is None:
        print(f"the admin user {subject(token)} is not allowed to administer events and products.")
        print("Add that id to these variables in .env:")
        for variable in ADMIN_VARIABLES:
            print(f"  {variable}={subject(token)}")
        print("Then run: docker compose up -d event-service product-service && docker compose restart kong")
        return 2
    count = {"created": 0, "skipped": 0}
    stocked, on_sale = seed_events(gateway, token, found, count, now)
    ids = seed_products(gateway, token, count)
    seed_stock(gateway, token, stocked, ids, count)
    unconfirmed = seed_activity(gateway, env, on_sale, count)
    print(f"done: {count['created']} created, {count['skipped']} skipped, {unconfirmed} bookings left unconfirmed")
    return 0


def main(env=os.environ, sleep=time.sleep):
    gateway = None
    try:
        gateway = Gateway(loopback_base(env.get("SEED_GATEWAY_URL") or DEFAULT_GATEWAY), sleep)
        return seed(gateway, env, datetime.datetime.now(datetime.timezone.utc))
    except SeedError as error:
        print(f"seeding stopped: {error}", file=sys.stderr)
        return 1
    except (KeyError, TypeError, AttributeError):
        print(f"seeding stopped: {gateway.last} with an unexpected body", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
