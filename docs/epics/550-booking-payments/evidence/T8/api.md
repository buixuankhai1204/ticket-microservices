# T8: create and read payments

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register owner | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| register another user | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in another user | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin publishes an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list seats | `GET /api/v1/events/{{event}}/seats?limit=10` | anonymous | 200 | 200 | ✅ |
| owner books a seat for A | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking A is held | `GET /api/v1/bookings/{{bookingA}}` | user | 200 | 200 | ✅ |
| owner starts checkout for A | `POST /api/v1/bookings/{{bookingA}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for A | `GET /api/v1/payments?booking_id={{bookingA}}` | user | 200 | 200 | ✅ |
| another user's booking is not found | `POST /api/v1/payments` | user | 404 | 404 | ✅ |
| unknown method is refused | `POST /api/v1/payments` | user | 400 | 400 | ✅ |
| owner pays by vnpay | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner reads the payment | `GET /api/v1/payments/{{payment}}` | user | 200 | 200 | ✅ |
| another user cannot read the payment | `GET /api/v1/payments/{{payment}}` | user | 404 | 404 | ✅ |
| owner lists the booking's payments | `GET /api/v1/payments?booking_id={{bookingA}}` | user | 200 | 200 | ✅ |
| owner retries by card and supersedes the first attempt | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| the superseded attempt is cancelled | `GET /api/v1/payments/{{payment}}` | user | 200 | 200 | ✅ |
| owner books a seat for B | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking B is held | `GET /api/v1/bookings/{{bookingB}}` | user | 200 | 200 | ✅ |
| owner starts checkout for B | `POST /api/v1/bookings/{{bookingB}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for B | `GET /api/v1/payments?booking_id={{bookingB}}` | user | 200 | 200 | ✅ |
| owner cancels booking B | `POST /api/v1/bookings/{{bookingB}}/cancel` | user | 200 | 200 | ✅ |
| the payable attempt of B is cancelled | `GET /api/v1/payments?booking_id={{bookingB}}` | user | 200 | 200 | ✅ |
| a cancelled booking is refused | `POST /api/v1/payments` | user | 409 | 409 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-own-47db43d8@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "dbfd41cb-f301-4af6-be77-c185442c67b3",
    "email": "e2e-own-47db43d8@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-own-47db43d8@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>register another user: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-oth-47db43d8@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "27546c1a-accb-422f-bf9c-8eb35ee687c2",
    "email": "e2e-oth-47db43d8@example.com"
  }
}
```

</details>

<details>
<summary>log in another user: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-oth-47db43d8@example.com",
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
    "name": "T8 payments 47db43d8",
    "description": "payment evidence",
    "venue": "Test Arena",
    "starts_at": "2031-01-01T19:00:00Z",
    "ends_at": "2031-01-01T22:00:00Z",
    "layout": {
      "sections": [
        {
          "name": "A",
          "rows": 1,
          "seats_per_row": 4,
          "price_minor": 5000
        }
      ]
    }
  },
  "response": {
    "event": {
      "id": "fb8c7482-4488-4b00-a371-62be9c95510f",
      "name": "T8 payments 47db43d8",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T10:36:04.429506593Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/fb8c7482-4488-4b00-a371-62be9c95510f/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "8dd2d6d5-abe7-4da1-a975-7bec1c0e520d",
        "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "5e0dbbc9-da31-4c23-a953-60c7c1a5ee13",
        "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "fb8e9728-1599-4702-830a-41cf30ca025f",
        "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "dee1029e-f074-4963-90b1-9ed0a38888c6",
        "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
        "section": "A",
        "row": "1",
        "number": "4",
        "status": "available",
        "price_minor": 5000
      }
    ],
    "pagination": {
      "limit": 10,
      "offset": 0,
      "total": 4,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>owner books a seat for A: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "seat_ids": [
      "8dd2d6d5-abe7-4da1-a975-7bec1c0e520d"
    ]
  },
  "response": {
    "id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
    "user_id": "dbfd41cb-f301-4af6-be77-c185442c67b3",
    "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "seat_ids": [
      "8dd2d6d5-abe7-4da1-a975-7bec1c0e520d"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:36:04.439648968Z",
    "updated_at": "2026-12-22T10:36:04.439648968Z"
  }
}
```

</details>

<details>
<summary>booking A is held: GET /api/v1/bookings/7e54f89f-a6d9-4b46-bb89-c2291fc78122 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
    "user_id": "dbfd41cb-f301-4af6-be77-c185442c67b3",
    "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "seat_ids": [
      "8dd2d6d5-abe7-4da1-a975-7bec1c0e520d"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:46:05.499733Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:36:04.439648Z",
    "updated_at": "2026-12-22T10:36:05.499733Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for A: POST /api/v1/bookings/7e54f89f-a6d9-4b46-bb89-c2291fc78122/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
    "user_id": "dbfd41cb-f301-4af6-be77-c185442c67b3",
    "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "seat_ids": [
      "8dd2d6d5-abe7-4da1-a975-7bec1c0e520d"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:46:05.499733Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:36:04.439648Z",
    "updated_at": "2026-12-22T10:36:06.459512302Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for A: GET /api/v1/payments?booking_id=7e54f89f-a6d9-4b46-bb89-c2291fc78122 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "e9c517e6-e0bf-4c62-8f2b-334f1d6b0312",
        "booking_id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
        "ticketed_event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T10:46:05.499733Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:36:07.013328Z",
        "updated_at": "2026-12-22T10:36:07.013328Z"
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
<summary>another user's booking is not found: POST /api/v1/payments → 404</summary>

```json
{
  "request": {
    "booking_id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
    "method": "vnpay"
  },
  "response": {
    "error": "not found"
  }
}
```

</details>

<details>
<summary>unknown method is refused: POST /api/v1/payments → 400</summary>

```json
{
  "request": {
    "booking_id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
    "method": "paypal"
  },
  "response": {
    "error": "method must be vnpay or card"
  }
}
```

</details>

<details>
<summary>owner pays by vnpay: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
    "method": "vnpay"
  },
  "response": {
    "id": "e9c517e6-e0bf-4c62-8f2b-334f1d6b0312",
    "booking_id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
    "ticketed_event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T10:46:05.499733Z",
    "session_expires_at": "2026-12-22T10:46:05.499733Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/e9c517e6-e0bf-4c62-8f2b-334f1d6b0312",
    "created_at": "2026-12-22T10:36:07.013328Z",
    "updated_at": "2026-12-22T10:36:08.475198845Z"
  }
}
```

</details>

<details>
<summary>owner reads the payment: GET /api/v1/payments/e9c517e6-e0bf-4c62-8f2b-334f1d6b0312 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "e9c517e6-e0bf-4c62-8f2b-334f1d6b0312",
    "booking_id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
    "ticketed_event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T10:46:05.499733Z",
    "session_expires_at": "2026-12-22T10:46:05.499733Z",
    "refund_status": "none",
    "created_at": "2026-12-22T10:36:07.013328Z",
    "updated_at": "2026-12-22T10:36:08.476383Z"
  }
}
```

</details>

<details>
<summary>another user cannot read the payment: GET /api/v1/payments/e9c517e6-e0bf-4c62-8f2b-334f1d6b0312 → 404</summary>

```json
{
  "request": null,
  "response": {
    "error": "not found"
  }
}
```

</details>

<details>
<summary>owner lists the booking's payments: GET /api/v1/payments?booking_id=7e54f89f-a6d9-4b46-bb89-c2291fc78122 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "e9c517e6-e0bf-4c62-8f2b-334f1d6b0312",
        "booking_id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
        "ticketed_event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
        "amount_minor": 5000,
        "currency": "VND",
        "method": "vnpay",
        "status": "pending",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T10:46:05.499733Z",
        "session_expires_at": "2026-12-22T10:46:05.499733Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:36:07.013328Z",
        "updated_at": "2026-12-22T10:36:08.476383Z"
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
<summary>owner retries by card and supersedes the first attempt: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
    "method": "card"
  },
  "response": {
    "id": "779c8621-fbcd-4193-9887-4fe172ada1dc",
    "booking_id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
    "ticketed_event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 2,
    "hold_expires_at": "2026-12-22T10:46:05.499733Z",
    "session_expires_at": "2026-12-22T10:46:05.499733Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/779c8621-fbcd-4193-9887-4fe172ada1dc",
    "created_at": "2026-12-22T10:36:08.484318762Z",
    "updated_at": "2026-12-22T10:36:08.484318762Z"
  }
}
```

</details>

<details>
<summary>the superseded attempt is cancelled: GET /api/v1/payments/e9c517e6-e0bf-4c62-8f2b-334f1d6b0312 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "e9c517e6-e0bf-4c62-8f2b-334f1d6b0312",
    "booking_id": "7e54f89f-a6d9-4b46-bb89-c2291fc78122",
    "ticketed_event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "cancelled",
    "attempt": 1,
    "failure_reason": "superseded",
    "hold_expires_at": "2026-12-22T10:46:05.499733Z",
    "session_expires_at": "2026-12-22T10:46:05.499733Z",
    "refund_status": "none",
    "created_at": "2026-12-22T10:36:07.013328Z",
    "updated_at": "2026-12-22T10:36:08.484318Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for B: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "seat_ids": [
      "5e0dbbc9-da31-4c23-a953-60c7c1a5ee13"
    ]
  },
  "response": {
    "id": "88fe909b-40fb-4873-b4ed-7049aaddbac3",
    "user_id": "dbfd41cb-f301-4af6-be77-c185442c67b3",
    "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "seat_ids": [
      "5e0dbbc9-da31-4c23-a953-60c7c1a5ee13"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:36:08.489414803Z",
    "updated_at": "2026-12-22T10:36:08.489414803Z"
  }
}
```

</details>

<details>
<summary>booking B is held: GET /api/v1/bookings/88fe909b-40fb-4873-b4ed-7049aaddbac3 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "88fe909b-40fb-4873-b4ed-7049aaddbac3",
    "user_id": "dbfd41cb-f301-4af6-be77-c185442c67b3",
    "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "seat_ids": [
      "5e0dbbc9-da31-4c23-a953-60c7c1a5ee13"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:46:09.509347Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:36:08.489414Z",
    "updated_at": "2026-12-22T10:36:09.509347Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for B: POST /api/v1/bookings/88fe909b-40fb-4873-b4ed-7049aaddbac3/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "88fe909b-40fb-4873-b4ed-7049aaddbac3",
    "user_id": "dbfd41cb-f301-4af6-be77-c185442c67b3",
    "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "seat_ids": [
      "5e0dbbc9-da31-4c23-a953-60c7c1a5ee13"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:46:09.509347Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:36:08.489414Z",
    "updated_at": "2026-12-22T10:36:10.506636221Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for B: GET /api/v1/payments?booking_id=88fe909b-40fb-4873-b4ed-7049aaddbac3 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "fd7914bc-4233-4f9a-8114-f30e4e0ea2ff",
        "booking_id": "88fe909b-40fb-4873-b4ed-7049aaddbac3",
        "ticketed_event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T10:46:09.509347Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:36:11.023005Z",
        "updated_at": "2026-12-22T10:36:11.023005Z"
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
<summary>owner cancels booking B: POST /api/v1/bookings/88fe909b-40fb-4873-b4ed-7049aaddbac3/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "88fe909b-40fb-4873-b4ed-7049aaddbac3",
    "user_id": "dbfd41cb-f301-4af6-be77-c185442c67b3",
    "event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
    "seat_ids": [
      "5e0dbbc9-da31-4c23-a953-60c7c1a5ee13"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:36:08.489414Z",
    "updated_at": "2026-12-22T10:36:12.522007972Z"
  }
}
```

</details>

<details>
<summary>the payable attempt of B is cancelled: GET /api/v1/payments?booking_id=88fe909b-40fb-4873-b4ed-7049aaddbac3 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "fd7914bc-4233-4f9a-8114-f30e4e0ea2ff",
        "booking_id": "88fe909b-40fb-4873-b4ed-7049aaddbac3",
        "ticketed_event_id": "fb8c7482-4488-4b00-a371-62be9c95510f",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "cancelled",
        "attempt": 1,
        "failure_reason": "booking_cancelled",
        "hold_expires_at": "2026-12-22T10:46:09.509347Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:36:11.023005Z",
        "updated_at": "2026-12-22T10:36:13.027985Z"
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
<summary>a cancelled booking is refused: POST /api/v1/payments → 409</summary>

```json
{
  "request": {
    "booking_id": "88fe909b-40fb-4873-b4ed-7049aaddbac3",
    "method": "vnpay"
  },
  "response": {
    "error": "the booking was cancelled"
  }
}
```

</details>

# T8: a paid booking is refused

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register owner | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin publishes an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list seats | `GET /api/v1/events/{{event}}/seats?limit=10` | anonymous | 200 | 200 | ✅ |
| owner books a seat for P | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking P is held | `GET /api/v1/bookings/{{bookingP}}` | user | 200 | 200 | ✅ |
| owner starts checkout for P | `POST /api/v1/bookings/{{bookingP}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for P | `GET /api/v1/payments?booking_id={{bookingP}}` | user | 200 | 200 | ✅ |
| owner starts a payment | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| a paid booking is refused | `POST /api/v1/payments` | user | 409 | 409 | ✅ |

The attempt in this scenario was set to `succeeded` directly in the payment database by [`mark-paid.sh`](mark-paid.sh), because the webhook that settles a payment (T9) is not built. The script runs `UPDATE payments SET status = 'succeeded' WHERE status = 'pending' AND created_at > now() - interval '2 minutes'` once a second through `docker exec ... psql` while the scenario runs, and the scenario's last step posts until the booking answers 409.

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-pown-1e73a8fd@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "5f6a151d-9db0-4ef1-86d1-ecc84fb82017",
    "email": "e2e-pown-1e73a8fd@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-pown-1e73a8fd@example.com",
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
    "name": "T8 paid 1e73a8fd",
    "description": "payment evidence",
    "venue": "Test Arena",
    "starts_at": "2031-01-01T19:00:00Z",
    "ends_at": "2031-01-01T22:00:00Z",
    "layout": {
      "sections": [
        {
          "name": "A",
          "rows": 1,
          "seats_per_row": 4,
          "price_minor": 5000
        }
      ]
    }
  },
  "response": {
    "event": {
      "id": "618c925d-c81f-4459-8634-e47b5b460545",
      "name": "T8 paid 1e73a8fd",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T10:36:21.086081295Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/618c925d-c81f-4459-8634-e47b5b460545/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "c9b1591a-4827-47bf-8400-5973bedc8519",
        "event_id": "618c925d-c81f-4459-8634-e47b5b460545",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "3b8a94c8-7579-4d35-9f5d-1380866cc18f",
        "event_id": "618c925d-c81f-4459-8634-e47b5b460545",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "d78b4708-2e67-4dbe-8130-9a49896c5aca",
        "event_id": "618c925d-c81f-4459-8634-e47b5b460545",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "b4e886ec-903a-4145-a481-df57d7751076",
        "event_id": "618c925d-c81f-4459-8634-e47b5b460545",
        "section": "A",
        "row": "1",
        "number": "4",
        "status": "available",
        "price_minor": 5000
      }
    ],
    "pagination": {
      "limit": 10,
      "offset": 0,
      "total": 4,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>owner books a seat for P: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "618c925d-c81f-4459-8634-e47b5b460545",
    "seat_ids": [
      "c9b1591a-4827-47bf-8400-5973bedc8519"
    ]
  },
  "response": {
    "id": "b481f43c-a521-4e86-bb54-0cf3c36b6e9c",
    "user_id": "5f6a151d-9db0-4ef1-86d1-ecc84fb82017",
    "event_id": "618c925d-c81f-4459-8634-e47b5b460545",
    "seat_ids": [
      "c9b1591a-4827-47bf-8400-5973bedc8519"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:36:21.099669837Z",
    "updated_at": "2026-12-22T10:36:21.099669837Z"
  }
}
```

</details>

<details>
<summary>booking P is held: GET /api/v1/bookings/b481f43c-a521-4e86-bb54-0cf3c36b6e9c → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "b481f43c-a521-4e86-bb54-0cf3c36b6e9c",
    "user_id": "5f6a151d-9db0-4ef1-86d1-ecc84fb82017",
    "event_id": "618c925d-c81f-4459-8634-e47b5b460545",
    "seat_ids": [
      "c9b1591a-4827-47bf-8400-5973bedc8519"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:46:22.047953Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:36:21.099669Z",
    "updated_at": "2026-12-22T10:36:22.047953Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for P: POST /api/v1/bookings/b481f43c-a521-4e86-bb54-0cf3c36b6e9c/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "b481f43c-a521-4e86-bb54-0cf3c36b6e9c",
    "user_id": "5f6a151d-9db0-4ef1-86d1-ecc84fb82017",
    "event_id": "618c925d-c81f-4459-8634-e47b5b460545",
    "seat_ids": [
      "c9b1591a-4827-47bf-8400-5973bedc8519"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:46:22.047953Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:36:21.099669Z",
    "updated_at": "2026-12-22T10:36:23.114219004Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for P: GET /api/v1/payments?booking_id=b481f43c-a521-4e86-bb54-0cf3c36b6e9c → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "f2fb670c-5f82-46a2-8829-af13e1b3332b",
        "booking_id": "b481f43c-a521-4e86-bb54-0cf3c36b6e9c",
        "ticketed_event_id": "618c925d-c81f-4459-8634-e47b5b460545",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T10:46:22.047953Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:36:23.554073Z",
        "updated_at": "2026-12-22T10:36:23.554073Z"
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
<summary>owner starts a payment: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "b481f43c-a521-4e86-bb54-0cf3c36b6e9c",
    "method": "vnpay"
  },
  "response": {
    "id": "f2fb670c-5f82-46a2-8829-af13e1b3332b",
    "booking_id": "b481f43c-a521-4e86-bb54-0cf3c36b6e9c",
    "ticketed_event_id": "618c925d-c81f-4459-8634-e47b5b460545",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T10:46:22.047953Z",
    "session_expires_at": "2026-12-22T10:46:22.047953Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/f2fb670c-5f82-46a2-8829-af13e1b3332b",
    "created_at": "2026-12-22T10:36:23.554073Z",
    "updated_at": "2026-12-22T10:36:25.138286172Z"
  }
}
```

</details>

<details>
<summary>a paid booking is refused: POST /api/v1/payments → 409</summary>

```json
{
  "request": {
    "booking_id": "b481f43c-a521-4e86-bb54-0cf3c36b6e9c",
    "method": "vnpay"
  },
  "response": {
    "error": "the booking is already paid"
  }
}
```

</details>

# T8: the provider is down

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register owner | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin publishes an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list seats | `GET /api/v1/events/{{event}}/seats?limit=10` | anonymous | 200 | 200 | ✅ |
| owner books a seat for D | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking D is held | `GET /api/v1/bookings/{{bookingD}}` | user | 200 | 200 | ✅ |
| owner starts checkout for D | `POST /api/v1/bookings/{{bookingD}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for D | `GET /api/v1/payments?booking_id={{bookingD}}` | user | 200 | 200 | ✅ |
| provider failure answers 502 | `POST /api/v1/payments` | user | 502 | 502 | ✅ |
| the attempt is failed | `GET /api/v1/payments?booking_id={{bookingD}}` | user | 200 | 200 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-dwn-96efbe88@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "731610f0-f502-4f29-b702-f97e00806d03",
    "email": "e2e-dwn-96efbe88@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-dwn-96efbe88@example.com",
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
    "name": "T8 down 96efbe88",
    "description": "payment evidence",
    "venue": "Test Arena",
    "starts_at": "2031-01-01T19:00:00Z",
    "ends_at": "2031-01-01T22:00:00Z",
    "layout": {
      "sections": [
        {
          "name": "A",
          "rows": 1,
          "seats_per_row": 4,
          "price_minor": 5000
        }
      ]
    }
  },
  "response": {
    "event": {
      "id": "a2d20a2e-9293-47ba-93ec-d2772986e9c9",
      "name": "T8 down 96efbe88",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T10:37:43.766433083Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/a2d20a2e-9293-47ba-93ec-d2772986e9c9/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "b7fd85e3-c7e5-43a9-907d-211811fe1064",
        "event_id": "a2d20a2e-9293-47ba-93ec-d2772986e9c9",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "bb969318-4cc5-4e7c-b151-642262ad28fa",
        "event_id": "a2d20a2e-9293-47ba-93ec-d2772986e9c9",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "553a0293-b95b-444e-a340-774ab3cdde51",
        "event_id": "a2d20a2e-9293-47ba-93ec-d2772986e9c9",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "a5f35262-0f48-4b43-8dc4-14b9dc5f0ffd",
        "event_id": "a2d20a2e-9293-47ba-93ec-d2772986e9c9",
        "section": "A",
        "row": "1",
        "number": "4",
        "status": "available",
        "price_minor": 5000
      }
    ],
    "pagination": {
      "limit": 10,
      "offset": 0,
      "total": 4,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>owner books a seat for D: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "a2d20a2e-9293-47ba-93ec-d2772986e9c9",
    "seat_ids": [
      "b7fd85e3-c7e5-43a9-907d-211811fe1064"
    ]
  },
  "response": {
    "id": "c0f79d7b-8d7f-4730-80de-406626a14860",
    "user_id": "731610f0-f502-4f29-b702-f97e00806d03",
    "event_id": "a2d20a2e-9293-47ba-93ec-d2772986e9c9",
    "seat_ids": [
      "b7fd85e3-c7e5-43a9-907d-211811fe1064"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:37:43.896604291Z",
    "updated_at": "2026-12-22T10:37:43.896604291Z"
  }
}
```

</details>

<details>
<summary>booking D is held: GET /api/v1/bookings/c0f79d7b-8d7f-4730-80de-406626a14860 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c0f79d7b-8d7f-4730-80de-406626a14860",
    "user_id": "731610f0-f502-4f29-b702-f97e00806d03",
    "event_id": "a2d20a2e-9293-47ba-93ec-d2772986e9c9",
    "seat_ids": [
      "b7fd85e3-c7e5-43a9-907d-211811fe1064"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:47:44.844080Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:37:43.896604Z",
    "updated_at": "2026-12-22T10:37:44.844080Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for D: POST /api/v1/bookings/c0f79d7b-8d7f-4730-80de-406626a14860/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "c0f79d7b-8d7f-4730-80de-406626a14860",
    "user_id": "731610f0-f502-4f29-b702-f97e00806d03",
    "event_id": "a2d20a2e-9293-47ba-93ec-d2772986e9c9",
    "seat_ids": [
      "b7fd85e3-c7e5-43a9-907d-211811fe1064"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:47:44.844080Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:37:43.896604Z",
    "updated_at": "2026-12-22T10:37:45.942383751Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for D: GET /api/v1/payments?booking_id=c0f79d7b-8d7f-4730-80de-406626a14860 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "78d9055a-6e1a-43df-bf23-819e02de0098",
        "booking_id": "c0f79d7b-8d7f-4730-80de-406626a14860",
        "ticketed_event_id": "a2d20a2e-9293-47ba-93ec-d2772986e9c9",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T10:47:44.84408Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:37:46.388781Z",
        "updated_at": "2026-12-22T10:37:46.388781Z"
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
<summary>provider failure answers 502: POST /api/v1/payments → 502</summary>

```json
{
  "request": {
    "booking_id": "c0f79d7b-8d7f-4730-80de-406626a14860",
    "method": "card"
  },
  "response": {
    "error": "payment provider unavailable"
  }
}
```

</details>

<details>
<summary>the attempt is failed: GET /api/v1/payments?booking_id=c0f79d7b-8d7f-4730-80de-406626a14860 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "78d9055a-6e1a-43df-bf23-819e02de0098",
        "booking_id": "c0f79d7b-8d7f-4730-80de-406626a14860",
        "ticketed_event_id": "a2d20a2e-9293-47ba-93ec-d2772986e9c9",
        "amount_minor": 5000,
        "currency": "VND",
        "method": "card",
        "status": "failed",
        "attempt": 1,
        "failure_reason": "provider_unavailable",
        "hold_expires_at": "2026-12-22T10:47:44.84408Z",
        "session_expires_at": "2026-12-22T10:47:44.84408Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:37:46.388781Z",
        "updated_at": "2026-12-22T10:37:48.002614Z"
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
