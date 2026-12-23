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


def throttled_login(path, payload):
    return path == LOGIN_ROUTE and isinstance(payload, dict) and LOGIN_THROTTLE in str(payload.get("error"))


class Gateway:
    def __init__(self, base, sleep):
        self.base = base
        self.sleep = sleep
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
            if status != 429 or throttled_login(path, payload) or attempt == ATTEMPTS - 1:
                break
            wait = retry_delay(retry_after, attempt)
            print(f"rate limited on {method} {path}, waiting {wait:.0f}s", flush=True)
            self.sleep(wait)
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


def admin_token(gateway, env):
    if env.get("SEED_ADMIN_TOKEN"):
        return env["SEED_ADMIN_TOKEN"].strip()
    email, password = env.get("SEED_ADMIN_EMAIL"), env.get("SEED_ADMIN_PASSWORD")
    if not email or not password:
        raise SeedError("set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD, or SEED_ADMIN_TOKEN")
    credentials = {"email": email, "password": password}
    status, payload = gateway.call("POST", "/api/v1/auth/register", (201, 400), credentials)
    if status == 400 and "already registered" not in str((payload or {}).get("error")):
        raise SeedError("POST /api/v1/auth/register answered 400")
    _, payload = gateway.call("POST", LOGIN_ROUTE, (200,), credentials)
    return payload["token"]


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
    stocked = []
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
    return stocked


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
    events = seed_events(gateway, token, found, count, now)
    ids = seed_products(gateway, token, count)
    seed_stock(gateway, token, events, ids, count)
    print(f"done: {count['created']} created, {count['skipped']} skipped")
    return 0


def main(env=os.environ, sleep=time.sleep):
    try:
        gateway = Gateway(loopback_base(env.get("SEED_GATEWAY_URL") or DEFAULT_GATEWAY), sleep)
        return seed(gateway, env, datetime.datetime.now(datetime.timezone.utc))
    except SeedError as error:
        print(f"seeding stopped: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
