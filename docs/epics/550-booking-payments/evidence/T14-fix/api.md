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
    "email": "e2e-own-cb239498@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "a337c091-4a12-47d7-8b85-df34c55621ba",
    "email": "e2e-own-cb239498@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-own-cb239498@example.com",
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
    "name": "T14 reconcile cb239498",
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
      "id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
      "name": "T14 reconcile cb239498",
      "description": "reconcile evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-23T07:43:25.738500963Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/c15fa99d-46e0-49db-8e72-31b6dc9e9339/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "9afc4d4a-699b-412c-9b4d-c8738142d41a",
        "event_id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "4b2ef876-4b53-4860-8042-af3dace7a98d",
        "event_id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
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
    "event_id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
    "seat_ids": [
      "9afc4d4a-699b-412c-9b4d-c8738142d41a"
    ]
  },
  "response": {
    "id": "f277702e-489e-4350-b73d-6d23ce1e3f18",
    "user_id": "a337c091-4a12-47d7-8b85-df34c55621ba",
    "event_id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
    "seat_ids": [
      "9afc4d4a-699b-412c-9b4d-c8738142d41a"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-23T07:43:25.766923213Z",
    "updated_at": "2026-12-23T07:43:25.766923213Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/f277702e-489e-4350-b73d-6d23ce1e3f18 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "f277702e-489e-4350-b73d-6d23ce1e3f18",
    "user_id": "a337c091-4a12-47d7-8b85-df34c55621ba",
    "event_id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
    "seat_ids": [
      "9afc4d4a-699b-412c-9b4d-c8738142d41a"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T07:44:56.588594Z",
    "hold_seconds_remaining": 88,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T07:43:25.766923Z",
    "updated_at": "2026-12-23T07:43:26.588594Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout: POST /api/v1/bookings/f277702e-489e-4350-b73d-6d23ce1e3f18/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "f277702e-489e-4350-b73d-6d23ce1e3f18",
    "user_id": "a337c091-4a12-47d7-8b85-df34c55621ba",
    "event_id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
    "seat_ids": [
      "9afc4d4a-699b-412c-9b4d-c8738142d41a"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T07:44:56.588594Z",
    "hold_seconds_remaining": 88,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T07:43:25.766923Z",
    "updated_at": "2026-12-23T07:43:27.804772173Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears: GET /api/v1/payments?booking_id=f277702e-489e-4350-b73d-6d23ce1e3f18 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "571795b7-8604-45c4-a589-91c896f3fb39",
        "booking_id": "f277702e-489e-4350-b73d-6d23ce1e3f18",
        "ticketed_event_id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-23T07:44:56.588594Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-23T07:43:28.094173Z",
        "updated_at": "2026-12-23T07:43:28.094173Z"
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
    "booking_id": "f277702e-489e-4350-b73d-6d23ce1e3f18",
    "method": "card"
  },
  "response": {
    "id": "571795b7-8604-45c4-a589-91c896f3fb39",
    "booking_id": "f277702e-489e-4350-b73d-6d23ce1e3f18",
    "ticketed_event_id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-23T07:44:56.588594Z",
    "session_expires_at": "2026-12-23T07:44:56.588594Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/571795b7-8604-45c4-a589-91c896f3fb39",
    "created_at": "2026-12-23T07:43:28.094173Z",
    "updated_at": "2026-12-23T07:43:29.859366924Z"
  }
}
```

</details>

<details>
<summary>owner cancels the booking before the session expires: POST /api/v1/bookings/f277702e-489e-4350-b73d-6d23ce1e3f18/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "f277702e-489e-4350-b73d-6d23ce1e3f18",
    "user_id": "a337c091-4a12-47d7-8b85-df34c55621ba",
    "event_id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
    "seat_ids": [
      "9afc4d4a-699b-412c-9b4d-c8738142d41a"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T07:43:25.766923Z",
    "updated_at": "2026-12-23T07:43:29.870434882Z"
  }
}
```

</details>

<details>
<summary>the attempt is cancelled: GET /api/v1/payments/571795b7-8604-45c4-a589-91c896f3fb39 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "571795b7-8604-45c4-a589-91c896f3fb39",
    "booking_id": "f277702e-489e-4350-b73d-6d23ce1e3f18",
    "ticketed_event_id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "cancelled",
    "attempt": 1,
    "failure_reason": "booking_cancelled",
    "hold_expires_at": "2026-12-23T07:44:56.588594Z",
    "session_expires_at": "2026-12-23T07:44:56.588594Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "created_at": "2026-12-23T07:43:28.094173Z",
    "updated_at": "2026-12-23T07:43:30.101148Z"
  }
}
```

</details>

<details>
<summary>past expiry the provider says paid: succeeded with a refund due: GET /api/v1/payments/571795b7-8604-45c4-a589-91c896f3fb39 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "571795b7-8604-45c4-a589-91c896f3fb39",
    "booking_id": "f277702e-489e-4350-b73d-6d23ce1e3f18",
    "ticketed_event_id": "c15fa99d-46e0-49db-8e72-31b6dc9e9339",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "failure_reason": "booking_cancelled",
    "hold_expires_at": "2026-12-23T07:44:56.588594Z",
    "session_expires_at": "2026-12-23T07:44:56.588594Z",
    "refund_status": "pending",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "created_at": "2026-12-23T07:43:28.094173Z",
    "updated_at": "2026-12-23T07:44:58.626805Z"
  }
}
```

</details>
