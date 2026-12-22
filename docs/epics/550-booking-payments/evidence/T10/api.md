# T10 setup

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register owner | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin publishes an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list seats | `GET /api/v1/events/{{event}}/seats?limit=10` | anonymous | 200 | 200 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-t10-49ce288d@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "email": "e2e-t10-49ce288d@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t10-49ce288d@example.com",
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
    "name": "T10 refunds 49ce288d",
    "description": "payment evidence",
    "venue": "Test Arena",
    "starts_at": "2031-01-01T19:00:00Z",
    "ends_at": "2031-01-01T22:00:00Z",
    "layout": {
      "sections": [
        {
          "name": "A",
          "rows": 1,
          "seats_per_row": 6,
          "price_minor": 5000
        }
      ]
    }
  },
  "response": {
    "event": {
      "id": "504dac5a-0966-44b3-b5c3-569acd025414",
      "name": "T10 refunds 49ce288d",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T13:28:09.436043759Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 6
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/504dac5a-0966-44b3-b5c3-569acd025414/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "974d1483-cd77-4df8-b831-ee856bc3bb3a",
        "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "44c62a07-1e9d-4932-a221-aeb1f1d24a0b",
        "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "20e9e6b7-7f52-4c82-b856-c061005796d4",
        "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "a8b397f1-3dc4-4580-b02a-642235cb3c04",
        "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
        "section": "A",
        "row": "1",
        "number": "4",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "b7129cd9-46c2-4c87-bb47-1d5e4229257c",
        "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
        "section": "A",
        "row": "1",
        "number": "5",
        "status": "available",
        "price_minor": 5000
      }
    ],
    "pagination": {
      "limit": 10,
      "offset": 0,
      "total": 6,
      "has_more": false
    }
  }
}
```

</details>

# T10 refund, provider ok, pay

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| owner books a seat for A | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking A is held | `GET /api/v1/bookings/{{bookingA}}` | user | 200 | 200 | ✅ |
| owner starts checkout for A | `POST /api/v1/bookings/{{bookingA}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for A | `GET /api/v1/payments?booking_id={{bookingA}}` | user | 200 | 200 | ✅ |
| owner pays A by card | `POST /api/v1/payments` | user | 201 | 201 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t10-49ce288d@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>owner books a seat for A: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "974d1483-cd77-4df8-b831-ee856bc3bb3a"
    ]
  },
  "response": {
    "id": "d9b63e96-ed20-44fd-b1e4-fa8f01838dce",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "974d1483-cd77-4df8-b831-ee856bc3bb3a"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T13:28:09.704442301Z",
    "updated_at": "2026-12-22T13:28:09.704442301Z"
  }
}
```

</details>

<details>
<summary>booking A is held: GET /api/v1/bookings/d9b63e96-ed20-44fd-b1e4-fa8f01838dce → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d9b63e96-ed20-44fd-b1e4-fa8f01838dce",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "974d1483-cd77-4df8-b831-ee856bc3bb3a"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:28:10.705565Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:28:09.704442Z",
    "updated_at": "2026-12-22T13:28:10.705565Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for A: POST /api/v1/bookings/d9b63e96-ed20-44fd-b1e4-fa8f01838dce/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "d9b63e96-ed20-44fd-b1e4-fa8f01838dce",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "974d1483-cd77-4df8-b831-ee856bc3bb3a"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:28:10.705565Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:28:09.704442Z",
    "updated_at": "2026-12-22T13:28:11.741328719Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for A: GET /api/v1/payments?booking_id=d9b63e96-ed20-44fd-b1e4-fa8f01838dce → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "0af4eb9d-9423-4e39-b3ba-31a125a39391",
        "booking_id": "d9b63e96-ed20-44fd-b1e4-fa8f01838dce",
        "ticketed_event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T14:28:10.705565Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "created_at": "2026-12-22T13:28:12.220613Z",
        "updated_at": "2026-12-22T13:28:12.220613Z"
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
<summary>owner pays A by card: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "d9b63e96-ed20-44fd-b1e4-fa8f01838dce",
    "method": "card"
  },
  "response": {
    "id": "0af4eb9d-9423-4e39-b3ba-31a125a39391",
    "booking_id": "d9b63e96-ed20-44fd-b1e4-fa8f01838dce",
    "ticketed_event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:28:10.705565Z",
    "session_expires_at": "2026-12-22T14:28:10.705565Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/0af4eb9d-9423-4e39-b3ba-31a125a39391",
    "created_at": "2026-12-22T13:28:12.220613Z",
    "updated_at": "2026-12-22T13:28:13.799238178Z"
  }
}
```

</details>

# T10 refund, provider ok, settle

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| stub webhook settles A as succeeded | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| booking A is confirmed | `GET /api/v1/bookings/d9b63e96-ed20-44fd-b1e4-fa8f01838dce` | user | 200 | 200 | ✅ |
| owner cancels the paid booking A | `POST /api/v1/bookings/d9b63e96-ed20-44fd-b1e4-fa8f01838dce/cancel` | user | 200 | 200 | ✅ |
| payment A is refunded with a provider reference | `GET /api/v1/payments/0af4eb9d-9423-4e39-b3ba-31a125a39391` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t10-49ce288d@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>stub webhook settles A as succeeded: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "0af4eb9d-9423-4e39-b3ba-31a125a39391",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>booking A is confirmed: GET /api/v1/bookings/d9b63e96-ed20-44fd-b1e4-fa8f01838dce → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d9b63e96-ed20-44fd-b1e4-fa8f01838dce",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "974d1483-cd77-4df8-b831-ee856bc3bb3a"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:28:09.704442Z",
    "updated_at": "2026-12-22T13:28:14.217133Z"
  }
}
```

</details>

<details>
<summary>owner cancels the paid booking A: POST /api/v1/bookings/d9b63e96-ed20-44fd-b1e4-fa8f01838dce/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d9b63e96-ed20-44fd-b1e4-fa8f01838dce",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "974d1483-cd77-4df8-b831-ee856bc3bb3a"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:28:09.704442Z",
    "updated_at": "2026-12-22T13:28:15.970469846Z"
  }
}
```

</details>

<details>
<summary>payment A is refunded with a provider reference: GET /api/v1/payments/0af4eb9d-9423-4e39-b3ba-31a125a39391 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "0af4eb9d-9423-4e39-b3ba-31a125a39391",
    "booking_id": "d9b63e96-ed20-44fd-b1e4-fa8f01838dce",
    "ticketed_event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:28:10.705565Z",
    "session_expires_at": "2026-12-22T14:28:10.705565Z",
    "refund_status": "refunded",
    "refund_attempts": 0,
    "refund_ref": "stub-refund-0af4eb9d-9423-4e39-b3ba-31a125a39391",
    "created_at": "2026-12-22T13:28:12.220613Z",
    "updated_at": "2026-12-22T13:28:16.894649Z"
  }
}
```

</details>

# T10 refund, provider transient, pay

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| owner books a seat for B | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking B is held | `GET /api/v1/bookings/{{bookingB}}` | user | 200 | 200 | ✅ |
| owner starts checkout for B | `POST /api/v1/bookings/{{bookingB}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for B | `GET /api/v1/payments?booking_id={{bookingB}}` | user | 200 | 200 | ✅ |
| owner pays B by card | `POST /api/v1/payments` | user | 201 | 201 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t10-49ce288d@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>owner books a seat for B: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "44c62a07-1e9d-4932-a221-aeb1f1d24a0b"
    ]
  },
  "response": {
    "id": "d7b0d258-4dda-4539-9c55-6d8d6cd26fe0",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "44c62a07-1e9d-4932-a221-aeb1f1d24a0b"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T13:38:13.273722928Z",
    "updated_at": "2026-12-22T13:38:13.273722928Z"
  }
}
```

</details>

<details>
<summary>booking B is held: GET /api/v1/bookings/d7b0d258-4dda-4539-9c55-6d8d6cd26fe0 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d7b0d258-4dda-4539-9c55-6d8d6cd26fe0",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "44c62a07-1e9d-4932-a221-aeb1f1d24a0b"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:38:14.093434Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:38:13.273722Z",
    "updated_at": "2026-12-22T13:38:14.093434Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for B: POST /api/v1/bookings/d7b0d258-4dda-4539-9c55-6d8d6cd26fe0/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "d7b0d258-4dda-4539-9c55-6d8d6cd26fe0",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "44c62a07-1e9d-4932-a221-aeb1f1d24a0b"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:38:14.093434Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:38:13.273722Z",
    "updated_at": "2026-12-22T13:38:15.308919929Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for B: GET /api/v1/payments?booking_id=d7b0d258-4dda-4539-9c55-6d8d6cd26fe0 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "84e75e63-f752-4bd9-b992-d2868ac93d13",
        "booking_id": "d7b0d258-4dda-4539-9c55-6d8d6cd26fe0",
        "ticketed_event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T14:38:14.093434Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "created_at": "2026-12-22T13:38:15.680425Z",
        "updated_at": "2026-12-22T13:38:15.680425Z"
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
<summary>owner pays B by card: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "d7b0d258-4dda-4539-9c55-6d8d6cd26fe0",
    "method": "card"
  },
  "response": {
    "id": "84e75e63-f752-4bd9-b992-d2868ac93d13",
    "booking_id": "d7b0d258-4dda-4539-9c55-6d8d6cd26fe0",
    "ticketed_event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:38:14.093434Z",
    "session_expires_at": "2026-12-22T14:38:14.093434Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/84e75e63-f752-4bd9-b992-d2868ac93d13",
    "created_at": "2026-12-22T13:38:15.680425Z",
    "updated_at": "2026-12-22T13:38:17.345586221Z"
  }
}
```

</details>

# T10 refund, provider transient, settle

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| stub webhook settles B as succeeded | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| booking B is confirmed | `GET /api/v1/bookings/d7b0d258-4dda-4539-9c55-6d8d6cd26fe0` | user | 200 | 200 | ✅ |
| owner cancels the paid booking B | `POST /api/v1/bookings/d7b0d258-4dda-4539-9c55-6d8d6cd26fe0/cancel` | user | 200 | 200 | ✅ |
| payment B is back to pending with one attempt counted | `GET /api/v1/payments/84e75e63-f752-4bd9-b992-d2868ac93d13` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t10-49ce288d@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>stub webhook settles B as succeeded: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "84e75e63-f752-4bd9-b992-d2868ac93d13",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>booking B is confirmed: GET /api/v1/bookings/d7b0d258-4dda-4539-9c55-6d8d6cd26fe0 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d7b0d258-4dda-4539-9c55-6d8d6cd26fe0",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "44c62a07-1e9d-4932-a221-aeb1f1d24a0b"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:38:13.273722Z",
    "updated_at": "2026-12-22T13:38:17.742612Z"
  }
}
```

</details>

<details>
<summary>owner cancels the paid booking B: POST /api/v1/bookings/d7b0d258-4dda-4539-9c55-6d8d6cd26fe0/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d7b0d258-4dda-4539-9c55-6d8d6cd26fe0",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "44c62a07-1e9d-4932-a221-aeb1f1d24a0b"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:38:13.273722Z",
    "updated_at": "2026-12-22T13:38:19.510621541Z"
  }
}
```

</details>

<details>
<summary>payment B is back to pending with one attempt counted: GET /api/v1/payments/84e75e63-f752-4bd9-b992-d2868ac93d13 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "84e75e63-f752-4bd9-b992-d2868ac93d13",
    "booking_id": "d7b0d258-4dda-4539-9c55-6d8d6cd26fe0",
    "ticketed_event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:38:14.093434Z",
    "session_expires_at": "2026-12-22T14:38:14.093434Z",
    "refund_status": "pending",
    "refund_attempts": 1,
    "created_at": "2026-12-22T13:38:15.680425Z",
    "updated_at": "2026-12-22T13:38:20.486788Z"
  }
}
```

</details>

# T10 refund, provider permanent, pay

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| owner books a seat for C | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking C is held | `GET /api/v1/bookings/{{bookingC}}` | user | 200 | 200 | ✅ |
| owner starts checkout for C | `POST /api/v1/bookings/{{bookingC}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for C | `GET /api/v1/payments?booking_id={{bookingC}}` | user | 200 | 200 | ✅ |
| owner pays C by card | `POST /api/v1/payments` | user | 201 | 201 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t10-49ce288d@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>owner books a seat for C: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "20e9e6b7-7f52-4c82-b856-c061005796d4"
    ]
  },
  "response": {
    "id": "1d9c986f-d048-46a7-98ef-fb0084851ab7",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "20e9e6b7-7f52-4c82-b856-c061005796d4"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T13:38:40.254183135Z",
    "updated_at": "2026-12-22T13:38:40.254183135Z"
  }
}
```

</details>

<details>
<summary>booking C is held: GET /api/v1/bookings/1d9c986f-d048-46a7-98ef-fb0084851ab7 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "1d9c986f-d048-46a7-98ef-fb0084851ab7",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "20e9e6b7-7f52-4c82-b856-c061005796d4"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:38:41.169924Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:38:40.254183Z",
    "updated_at": "2026-12-22T13:38:41.169924Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for C: POST /api/v1/bookings/1d9c986f-d048-46a7-98ef-fb0084851ab7/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "1d9c986f-d048-46a7-98ef-fb0084851ab7",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "20e9e6b7-7f52-4c82-b856-c061005796d4"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:38:41.169924Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:38:40.254183Z",
    "updated_at": "2026-12-22T13:38:42.284139552Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for C: GET /api/v1/payments?booking_id=1d9c986f-d048-46a7-98ef-fb0084851ab7 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "06bb0ef8-8dee-4920-8fad-b300a8feac3b",
        "booking_id": "1d9c986f-d048-46a7-98ef-fb0084851ab7",
        "ticketed_event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T14:38:41.169924Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "created_at": "2026-12-22T13:38:42.760755Z",
        "updated_at": "2026-12-22T13:38:42.760755Z"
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
<summary>owner pays C by card: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "1d9c986f-d048-46a7-98ef-fb0084851ab7",
    "method": "card"
  },
  "response": {
    "id": "06bb0ef8-8dee-4920-8fad-b300a8feac3b",
    "booking_id": "1d9c986f-d048-46a7-98ef-fb0084851ab7",
    "ticketed_event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:38:41.169924Z",
    "session_expires_at": "2026-12-22T14:38:41.169924Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/06bb0ef8-8dee-4920-8fad-b300a8feac3b",
    "created_at": "2026-12-22T13:38:42.760755Z",
    "updated_at": "2026-12-22T13:38:44.33209597Z"
  }
}
```

</details>

# T10 refund, provider permanent, settle

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| stub webhook settles C as succeeded | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| booking C is confirmed | `GET /api/v1/bookings/1d9c986f-d048-46a7-98ef-fb0084851ab7` | user | 200 | 200 | ✅ |
| owner cancels the paid booking C | `POST /api/v1/bookings/1d9c986f-d048-46a7-98ef-fb0084851ab7/cancel` | user | 200 | 200 | ✅ |
| payment C has a failed refund | `GET /api/v1/payments/06bb0ef8-8dee-4920-8fad-b300a8feac3b` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t10-49ce288d@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>stub webhook settles C as succeeded: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "06bb0ef8-8dee-4920-8fad-b300a8feac3b",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>booking C is confirmed: GET /api/v1/bookings/1d9c986f-d048-46a7-98ef-fb0084851ab7 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "1d9c986f-d048-46a7-98ef-fb0084851ab7",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "20e9e6b7-7f52-4c82-b856-c061005796d4"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:38:40.254183Z",
    "updated_at": "2026-12-22T13:38:44.803901Z"
  }
}
```

</details>

<details>
<summary>owner cancels the paid booking C: POST /api/v1/bookings/1d9c986f-d048-46a7-98ef-fb0084851ab7/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "1d9c986f-d048-46a7-98ef-fb0084851ab7",
    "user_id": "1f7775f3-a556-435f-9bc8-b1464f5b5ab5",
    "event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "seat_ids": [
      "20e9e6b7-7f52-4c82-b856-c061005796d4"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:38:40.254183Z",
    "updated_at": "2026-12-22T13:38:46.520179054Z"
  }
}
```

</details>

<details>
<summary>payment C has a failed refund: GET /api/v1/payments/06bb0ef8-8dee-4920-8fad-b300a8feac3b → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "06bb0ef8-8dee-4920-8fad-b300a8feac3b",
    "booking_id": "1d9c986f-d048-46a7-98ef-fb0084851ab7",
    "ticketed_event_id": "504dac5a-0966-44b3-b5c3-569acd025414",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:38:41.169924Z",
    "session_expires_at": "2026-12-22T14:38:41.169924Z",
    "refund_status": "failed",
    "refund_attempts": 1,
    "created_at": "2026-12-22T13:38:42.760755Z",
    "updated_at": "2026-12-22T13:38:47.957318Z"
  }
}
```

</details>

## How this was run

Environment: `ticket-env.py up 550-booking-payments-t10 --services payment,booking,user,event` with `PAYMENTS_ENABLED=true`, a one-hour hold, `PAYMENT_PROVIDER_MODE=stub`, a run-time `PAYMENT_STUB_SECRET` and `PAYMENT_REFUND_INTERVAL=3s`. The same `up` is run three times, from scratch the first time and on the same databases after that, with `PAYMENT_STUB_REFUND_MODE` empty (the stub provider accepts the refund), `transient` (it answers a 503) and `permanent` (it rejects the refund). Each time a booking is paid through the stub webhook, then cancelled, and the payment is read back.

[`run.sh`](run.sh) runs everything and calls [`gen.py`](gen.py), which writes each scenario from the ids of the earlier steps and signs the stub webhook with the secret `run.sh` generated. The generated scenario files are not committed because they carry the run-time signature, and the signature is redacted in this report.
