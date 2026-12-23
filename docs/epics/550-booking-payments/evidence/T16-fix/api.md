# T16-fix: the default local stack still serves the stub page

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
    "email": "e2e-98d2399d@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "6791833a-0637-468b-baf5-99ad21c70225",
    "email": "e2e-98d2399d@example.com"
  }
}
```

</details>

<details>
<summary>log in: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-98d2399d@example.com",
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
    "name": "T16 98d2399d",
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
      "id": "56491be2-5dfa-46f5-b8ad-9e2076dd7364",
      "name": "T16 98d2399d",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-23T08:28:12.886949138Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/56491be2-5dfa-46f5-b8ad-9e2076dd7364/seats?limit=2 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "1c72c70e-7552-4228-baa1-24457365c9ae",
        "event_id": "56491be2-5dfa-46f5-b8ad-9e2076dd7364",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "f3854315-1385-470a-b031-e1934af98ffe",
        "event_id": "56491be2-5dfa-46f5-b8ad-9e2076dd7364",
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
    "event_id": "56491be2-5dfa-46f5-b8ad-9e2076dd7364",
    "seat_ids": [
      "1c72c70e-7552-4228-baa1-24457365c9ae"
    ]
  },
  "response": {
    "id": "6f345ebc-ebd7-46c5-b4ad-801cc545a9c4",
    "user_id": "6791833a-0637-468b-baf5-99ad21c70225",
    "event_id": "56491be2-5dfa-46f5-b8ad-9e2076dd7364",
    "seat_ids": [
      "1c72c70e-7552-4228-baa1-24457365c9ae"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-23T08:28:12.919977471Z",
    "updated_at": "2026-12-23T08:28:12.919977471Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/6f345ebc-ebd7-46c5-b4ad-801cc545a9c4 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "6f345ebc-ebd7-46c5-b4ad-801cc545a9c4",
    "user_id": "6791833a-0637-468b-baf5-99ad21c70225",
    "event_id": "56491be2-5dfa-46f5-b8ad-9e2076dd7364",
    "seat_ids": [
      "1c72c70e-7552-4228-baa1-24457365c9ae"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T08:38:13.685003Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-23T08:28:12.919977Z",
    "updated_at": "2026-12-23T08:28:13.685003Z"
  }
}
```

</details>

<details>
<summary>check out: POST /api/v1/bookings/6f345ebc-ebd7-46c5-b4ad-801cc545a9c4/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "6f345ebc-ebd7-46c5-b4ad-801cc545a9c4",
    "user_id": "6791833a-0637-468b-baf5-99ad21c70225",
    "event_id": "56491be2-5dfa-46f5-b8ad-9e2076dd7364",
    "seat_ids": [
      "1c72c70e-7552-4228-baa1-24457365c9ae"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T08:38:13.685003Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-23T08:28:12.919977Z",
    "updated_at": "2026-12-23T08:28:14.956551083Z"
  }
}
```

</details>

<details>
<summary>payment is payable: GET /api/v1/payments?booking_id=6f345ebc-ebd7-46c5-b4ad-801cc545a9c4 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "4a88d50a-fc12-41ab-9462-3f6087ac1e19",
        "booking_id": "6f345ebc-ebd7-46c5-b4ad-801cc545a9c4",
        "ticketed_event_id": "56491be2-5dfa-46f5-b8ad-9e2076dd7364",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-23T08:38:13.685003Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-23T08:28:15.212196Z",
        "updated_at": "2026-12-23T08:28:15.212196Z"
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
    "booking_id": "6f345ebc-ebd7-46c5-b4ad-801cc545a9c4",
    "method": "vnpay"
  },
  "response": {
    "id": "4a88d50a-fc12-41ab-9462-3f6087ac1e19",
    "booking_id": "6f345ebc-ebd7-46c5-b4ad-801cc545a9c4",
    "ticketed_event_id": "56491be2-5dfa-46f5-b8ad-9e2076dd7364",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-23T08:38:13.685003Z",
    "session_expires_at": "2026-12-23T08:38:13.685003Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/4a88d50a-fc12-41ab-9462-3f6087ac1e19",
    "created_at": "2026-12-23T08:28:15.212196Z",
    "updated_at": "2026-12-23T08:28:17.003327792Z"
  }
}
```

</details>

<details>
<summary>stub page is served: GET /api/v1/payment-webhooks/stub/4a88d50a-fc12-41ab-9462-3f6087ac1e19 → 200</summary>

```json
{
  "request": null,
  "response": "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Stub payment</title></head>\n<body><main><h1>Stub payment page</h1><p>Payment 4a88d50a-fc12-41ab-9462-3f6087ac1e19</p>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"4a88d50a-fc12-41ab-9462-3f6087ac1e19\"><input type=\"hidden\" name=\"outcome\" value=\"succeed\"><input type=\"hidden\" name=\"signature\" value=\"<redacted>\"><button type=\"submit\">succeed</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"4a88d50a-fc12-41ab-9462-3f6087ac1e19\"><input type=\"hidden\" name=\"outcome\" value=\"fail\"><input type=\"hidden\" name=\"signature\" value=\"<redacted>\"><button type=\"submit\">fail</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"4a88d50a-fc12-41ab-9462-3f6087ac1e19\"><input type=\"hidden\" name=\"outcome\" value=\"expire\"><input type=\"hidden\" name=\"signature\" value=\"<redacted>\"><button type=\"submit\">expire</button></form>\n</main></body></html>"
}
```

</details>
