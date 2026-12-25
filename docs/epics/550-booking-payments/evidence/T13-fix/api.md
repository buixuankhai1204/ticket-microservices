# T13-fix: stub payment returns to /payments/return with the default return URL

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin publishes an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list seats | `GET /api/v1/events/{{event}}/seats?limit=2` | anonymous | 200 | 200 | ✅ |
| book a seat | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking is held | `GET /api/v1/bookings/{{booking}}` | user | 200 | 200 | ✅ |
| check out | `POST /api/v1/bookings/{{booking}}/checkout` | user | 202 | 202 | ✅ |
| payment is payable | `GET /api/v1/payments?booking_id={{booking}}` | user | 200 | 200 | ✅ |
| start a VNPay payment | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| stub page is served | `GET /api/v1/payment-webhooks/stub/{{payment}}` | anonymous | 200 | 200 | ✅ |

<details>
<summary>register: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-37eb7d88@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "e6c72605-5c53-43b8-a1ea-deb80137442f",
    "email": "e2e-37eb7d88@example.com"
  }
}
```

</details>

<details>
<summary>log in: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-37eb7d88@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>admin publishes an event: POST /api/v1/events → 201</summary>

```json
{
  "request": {
    "name": "T13 37eb7d88",
    "description": "payment evidence",
    "venue": "Test Arena",
    "starts_at": "2031-01-01T19:00:00Z",
    "ends_at": "2031-01-01T22:00:00Z",
    "layout": {
      "sections": [
        {
          "name": "A",
          "rows": 1,
          "seats_per_row": 2,
          "price_minor": 5000
        }
      ]
    }
  },
  "response": {
    "event": {
      "id": "e79aaf5a-0826-4eb5-a998-db75a1156697",
      "name": "T13 37eb7d88",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-23T07:27:50.644621878Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/e79aaf5a-0826-4eb5-a998-db75a1156697/seats?limit=2 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "7604f121-e739-42fe-8bbe-54edfcdaa9f3",
        "event_id": "e79aaf5a-0826-4eb5-a998-db75a1156697",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "ee8172ba-e3ab-48d1-bb34-3ee884bdfd8d",
        "event_id": "e79aaf5a-0826-4eb5-a998-db75a1156697",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      }
    ],
    "pagination": {
      "limit": 2,
      "offset": 0,
      "total": 2,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>book a seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "e79aaf5a-0826-4eb5-a998-db75a1156697",
    "seat_ids": [
      "7604f121-e739-42fe-8bbe-54edfcdaa9f3"
    ]
  },
  "response": {
    "id": "89609029-3a22-4721-9bcd-8de1350cc174",
    "user_id": "e6c72605-5c53-43b8-a1ea-deb80137442f",
    "event_id": "e79aaf5a-0826-4eb5-a998-db75a1156697",
    "seat_ids": [
      "7604f121-e739-42fe-8bbe-54edfcdaa9f3"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-23T07:27:50.683054378Z",
    "updated_at": "2026-12-23T07:27:50.683054378Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/89609029-3a22-4721-9bcd-8de1350cc174 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "89609029-3a22-4721-9bcd-8de1350cc174",
    "user_id": "e6c72605-5c53-43b8-a1ea-deb80137442f",
    "event_id": "e79aaf5a-0826-4eb5-a998-db75a1156697",
    "seat_ids": [
      "7604f121-e739-42fe-8bbe-54edfcdaa9f3"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T07:37:52.097309Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T07:27:50.683054Z",
    "updated_at": "2026-12-23T07:27:52.097309Z"
  }
}
```

</details>

<details>
<summary>check out: POST /api/v1/bookings/89609029-3a22-4721-9bcd-8de1350cc174/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "89609029-3a22-4721-9bcd-8de1350cc174",
    "user_id": "e6c72605-5c53-43b8-a1ea-deb80137442f",
    "event_id": "e79aaf5a-0826-4eb5-a998-db75a1156697",
    "seat_ids": [
      "7604f121-e739-42fe-8bbe-54edfcdaa9f3"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T07:37:52.097309Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T07:27:50.683054Z",
    "updated_at": "2026-12-23T07:27:52.718560962Z"
  }
}
```

</details>

<details>
<summary>payment is payable: GET /api/v1/payments?booking_id=89609029-3a22-4721-9bcd-8de1350cc174 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "520559e3-616c-4de1-a015-97e4c5079eeb",
        "booking_id": "89609029-3a22-4721-9bcd-8de1350cc174",
        "ticketed_event_id": "e79aaf5a-0826-4eb5-a998-db75a1156697",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-23T07:37:52.097309Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-23T07:27:53.59069Z",
        "updated_at": "2026-12-23T07:27:53.59069Z"
      }
    ],
    "pagination": {
      "limit": 20,
      "offset": 0,
      "total": 1,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>start a VNPay payment: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "89609029-3a22-4721-9bcd-8de1350cc174",
    "method": "vnpay"
  },
  "response": {
    "id": "520559e3-616c-4de1-a015-97e4c5079eeb",
    "booking_id": "89609029-3a22-4721-9bcd-8de1350cc174",
    "ticketed_event_id": "e79aaf5a-0826-4eb5-a998-db75a1156697",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-23T07:37:52.097309Z",
    "session_expires_at": "2026-12-23T07:37:52.097309Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/520559e3-616c-4de1-a015-97e4c5079eeb",
    "created_at": "2026-12-23T07:27:53.59069Z",
    "updated_at": "2026-12-23T07:27:54.76480438Z"
  }
}
```

</details>

<details>
<summary>stub page is served: GET /api/v1/payment-webhooks/stub/520559e3-616c-4de1-a015-97e4c5079eeb → 200</summary>

```json
{
  "request": null,
  "response": "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Stub payment</title></head>\n<body><main><h1>Stub payment page</h1><p>Payment 520559e3-616c-4de1-a015-97e4c5079eeb</p>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"520559e3-616c-4de1-a015-97e4c5079eeb\"><input type=\"hidden\" name=\"outcome\" value=\"succeed\"><input type=\"hidden\" name=\"signature\" value=\"<redacted>\"><button type=\"submit\">succeed</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"520559e3-616c-4de1-a015-97e4c5079eeb\"><input type=\"hidden\" name=\"outcome\" value=\"fail\"><input type=\"hidden\" name=\"signature\" value=\"<redacted>\"><button type=\"submit\">fail</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"520559e3-616c-4de1-a015-97e4c5079eeb\"><input type=\"hidden\" name=\"outcome\" value=\"expire\"><input type=\"hidden\" name=\"signature\" value=\"<redacted>\"><button type=\"submit\">expire</button></form>\n</main></body></html>"
}
```

</details>

# T13-fix

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| stub outcome is answered with a 303 | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| following the 303 lands on the web app | `POST /api/v1/payment-webhooks/stub` | anonymous | 200 | 200 | ✅ |

<details>
<summary>stub outcome is answered with a 303: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "520559e3-616c-4de1-a015-97e4c5079eeb",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>following the 303 lands on the web app: POST /api/v1/payment-webhooks/stub → 200</summary>

```json
{
  "request": {
    "payment_id": "520559e3-616c-4de1-a015-97e4c5079eeb",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": "<!doctype html>\n<html lang=\"en\">\n  <head>\n    <meta charset=\"UTF-8\" />\n    <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\n    <meta\n      name=\"description\"\n      content=\"Find events, choose your seats and book tickets.\"\n    />\n    <link rel=\"icon\" href=\"/favicon.svg\" type=\"image/svg+xml\" />\n    <title>Tickets</title>\n    <script type=\"module\" crossorigin src=\"/assets/index-DZpeKDi7.js\"></script>\n    <link rel=\"stylesheet\" crossorigin href=\"/assets/index-Cy9X-chX.css\">\n  </head>\n  <body class=\"bg-slate-50 text-slate-900 antialiased\">\n    <div id=\"root\"></div>\n    <noscript\n      ><p class=\"p-4\">\n        Tickets needs JavaScript. Turn it on and reload the page.\n      </p></noscript\n    >\n  </body>\n</html>\n"
}
```

</details>

## Where the 303 points

`PAYMENT_RETURN_URL` is not set for this environment, so it is the compose default. The same outcome posted once more with `curl -D -` answers:

```
HTTP/1.1 303 See Other
Location: http://localhost:39300/payments/return
```

Only the `Location` header and the 200 are proven above: the body is the web app's shell, which every unknown path also returns.

## Rate limit on the payment routes

80 `GET /api/v1/payments` in a row through Kong (the old limit was 60 a minute), counted by status, then the limit header Kong answers with:

```
  80 200
X-RateLimit-Limit-Minute: 300
RateLimit-Limit: 300
```

## Provider counters and alert rule

Prometheus, query `payment_provider_requests_total > 0` (method, operation, outcome, count):

```
stub webhook paid 3
stub webhook rejected 2
vnpay create_session ok 2
```

Grafana, provisioned alert rules whose uid starts with `payment`:

```
payment-provider-error-rate - Payment provider calls are failing
payment-pending-too-long - A payment has been pending too long
payment-refund-failed - A payment refund has failed
```
