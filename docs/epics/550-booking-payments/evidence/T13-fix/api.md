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
    "email": "e2e-76f7fb41@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "926346b8-20d3-46b7-91ec-372bd967e7fd",
    "email": "e2e-76f7fb41@example.com"
  }
}
```

</details>

<details>
<summary>log in: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-76f7fb41@example.com",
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
    "name": "T13 76f7fb41",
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
      "id": "7977dbac-e7de-48ab-a489-bad10077d2e4",
      "name": "T13 76f7fb41",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-23T07:21:21.091480378Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/7977dbac-e7de-48ab-a489-bad10077d2e4/seats?limit=2 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "c679946c-b238-4d37-bd88-b45e3b84cd10",
        "event_id": "7977dbac-e7de-48ab-a489-bad10077d2e4",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "059e3b52-96a0-4b98-954a-d24d92146ac4",
        "event_id": "7977dbac-e7de-48ab-a489-bad10077d2e4",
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
    "event_id": "7977dbac-e7de-48ab-a489-bad10077d2e4",
    "seat_ids": [
      "c679946c-b238-4d37-bd88-b45e3b84cd10"
    ]
  },
  "response": {
    "id": "ddade43a-837f-46e5-857c-2e5187eb0434",
    "user_id": "926346b8-20d3-46b7-91ec-372bd967e7fd",
    "event_id": "7977dbac-e7de-48ab-a489-bad10077d2e4",
    "seat_ids": [
      "c679946c-b238-4d37-bd88-b45e3b84cd10"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-23T07:21:21.107387003Z",
    "updated_at": "2026-12-23T07:21:21.107387003Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/ddade43a-837f-46e5-857c-2e5187eb0434 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "ddade43a-837f-46e5-857c-2e5187eb0434",
    "user_id": "926346b8-20d3-46b7-91ec-372bd967e7fd",
    "event_id": "7977dbac-e7de-48ab-a489-bad10077d2e4",
    "seat_ids": [
      "c679946c-b238-4d37-bd88-b45e3b84cd10"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T07:31:22.060191Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T07:21:21.107387Z",
    "updated_at": "2026-12-23T07:21:22.060191Z"
  }
}
```

</details>

<details>
<summary>check out: POST /api/v1/bookings/ddade43a-837f-46e5-857c-2e5187eb0434/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "ddade43a-837f-46e5-857c-2e5187eb0434",
    "user_id": "926346b8-20d3-46b7-91ec-372bd967e7fd",
    "event_id": "7977dbac-e7de-48ab-a489-bad10077d2e4",
    "seat_ids": [
      "c679946c-b238-4d37-bd88-b45e3b84cd10"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T07:31:22.060191Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T07:21:21.107387Z",
    "updated_at": "2026-12-23T07:21:23.139398879Z"
  }
}
```

</details>

<details>
<summary>payment is payable: GET /api/v1/payments?booking_id=ddade43a-837f-46e5-857c-2e5187eb0434 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "19ee7739-39b5-4b94-b306-8fbe5f36867e",
        "booking_id": "ddade43a-837f-46e5-857c-2e5187eb0434",
        "ticketed_event_id": "7977dbac-e7de-48ab-a489-bad10077d2e4",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-23T07:31:22.060191Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-23T07:21:23.602904Z",
        "updated_at": "2026-12-23T07:21:23.602904Z"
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
    "booking_id": "ddade43a-837f-46e5-857c-2e5187eb0434",
    "method": "vnpay"
  },
  "response": {
    "id": "19ee7739-39b5-4b94-b306-8fbe5f36867e",
    "booking_id": "ddade43a-837f-46e5-857c-2e5187eb0434",
    "ticketed_event_id": "7977dbac-e7de-48ab-a489-bad10077d2e4",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-23T07:31:22.060191Z",
    "session_expires_at": "2026-12-23T07:31:22.060191Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/19ee7739-39b5-4b94-b306-8fbe5f36867e",
    "created_at": "2026-12-23T07:21:23.602904Z",
    "updated_at": "2026-12-23T07:21:25.178447755Z"
  }
}
```

</details>

<details>
<summary>stub page is served: GET /api/v1/payment-webhooks/stub/19ee7739-39b5-4b94-b306-8fbe5f36867e → 200</summary>

```json
{
  "request": null,
  "response": "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Stub payment</title></head>\n<body><main><h1>Stub payment page</h1><p>Payment 19ee7739-39b5-4b94-b306-8fbe5f36867e</p>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"19ee7739-39b5-4b94-b306-8fbe5f36867e\"><input type=\"hidden\" name=\"outcome\" value=\"succeed\"><input type=\"hidden\" name=\"signature\" value=\"<redacted>\"><button type=\"submit\">succeed</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"19ee7739-39b5-4b94-b306-8fbe5f36867e\"><input type=\"hidden\" name=\"outcome\" value=\"fail\"><input type=\"hidden\" name=\"signature\" value=\"<redacted>\"><button type=\"submit\">fail</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"19ee7739-39b5-4b94-b306-8fbe5f36867e\"><input type=\"hidden\" name=\"outcome\" value=\"expire\"><input type=\"hidden\" name=\"signature\" value=\"<redacted>\"><button type=\"submit\">expire</button></form>\n</main></body></html>"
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
    "payment_id": "19ee7739-39b5-4b94-b306-8fbe5f36867e",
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
    "payment_id": "19ee7739-39b5-4b94-b306-8fbe5f36867e",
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
