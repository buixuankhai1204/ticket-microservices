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
    "email": "e2e-own-d72e4666@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "65b533bf-defb-440d-b926-ac243618fb78",
    "email": "e2e-own-d72e4666@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-own-d72e4666@example.com",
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
    "email": "e2e-oth-d72e4666@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "fe3b20e5-1279-4a18-8667-f08c7c6bac37",
    "email": "e2e-oth-d72e4666@example.com"
  }
}
```

</details>

<details>
<summary>log in another user: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-oth-d72e4666@example.com",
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
    "name": "T8 payments d72e4666",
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
      "id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
      "name": "T8 payments d72e4666",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T10:26:32.358693009Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/93310c45-fac3-48bc-bdc5-1de6b4c4cca7/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "de561019-20c1-4197-9dbd-9cfa97a7a07f",
        "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "4eefba57-fe30-4f61-8194-45ef29b0c59d",
        "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "4793bfb1-251b-44e4-8c6b-b0d95c5a6e49",
        "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "0d0704f5-3f46-4bee-8a70-cb3e672f8b63",
        "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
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
    "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "seat_ids": [
      "de561019-20c1-4197-9dbd-9cfa97a7a07f"
    ]
  },
  "response": {
    "id": "4844cee5-180b-44a2-9a57-b7715c990df9",
    "user_id": "65b533bf-defb-440d-b926-ac243618fb78",
    "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "seat_ids": [
      "de561019-20c1-4197-9dbd-9cfa97a7a07f"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:26:32.434088050Z",
    "updated_at": "2026-12-22T10:26:32.434088050Z"
  }
}
```

</details>

<details>
<summary>booking A is held: GET /api/v1/bookings/4844cee5-180b-44a2-9a57-b7715c990df9 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "4844cee5-180b-44a2-9a57-b7715c990df9",
    "user_id": "65b533bf-defb-440d-b926-ac243618fb78",
    "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "seat_ids": [
      "de561019-20c1-4197-9dbd-9cfa97a7a07f"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:36:33.387416Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:26:32.434088Z",
    "updated_at": "2026-12-22T10:26:33.387416Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for A: POST /api/v1/bookings/4844cee5-180b-44a2-9a57-b7715c990df9/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "4844cee5-180b-44a2-9a57-b7715c990df9",
    "user_id": "65b533bf-defb-440d-b926-ac243618fb78",
    "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "seat_ids": [
      "de561019-20c1-4197-9dbd-9cfa97a7a07f"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:36:33.387416Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:26:32.434088Z",
    "updated_at": "2026-12-22T10:26:34.454906385Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for A: GET /api/v1/payments?booking_id=4844cee5-180b-44a2-9a57-b7715c990df9 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "640b1ff6-2c19-4014-a901-4dae029d4648",
        "booking_id": "4844cee5-180b-44a2-9a57-b7715c990df9",
        "ticketed_event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T10:36:33.387416Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:26:34.905612Z",
        "updated_at": "2026-12-22T10:26:34.905612Z"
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
    "booking_id": "4844cee5-180b-44a2-9a57-b7715c990df9",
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
    "booking_id": "4844cee5-180b-44a2-9a57-b7715c990df9",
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
    "booking_id": "4844cee5-180b-44a2-9a57-b7715c990df9",
    "method": "vnpay"
  },
  "response": {
    "id": "640b1ff6-2c19-4014-a901-4dae029d4648",
    "booking_id": "4844cee5-180b-44a2-9a57-b7715c990df9",
    "ticketed_event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T10:36:33.387416Z",
    "session_expires_at": "2026-12-22T10:36:33.387416Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/640b1ff6-2c19-4014-a901-4dae029d4648",
    "created_at": "2026-12-22T10:26:34.905612Z",
    "updated_at": "2026-12-22T10:26:36.594440469Z"
  }
}
```

</details>

<details>
<summary>owner reads the payment: GET /api/v1/payments/640b1ff6-2c19-4014-a901-4dae029d4648 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "640b1ff6-2c19-4014-a901-4dae029d4648",
    "booking_id": "4844cee5-180b-44a2-9a57-b7715c990df9",
    "ticketed_event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T10:36:33.387416Z",
    "session_expires_at": "2026-12-22T10:36:33.387416Z",
    "refund_status": "none",
    "created_at": "2026-12-22T10:26:34.905612Z",
    "updated_at": "2026-12-22T10:26:36.596463Z"
  }
}
```

</details>

<details>
<summary>another user cannot read the payment: GET /api/v1/payments/640b1ff6-2c19-4014-a901-4dae029d4648 → 404</summary>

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
<summary>owner lists the booking's payments: GET /api/v1/payments?booking_id=4844cee5-180b-44a2-9a57-b7715c990df9 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "640b1ff6-2c19-4014-a901-4dae029d4648",
        "booking_id": "4844cee5-180b-44a2-9a57-b7715c990df9",
        "ticketed_event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
        "amount_minor": 5000,
        "currency": "VND",
        "method": "vnpay",
        "status": "pending",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T10:36:33.387416Z",
        "session_expires_at": "2026-12-22T10:36:33.387416Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:26:34.905612Z",
        "updated_at": "2026-12-22T10:26:36.596463Z"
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
    "booking_id": "4844cee5-180b-44a2-9a57-b7715c990df9",
    "method": "card"
  },
  "response": {
    "id": "5c508ca5-3b4c-4743-a816-117bf0557ef6",
    "booking_id": "4844cee5-180b-44a2-9a57-b7715c990df9",
    "ticketed_event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 2,
    "hold_expires_at": "2026-12-22T10:36:33.387416Z",
    "session_expires_at": "2026-12-22T10:36:33.387416Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/5c508ca5-3b4c-4743-a816-117bf0557ef6",
    "created_at": "2026-12-22T10:26:36.611314219Z",
    "updated_at": "2026-12-22T10:26:36.611314219Z"
  }
}
```

</details>

<details>
<summary>the superseded attempt is cancelled: GET /api/v1/payments/640b1ff6-2c19-4014-a901-4dae029d4648 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "640b1ff6-2c19-4014-a901-4dae029d4648",
    "booking_id": "4844cee5-180b-44a2-9a57-b7715c990df9",
    "ticketed_event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "cancelled",
    "attempt": 1,
    "failure_reason": "superseded",
    "hold_expires_at": "2026-12-22T10:36:33.387416Z",
    "session_expires_at": "2026-12-22T10:36:33.387416Z",
    "refund_status": "none",
    "created_at": "2026-12-22T10:26:34.905612Z",
    "updated_at": "2026-12-22T10:26:36.611314Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for B: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "seat_ids": [
      "4eefba57-fe30-4f61-8194-45ef29b0c59d"
    ]
  },
  "response": {
    "id": "90908029-9737-4eb0-a272-5b2f817caf11",
    "user_id": "65b533bf-defb-440d-b926-ac243618fb78",
    "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "seat_ids": [
      "4eefba57-fe30-4f61-8194-45ef29b0c59d"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:26:36.621366219Z",
    "updated_at": "2026-12-22T10:26:36.621366219Z"
  }
}
```

</details>

<details>
<summary>booking B is held: GET /api/v1/bookings/90908029-9737-4eb0-a272-5b2f817caf11 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "90908029-9737-4eb0-a272-5b2f817caf11",
    "user_id": "65b533bf-defb-440d-b926-ac243618fb78",
    "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "seat_ids": [
      "4eefba57-fe30-4f61-8194-45ef29b0c59d"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:36:37.399508Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:26:36.621366Z",
    "updated_at": "2026-12-22T10:26:37.399508Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for B: POST /api/v1/bookings/90908029-9737-4eb0-a272-5b2f817caf11/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "90908029-9737-4eb0-a272-5b2f817caf11",
    "user_id": "65b533bf-defb-440d-b926-ac243618fb78",
    "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "seat_ids": [
      "4eefba57-fe30-4f61-8194-45ef29b0c59d"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:36:37.399508Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:26:36.621366Z",
    "updated_at": "2026-12-22T10:26:38.637505387Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for B: GET /api/v1/payments?booking_id=90908029-9737-4eb0-a272-5b2f817caf11 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "38330b95-83fa-444e-b37f-3f6b783d63da",
        "booking_id": "90908029-9737-4eb0-a272-5b2f817caf11",
        "ticketed_event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T10:36:37.399508Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:26:38.922386Z",
        "updated_at": "2026-12-22T10:26:38.922386Z"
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
<summary>owner cancels booking B: POST /api/v1/bookings/90908029-9737-4eb0-a272-5b2f817caf11/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "90908029-9737-4eb0-a272-5b2f817caf11",
    "user_id": "65b533bf-defb-440d-b926-ac243618fb78",
    "event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
    "seat_ids": [
      "4eefba57-fe30-4f61-8194-45ef29b0c59d"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:26:36.621366Z",
    "updated_at": "2026-12-22T10:26:40.656708846Z"
  }
}
```

</details>

<details>
<summary>the payable attempt of B is cancelled: GET /api/v1/payments?booking_id=90908029-9737-4eb0-a272-5b2f817caf11 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "38330b95-83fa-444e-b37f-3f6b783d63da",
        "booking_id": "90908029-9737-4eb0-a272-5b2f817caf11",
        "ticketed_event_id": "93310c45-fac3-48bc-bdc5-1de6b4c4cca7",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "cancelled",
        "attempt": 1,
        "failure_reason": "booking_cancelled",
        "hold_expires_at": "2026-12-22T10:36:37.399508Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:26:38.922386Z",
        "updated_at": "2026-12-22T10:26:40.926595Z"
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
    "booking_id": "90908029-9737-4eb0-a272-5b2f817caf11",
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

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-pown-813dc8ad@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "9e5f5500-8a3e-4e5c-a55c-60c08826cd47",
    "email": "e2e-pown-813dc8ad@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-pown-813dc8ad@example.com",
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
    "name": "T8 paid 813dc8ad",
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
      "id": "a4718039-f071-4f44-a67e-c5640a297616",
      "name": "T8 paid 813dc8ad",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T10:26:49.497443461Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/a4718039-f071-4f44-a67e-c5640a297616/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "78d544a5-dfe0-4f6b-9944-068697d41e85",
        "event_id": "a4718039-f071-4f44-a67e-c5640a297616",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "fa542d64-284f-41a2-846f-a5a94cb3761c",
        "event_id": "a4718039-f071-4f44-a67e-c5640a297616",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "29ee3c3f-4989-4dc6-8843-bf1d8426cd86",
        "event_id": "a4718039-f071-4f44-a67e-c5640a297616",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "bf7651c9-9242-4e68-b746-3883764ed277",
        "event_id": "a4718039-f071-4f44-a67e-c5640a297616",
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
    "event_id": "a4718039-f071-4f44-a67e-c5640a297616",
    "seat_ids": [
      "78d544a5-dfe0-4f6b-9944-068697d41e85"
    ]
  },
  "response": {
    "id": "e9836b42-087d-4f1d-a5c7-50dd3202bd8b",
    "user_id": "9e5f5500-8a3e-4e5c-a55c-60c08826cd47",
    "event_id": "a4718039-f071-4f44-a67e-c5640a297616",
    "seat_ids": [
      "78d544a5-dfe0-4f6b-9944-068697d41e85"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:26:49.503547961Z",
    "updated_at": "2026-12-22T10:26:49.503547961Z"
  }
}
```

</details>

<details>
<summary>booking P is held: GET /api/v1/bookings/e9836b42-087d-4f1d-a5c7-50dd3202bd8b → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "e9836b42-087d-4f1d-a5c7-50dd3202bd8b",
    "user_id": "9e5f5500-8a3e-4e5c-a55c-60c08826cd47",
    "event_id": "a4718039-f071-4f44-a67e-c5640a297616",
    "seat_ids": [
      "78d544a5-dfe0-4f6b-9944-068697d41e85"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:36:50.446355Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:26:49.503547Z",
    "updated_at": "2026-12-22T10:26:50.446355Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for P: POST /api/v1/bookings/e9836b42-087d-4f1d-a5c7-50dd3202bd8b/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "e9836b42-087d-4f1d-a5c7-50dd3202bd8b",
    "user_id": "9e5f5500-8a3e-4e5c-a55c-60c08826cd47",
    "event_id": "a4718039-f071-4f44-a67e-c5640a297616",
    "seat_ids": [
      "78d544a5-dfe0-4f6b-9944-068697d41e85"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:36:50.446355Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:26:49.503547Z",
    "updated_at": "2026-12-22T10:26:51.527696295Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for P: GET /api/v1/payments?booking_id=e9836b42-087d-4f1d-a5c7-50dd3202bd8b → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "b69dc5a6-3787-49de-a856-c094fb4ec941",
        "booking_id": "e9836b42-087d-4f1d-a5c7-50dd3202bd8b",
        "ticketed_event_id": "a4718039-f071-4f44-a67e-c5640a297616",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T10:36:50.446355Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:26:51.97374Z",
        "updated_at": "2026-12-22T10:26:51.97374Z"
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
    "booking_id": "e9836b42-087d-4f1d-a5c7-50dd3202bd8b",
    "method": "vnpay"
  },
  "response": {
    "id": "b69dc5a6-3787-49de-a856-c094fb4ec941",
    "booking_id": "e9836b42-087d-4f1d-a5c7-50dd3202bd8b",
    "ticketed_event_id": "a4718039-f071-4f44-a67e-c5640a297616",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T10:36:50.446355Z",
    "session_expires_at": "2026-12-22T10:36:50.446355Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/b69dc5a6-3787-49de-a856-c094fb4ec941",
    "created_at": "2026-12-22T10:26:51.97374Z",
    "updated_at": "2026-12-22T10:26:53.589205879Z"
  }
}
```

</details>

<details>
<summary>a paid booking is refused: POST /api/v1/payments → 409</summary>

```json
{
  "request": {
    "booking_id": "e9836b42-087d-4f1d-a5c7-50dd3202bd8b",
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
    "email": "e2e-dwn-57da01d6@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "03d5e22f-a683-4c89-92b6-4ba45ea50bab",
    "email": "e2e-dwn-57da01d6@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-dwn-57da01d6@example.com",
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
    "name": "T8 down 57da01d6",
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
      "id": "9e36e86b-26cf-43b1-8e48-fbc57bf942db",
      "name": "T8 down 57da01d6",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T10:27:25.456367089Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/9e36e86b-26cf-43b1-8e48-fbc57bf942db/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "0c41abdf-1cfb-492a-bed2-17cb95e2387a",
        "event_id": "9e36e86b-26cf-43b1-8e48-fbc57bf942db",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "18098f69-74e3-40d6-a5a5-69c1c0df2d22",
        "event_id": "9e36e86b-26cf-43b1-8e48-fbc57bf942db",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "7d504704-7d8c-4b4b-b08f-9a1484cd5497",
        "event_id": "9e36e86b-26cf-43b1-8e48-fbc57bf942db",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "8cf6e44f-7069-4116-b5f7-605c8bfab0b8",
        "event_id": "9e36e86b-26cf-43b1-8e48-fbc57bf942db",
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
    "event_id": "9e36e86b-26cf-43b1-8e48-fbc57bf942db",
    "seat_ids": [
      "0c41abdf-1cfb-492a-bed2-17cb95e2387a"
    ]
  },
  "response": {
    "id": "1f0a377e-c4ce-4180-9dc0-847d9b1dc5ca",
    "user_id": "03d5e22f-a683-4c89-92b6-4ba45ea50bab",
    "event_id": "9e36e86b-26cf-43b1-8e48-fbc57bf942db",
    "seat_ids": [
      "0c41abdf-1cfb-492a-bed2-17cb95e2387a"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:27:25.506748505Z",
    "updated_at": "2026-12-22T10:27:25.506748505Z"
  }
}
```

</details>

<details>
<summary>booking D is held: GET /api/v1/bookings/1f0a377e-c4ce-4180-9dc0-847d9b1dc5ca → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "1f0a377e-c4ce-4180-9dc0-847d9b1dc5ca",
    "user_id": "03d5e22f-a683-4c89-92b6-4ba45ea50bab",
    "event_id": "9e36e86b-26cf-43b1-8e48-fbc57bf942db",
    "seat_ids": [
      "0c41abdf-1cfb-492a-bed2-17cb95e2387a"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:37:26.602883Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:27:25.506748Z",
    "updated_at": "2026-12-22T10:27:26.602883Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for D: POST /api/v1/bookings/1f0a377e-c4ce-4180-9dc0-847d9b1dc5ca/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "1f0a377e-c4ce-4180-9dc0-847d9b1dc5ca",
    "user_id": "03d5e22f-a683-4c89-92b6-4ba45ea50bab",
    "event_id": "9e36e86b-26cf-43b1-8e48-fbc57bf942db",
    "seat_ids": [
      "0c41abdf-1cfb-492a-bed2-17cb95e2387a"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:37:26.602883Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:27:25.506748Z",
    "updated_at": "2026-12-22T10:27:27.633337423Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for D: GET /api/v1/payments?booking_id=1f0a377e-c4ce-4180-9dc0-847d9b1dc5ca → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "8aa92206-22b4-4b58-9282-78a7f40ac710",
        "booking_id": "1f0a377e-c4ce-4180-9dc0-847d9b1dc5ca",
        "ticketed_event_id": "9e36e86b-26cf-43b1-8e48-fbc57bf942db",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T10:37:26.602883Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:27:28.09446Z",
        "updated_at": "2026-12-22T10:27:28.09446Z"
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
    "booking_id": "1f0a377e-c4ce-4180-9dc0-847d9b1dc5ca",
    "method": "card"
  },
  "response": {
    "error": "payment provider unavailable"
  }
}
```

</details>

<details>
<summary>the attempt is failed: GET /api/v1/payments?booking_id=1f0a377e-c4ce-4180-9dc0-847d9b1dc5ca → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "8aa92206-22b4-4b58-9282-78a7f40ac710",
        "booking_id": "1f0a377e-c4ce-4180-9dc0-847d9b1dc5ca",
        "ticketed_event_id": "9e36e86b-26cf-43b1-8e48-fbc57bf942db",
        "amount_minor": 5000,
        "currency": "VND",
        "method": "card",
        "status": "failed",
        "attempt": 1,
        "failure_reason": "provider_unavailable",
        "hold_expires_at": "2026-12-22T10:37:26.602883Z",
        "session_expires_at": "2026-12-22T10:37:26.602883Z",
        "refund_status": "none",
        "created_at": "2026-12-22T10:27:28.09446Z",
        "updated_at": "2026-12-22T10:27:29.724453Z"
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
