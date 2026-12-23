import base64
import contextlib
import importlib.util
import io
import json
import re
import threading
import unittest
import urllib.parse
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

SPEC = importlib.util.spec_from_file_location("seed_demo", Path(__file__).with_name("seed-demo.py"))
seed_demo = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(seed_demo)

PASSWORD = "admin-password-hunter2"
CLAIMS = base64.urlsafe_b64encode(json.dumps({"sub": "admin-id-1"}).encode()).decode().rstrip("=")
TOKEN = f"header.{CLAIMS}.signature"
PAGE_SIZE = 3


class Fake:
    def __init__(self):
        self.users = set()
        self.events = {}
        self.products = {}
        self.inventory = {}
        self.bookings = {}
        self.orders = []
        self.saga = "held"
        self.confirms_as = "confirmed"
        self.requests = []
        self.failures = []

    def fail(self, method, pattern, status, payload=None, headers=None, times=1):
        self.failures.append([method, pattern, status, payload or {"error": "boom"}, headers or {}, times])

    def writes(self):
        return [(m, p, s) for m, p, s in self.requests if m in ("POST", "PUT") and p != "/api/v1/auth/login"]

    def handle(self, method, path, query, body, user):
        for failure in self.failures:
            if failure[0] == method and re.fullmatch(failure[1], path) and failure[5]:
                failure[5] -= 1
                return failure[2], failure[3], failure[4]
        status, payload = self.route(method, path, query, body, user)
        return status, payload, {}

    def route(self, method, path, query, body, user):
        if path == "/api/v1/auth/register":
            if body["email"] in self.users:
                return 400, {"error": "email already registered"}
            self.users.add(body["email"])
            return 201, {"id": "admin-id-1"}
        if path == "/api/v1/auth/login":
            return 200, {"token": TOKEN if body["email"] == "root@example.com" else body["email"]}
        if path == "/api/v1/admin/events":
            return 200, self.page([{"event": e} for e in self.events.values()], query)
        if path == "/api/v1/events":
            event = {"id": f"event-{len(self.events)}", **body}
            self.events[event["id"]] = event
            return 201, {"event": event}
        if match := re.fullmatch(r"/api/v1/admin/events/([^/]+)/(pause|cancel)", path):
            event = self.events[match[1]]
            event["status"] = "paused" if match[2] == "pause" else "cancelled"
            event["reason"] = (body or {}).get("reason")
            return 200, {"status": event["status"]}
        if path == "/api/v1/products":
            if method == "GET":
                return 200, self.page(list(self.products.values()), query)
            product = {"id": f"product-{len(self.products)}", **body}
            self.products[product["sku"]] = product
            return 201, product
        if match := re.fullmatch(r"/api/v1/products/events/([^/]+)/inventory(?:/([^/]+))?", path):
            if method == "GET":
                return 200, self.page([{"product_id": p} for e, p in self.inventory if e == match[1]], query)
            self.inventory[(match[1], match[2])] = body["stock_total"]
            return 200, {"stock_total": body["stock_total"]}
        return self.activity(method, path, query, body, user)

    def activity(self, method, path, query, body, user):
        if match := re.fullmatch(r"/api/v1/events/([^/]+)/seats", path):
            taken = [s for b in self.bookings.values() if b["status"] != "cancelled" for s in b["seat_ids"]]
            seats = [f"{match[1]}-seat-{n}" for n in range(12)]
            return 200, self.page([{"id": s, "status": "reserved" if s in taken else "available"} for s in seats], query)
        if match := re.fullmatch(r"/api/v1/products/events/([^/]+)/menu", path):
            ids = [p for e, p in self.inventory if e == match[1]]
            menu = [{"product": p} for p in self.products.values() if p["id"] in ids]
            return 200, self.page(menu, query)
        if path == "/api/v1/product-orders":
            if method == "GET":
                return 200, self.page([o for o in self.orders if o["user"] == user], query)
            self.orders.append({"user": user, **body})
            return 201, self.orders[-1]
        if path == "/api/v1/bookings":
            if method == "GET":
                return 200, self.page([b for b in self.bookings.values() if b["user"] == user], query)
            booking = {"id": f"booking-{len(self.bookings)}", "user": user, "status": "pending", **body}
            self.bookings[booking["id"]] = booking
            return 202, booking
        if match := re.fullmatch(r"/api/v1/bookings/([^/]+)(?:/(confirm|cancel))?", path):
            booking = self.bookings[match[1]]
            if match[2] == "confirm" and booking["status"] != "held":
                return 409, {"error": "booking cannot be confirmed"}
            if match[2]:
                booking["status"] = self.confirms_as if match[2] == "confirm" else "cancelled"
            elif booking["status"] == "pending":
                booking["status"] = self.saga
            return 200, booking
        return 404, {"error": "not found"}

    def page(self, items, query):
        offset = int(query.get("offset", ["0"])[0])
        data = items[offset : offset + PAGE_SIZE]
        return {"data": data, "pagination": {"has_more": offset + len(data) < len(items)}}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self):
        parts = urllib.parse.urlsplit(self.path)
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length)) if length else None
        fake = self.server.fake
        user = self.headers.get("Authorization", "").removeprefix("Bearer ")
        query = urllib.parse.parse_qs(parts.query)
        status, payload, headers = fake.handle(self.command, parts.path, query, body, user)
        fake.requests.append((self.command, parts.path, status))
        raw = json.dumps(payload).encode()
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name, value)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    do_GET = do_POST = do_PUT = reply


class SeedDemoTest(unittest.TestCase):
    def setUp(self):
        self.fake = Fake()
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        server.fake = self.fake
        threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.env = {
            "SEED_GATEWAY_URL": f"http://127.0.0.1:{server.server_port}",
            "SEED_ADMIN_EMAIL": "root@example.com",
            "SEED_ADMIN_PASSWORD": PASSWORD,
        }
        self.waits = []

    def run_seed(self, **env):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = seed_demo.main({**self.env, **env}, self.waits.append)
        self.output = out.getvalue()
        return code

    def statuses(self):
        return Counter(event["status"] for event in self.fake.events.values())

    def booking_statuses(self):
        return Counter(booking["status"] for booking in self.fake.bookings.values())

    def calls(self, method, pattern):
        return [p for m, p, _ in self.fake.requests if m == method and re.fullmatch(pattern, p)]

    def assert_activity(self):
        self.assertEqual({"confirmed": 8, "held": 2, "cancelled": 2}, self.booking_statuses())
        pairs = {(b["user"], b["event_id"]) for b in self.fake.bookings.values()}
        self.assertEqual(12, len(pairs))
        on_sale = {e["id"] for e in self.fake.events.values() if e["status"] == "on_sale"}
        self.assertEqual(on_sale, {event for _, event in pairs})
        seats = [s for b in self.fake.bookings.values() if b["status"] != "cancelled" for s in b["seat_ids"]]
        self.assertEqual(len(seats), len(set(seats)))
        per_customer = Counter(user for user, _ in pairs)
        self.assertEqual([2, 2, 2, 3, 3], sorted(per_customer.values()))
        ordered = [order["booking_id"] for order in self.fake.orders]
        self.assertEqual(5, len(set(ordered)))
        self.assertEqual(5, len(ordered))
        self.assertEqual({"confirmed"}, {self.fake.bookings[b]["status"] for b in ordered})

    def assert_seeded(self):
        self.assertEqual({"on_sale": 5, "draft": 1, "paused": 1, "cancelled": 1}, self.statuses())
        self.assertEqual(8, len(self.fake.events))
        self.assertEqual(10, len(self.fake.products))
        live = {e["id"] for e in self.fake.events.values() if e["status"] in ("on_sale", "paused")}
        self.assertEqual({event: 5 for event in live}, Counter(event for event, _ in self.fake.inventory))
        self.assertEqual({100}, set(self.fake.inventory.values()))

    def test_first_run_creates_the_data_set_with_its_final_statuses(self):
        self.assertEqual(0, self.run_seed(), self.output)

        self.assert_seeded()
        self.assert_activity()
        self.assertIn("demo.an@example.com", self.output)
        self.assertIn("2 bookings left unconfirmed", self.output)
        cancelled = [e for e in self.fake.events.values() if e["status"] == "cancelled"]
        self.assertTrue(cancelled[0]["reason"])
        categories = Counter(p["category"] for p in self.fake.products.values())
        self.assertEqual({"drink": 3, "food": 3, "snack": 2, "merchandise": 2}, categories)
        for event in self.fake.events.values():
            seats = sum(s["rows"] * s["seats_per_row"] for s in event["layout"]["sections"])
            self.assertTrue(40 <= seats <= 80, event["name"])

    def test_second_run_sends_no_creating_write(self):
        self.run_seed()
        self.fake.requests.clear()

        self.assertEqual(0, self.run_seed(), self.output)

        self.assertEqual([("POST", "/api/v1/auth/register", 400)] * 6, self.fake.writes())

    def test_an_interrupted_run_is_finished_from_each_bookings_status(self):
        for method, pattern in (
            ("GET", r"/api/v1/bookings/booking-1"),
            ("POST", r".*/booking-3/confirm"),
            ("POST", r"/api/v1/product-orders"),
            ("POST", r".*/booking-10/cancel"),
        ):
            self.fake.fail(method, pattern, 500)
            self.assertEqual(1, self.run_seed(), self.output)

        self.assertEqual(0, self.run_seed(), self.output)

        self.assert_activity()

    def test_a_rerun_after_the_holds_expired_creates_nothing(self):
        self.run_seed()
        for booking in self.fake.bookings.values():
            if booking["status"] == "held":
                booking["status"] = "cancelled"
        self.fake.requests.clear()

        self.assertEqual(0, self.run_seed(), self.output)

        self.assertEqual([("POST", "/api/v1/auth/register", 400)] * 6, self.fake.writes())

    def test_a_booking_cancelled_since_the_last_run_gets_no_order_and_no_replacement(self):
        self.fake.fail("POST", r".*/booking-0/confirm", 500)
        self.run_seed()
        self.fake.bookings["booking-0"]["status"] = "cancelled"

        self.assertEqual(0, self.run_seed(), self.output)

        self.assertEqual(12, len(self.fake.bookings))
        self.assertNotIn("booking-0", [order["booking_id"] for order in self.fake.orders])
        self.assertIn("booking booking-0 of demo.an@example.com is cancelled, left as it is", self.output)
        self.assertIn("3 bookings left unconfirmed", self.output)

    def test_a_booking_that_is_never_held_ends_the_run(self):
        for saga, reason in (("pending", "was not held in time"), ("cancelled", "was cancelled by the saga")):
            self.fake.bookings.clear()
            self.fake.saga = saga

            self.assertEqual(1, self.run_seed(), self.output)

            self.assertIn(f"booking booking-0 {reason}, GET /api/v1/bookings/booking-0 answered 200", self.output)
            self.assertFalse(self.calls("POST", r".*/confirm"))

    def test_a_booking_left_pending_and_then_cancelled_by_the_saga_ends_the_run(self):
        self.fake.saga = "pending"
        self.run_seed()
        self.fake.saga = "cancelled"

        self.assertEqual(1, self.run_seed(), self.output)

        self.assertIn("booking booking-0 was cancelled by the saga, GET /api/v1/bookings/booking-0", self.output)

    def test_a_confirm_that_does_not_confirm_ends_the_run(self):
        self.fake.confirms_as = "held"

        self.assertEqual(1, self.run_seed(), self.output)

        self.assertIn("booking booking-0 is held, POST /api/v1/bookings/booking-0/confirm answered 200", self.output)
        self.assertEqual([], self.fake.orders)

    def test_a_refused_confirm_ends_the_run(self):
        self.fake.fail("POST", r".*/confirm", 409, {"error": "booking hold expired"})

        self.assertEqual(1, self.run_seed())

        self.assertIn("POST /api/v1/bookings/booking-0/confirm answered 409", self.output)
        self.assertEqual([], self.fake.orders)

    def test_a_late_booking_reference_is_retried(self):
        self.fake.fail("POST", r"/api/v1/product-orders", 409, {"error": "booking not confirmed"}, times=2)

        self.assertEqual(0, self.run_seed(), self.output)

        self.assertEqual([1, 2], self.waits)
        self.assert_activity()

    def test_any_other_order_refusal_is_not_retried(self):
        self.fake.fail("POST", r"/api/v1/product-orders", 409, {"error": "booking cancelled"})

        self.assertEqual(1, self.run_seed())

        self.assertEqual([], self.waits)
        self.assertIn("POST /api/v1/product-orders answered 409", self.output)

    def test_an_unexpected_body_still_names_the_call(self):
        self.fake.fail("POST", r"/api/v1/auth/login", 200, {"jwt": TOKEN})

        self.assertEqual(1, self.run_seed())

        self.assertIn("POST /api/v1/auth/login answered 200 with an unexpected body", self.output)
        self.assertNotIn(TOKEN, self.output)

    def test_a_run_stopped_half_way_is_completed_by_the_next_one(self):
        for method, pattern in (
            ("POST", r".*/pause"),
            ("POST", r".*/cancel"),
            ("POST", r"/api/v1/products"),
            ("PUT", r".*/inventory/product-6"),
        ):
            self.fake.fail(method, pattern, 500)
            self.assertEqual(1, self.run_seed(), self.output)

        self.assertEqual(0, self.run_seed(), self.output)

        self.assert_seeded()
        self.assert_activity()

    def test_an_event_someone_paused_is_still_cancelled_when_planned_so(self):
        self.fake.events["jazz"] = {"id": "jazz", "name": "Jazz on the Roof", "status": "paused"}

        self.assertEqual(0, self.run_seed(), self.output)

        self.assertEqual("cancelled", self.fake.events["jazz"]["status"])

    def test_an_admin_refused_by_either_service_exits_2_before_any_catalog_write(self):
        for pattern in (r"/api/v1/admin/events", r".*/inventory"):
            self.fake.requests.clear()
            self.fake.fail("GET", pattern, 403)

            self.assertEqual(2, self.run_seed(), self.output)

            self.assertIn("admin-id-1", self.output)
            self.assertIn("EVENT_ADMIN_USER_IDS", self.output)
            self.assertIn("PRODUCT_ADMIN_USER_IDS", self.output)
            self.assertNotIn(TOKEN, self.output)
            self.assertEqual(["/api/v1/auth/register"], [p for _, p, _ in self.fake.writes()])

    def test_a_ready_token_is_used_without_registering(self):
        self.assertEqual(0, self.run_seed(SEED_ADMIN_TOKEN=TOKEN + "\n"), self.output)

        self.assertEqual(5, len(self.calls("POST", r"/api/v1/auth/register")))
        self.assertEqual(5, len(self.calls("POST", r"/api/v1/auth/login")))
        self.assertNotIn("root@example.com", self.fake.users)

    def test_a_gateway_that_is_not_loopback_receives_nothing(self):
        for url in (
            "http://tickets.example.com:8000",
            "http://localhost@tickets.example.com",
            "http://10.0.0.5:8000",
            "http://localhost.example.com",
            "ftp://localhost",
            "localhost:8000",
            "http://localhost:port",
        ):
            with mock.patch.object(seed_demo.urllib.request.OpenerDirector, "open") as send:
                self.assertEqual(1, self.run_seed(SEED_GATEWAY_URL=url), url)
                send.assert_not_called()

    def test_loopback_addresses_are_accepted(self):
        for url in ("http://localhost:8000/", "http://[::1]:8000", "https://127.0.0.1"):
            self.assertEqual(url.rstrip("/"), seed_demo.loopback_base(url))

    def test_rate_limits_are_waited_out_honouring_a_capped_retry_after(self):
        self.fake.fail("POST", r"/api/v1/auth/login", 429, {"message": "API rate limit exceeded"}, {"Retry-After": "7"})
        self.fake.fail("POST", r"/api/v1/events", 429, headers={"Retry-After": "900"})
        self.fake.fail("GET", r"/api/v1/products", 429)

        self.assertEqual(0, self.run_seed(), self.output)

        self.assertEqual([7, 60, 1], self.waits)
        self.assert_seeded()

    def test_a_retry_after_that_is_not_a_number_of_seconds_falls_back_to_the_backoff(self):
        for header in ("nan", "inf", "soon", None):
            self.assertEqual(4, seed_demo.retry_delay(header, 2), header)

    def test_the_login_throttle_is_not_retried(self):
        throttle = {"error": "too many login attempts, try again later"}
        self.fake.fail("POST", r"/api/v1/auth/login", 429, throttle)

        self.assertEqual(1, self.run_seed())

        self.assertEqual([], self.waits)
        self.assertIn("POST /api/v1/auth/login answered 429", self.output)

    def test_a_lasting_failure_names_the_call_and_prints_no_secret(self):
        self.fake.fail("POST", r"/api/v1/events", 429, {"error": f"{TOKEN} {PASSWORD}"}, times=99)

        self.assertEqual(1, self.run_seed())

        self.assertEqual(7, len(self.waits))
        self.assertIn("POST /api/v1/events answered 429", self.output)
        self.assertNotIn(TOKEN, self.output)
        self.assertNotIn(PASSWORD, self.output)

    def test_a_token_that_cannot_be_sent_is_not_printed(self):
        self.assertEqual(1, self.run_seed(SEED_ADMIN_TOKEN="secret-part\r\nsecond-part"))

        self.assertIn("answered nothing", self.output)
        self.assertNotIn("secret-part", self.output)

    def test_a_redirect_is_not_followed_with_the_credentials(self):
        self.fake.fail("GET", r"/api/v1/admin/events", 302, headers={"Location": "/elsewhere"})

        self.assertEqual(1, self.run_seed())

        self.assertNotIn("/elsewhere", [p for _, p, _ in self.fake.requests])

    def test_a_proxy_from_the_environment_is_not_used(self):
        proxy = {"http_proxy": "http://127.0.0.1:1", "no_proxy": "", "NO_PROXY": ""}
        with mock.patch.dict(seed_demo.os.environ, proxy):
            self.assertEqual(0, self.run_seed(), self.output)

    def test_a_register_refused_for_another_reason_stops_before_login(self):
        self.fake.fail("POST", r"/api/v1/auth/register", 400, {"error": "password must be 8 to 128 characters"})

        self.assertEqual(1, self.run_seed())

        self.assertEqual(["/api/v1/auth/register"], [p for _, p, _ in self.fake.requests])


if __name__ == "__main__":
    unittest.main()
