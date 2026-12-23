# T14-fix: a cancelled attempt the provider reports paid is stored succeeded with a refund due

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register owner | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin publishes an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list seats | `GET /api/v1/events/{{event}}/seats?limit=10` | anonymous | 200 | 200 | ✅ |
| owner books a seat | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking is held | `GET /api/v1/bookings/{{booking}}` | user | 200 | 200 | ✅ |
| owner starts checkout | `POST /api/v1/bookings/{{booking}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears | `GET /api/v1/payments?booking_id={{booking}}` | user | 200 | 200 | ✅ |
| owner pays by card, no webhook follows | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner cancels the booking before the session expires | `POST /api/v1/bookings/{{booking}}/cancel` | user | 200 | 200 | ✅ |
| the attempt is cancelled | `GET /api/v1/payments/{{payment}}` | user | 200 | 200 | ✅ |
| past expiry the provider says paid: succeeded with a refund due | `GET /api/v1/payments/{{payment}}` | user | 200 | 200 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-own-2c455f05@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "ee3d87c6-abfd-4040-8928-8c6f372660d7",
    "email": "e2e-own-2c455f05@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-own-2c455f05@example.com",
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
    "name": "T14 reconcile 2c455f05",
    "description": "reconcile evidence",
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
      "id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
      "name": "T14 reconcile 2c455f05",
      "description": "reconcile evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-23T08:00:17.496154501Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/2f7675c6-79c2-4cd1-92c0-5d22096329a2/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "91f98b09-8c4a-4b86-8c40-0920ed7515e9",
        "event_id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "8fcc6d2a-90a9-4efc-842e-7a54cd359e16",
        "event_id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      }
    ],
    "pagination": {
      "limit": 10,
      "offset": 0,
      "total": 2,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>owner books a seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
    "seat_ids": [
      "91f98b09-8c4a-4b86-8c40-0920ed7515e9"
    ]
  },
  "response": {
    "id": "d2ac98cf-8c7b-4f06-af39-6a87800aa2d1",
    "user_id": "ee3d87c6-abfd-4040-8928-8c6f372660d7",
    "event_id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
    "seat_ids": [
      "91f98b09-8c4a-4b86-8c40-0920ed7515e9"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-23T08:00:17.523086168Z",
    "updated_at": "2026-12-23T08:00:17.523086168Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/d2ac98cf-8c7b-4f06-af39-6a87800aa2d1 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d2ac98cf-8c7b-4f06-af39-6a87800aa2d1",
    "user_id": "ee3d87c6-abfd-4040-8928-8c6f372660d7",
    "event_id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
    "seat_ids": [
      "91f98b09-8c4a-4b86-8c40-0920ed7515e9"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T08:01:48.622791Z",
    "hold_seconds_remaining": 89,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T08:00:17.523086Z",
    "updated_at": "2026-12-23T08:00:18.622791Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout: POST /api/v1/bookings/d2ac98cf-8c7b-4f06-af39-6a87800aa2d1/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "d2ac98cf-8c7b-4f06-af39-6a87800aa2d1",
    "user_id": "ee3d87c6-abfd-4040-8928-8c6f372660d7",
    "event_id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
    "seat_ids": [
      "91f98b09-8c4a-4b86-8c40-0920ed7515e9"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T08:01:48.622791Z",
    "hold_seconds_remaining": 89,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T08:00:17.523086Z",
    "updated_at": "2026-12-23T08:00:19.563512169Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears: GET /api/v1/payments?booking_id=d2ac98cf-8c7b-4f06-af39-6a87800aa2d1 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "ff3a2b31-b8ad-459c-913a-67190d07ab74",
        "booking_id": "d2ac98cf-8c7b-4f06-af39-6a87800aa2d1",
        "ticketed_event_id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-23T08:01:48.622791Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-23T08:00:20.129544Z",
        "updated_at": "2026-12-23T08:00:20.129544Z"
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
<summary>owner pays by card, no webhook follows: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "d2ac98cf-8c7b-4f06-af39-6a87800aa2d1",
    "method": "card"
  },
  "response": {
    "id": "ff3a2b31-b8ad-459c-913a-67190d07ab74",
    "booking_id": "d2ac98cf-8c7b-4f06-af39-6a87800aa2d1",
    "ticketed_event_id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-23T08:01:48.622791Z",
    "session_expires_at": "2026-12-23T08:01:48.622791Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/ff3a2b31-b8ad-459c-913a-67190d07ab74",
    "created_at": "2026-12-23T08:00:20.129544Z",
    "updated_at": "2026-12-23T08:00:21.610170795Z"
  }
}
```

</details>

<details>
<summary>owner cancels the booking before the session expires: POST /api/v1/bookings/d2ac98cf-8c7b-4f06-af39-6a87800aa2d1/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d2ac98cf-8c7b-4f06-af39-6a87800aa2d1",
    "user_id": "ee3d87c6-abfd-4040-8928-8c6f372660d7",
    "event_id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
    "seat_ids": [
      "91f98b09-8c4a-4b86-8c40-0920ed7515e9"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T08:00:17.523086Z",
    "updated_at": "2026-12-23T08:00:21.618646253Z"
  }
}
```

</details>

<details>
<summary>the attempt is cancelled: GET /api/v1/payments/ff3a2b31-b8ad-459c-913a-67190d07ab74 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "ff3a2b31-b8ad-459c-913a-67190d07ab74",
    "booking_id": "d2ac98cf-8c7b-4f06-af39-6a87800aa2d1",
    "ticketed_event_id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "cancelled",
    "attempt": 1,
    "failure_reason": "booking_cancelled",
    "hold_expires_at": "2026-12-23T08:01:48.622791Z",
    "session_expires_at": "2026-12-23T08:01:48.622791Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "created_at": "2026-12-23T08:00:20.129544Z",
    "updated_at": "2026-12-23T08:00:22.137022Z"
  }
}
```

</details>

<details>
<summary>past expiry the provider says paid: succeeded with a refund due: GET /api/v1/payments/ff3a2b31-b8ad-459c-913a-67190d07ab74 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "ff3a2b31-b8ad-459c-913a-67190d07ab74",
    "booking_id": "d2ac98cf-8c7b-4f06-af39-6a87800aa2d1",
    "ticketed_event_id": "2f7675c6-79c2-4cd1-92c0-5d22096329a2",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "failure_reason": "booking_cancelled",
    "hold_expires_at": "2026-12-23T08:01:48.622791Z",
    "session_expires_at": "2026-12-23T08:01:48.622791Z",
    "refund_status": "pending",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "created_at": "2026-12-23T08:00:20.129544Z",
    "updated_at": "2026-12-23T08:01:49.137116Z"
  }
}
```

</details>

## How this was run

[`run.sh`](run.sh) `<env id>` starts a fresh environment and runs [`scenario.json`](scenario.json). The scenario needs these settings and does not pass on a default environment, where a hold lasts 600s and the last step waits 150s:

```
ticket-env.py up <env id> --services payment,booking,event,user --fresh
  --set PAYMENTS_ENABLED=true
  --set BOOKING_HOLD_TIMEOUT=90
  --set PAYMENT_PROVIDER_MODE=stub
  --set PAYMENT_STUB_QUERY_MODE=paid
  --set PAYMENT_RECONCILE_INTERVAL=5s
  --set PAYMENT_REFUND_INTERVAL=1h
```

The 90s hold makes the session expire during the run, the stub provider answers every status query with paid, and the one hour refund interval keeps the refund `pending` while it is read.
