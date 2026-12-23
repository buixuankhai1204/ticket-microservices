# T11: past expiry, the provider says paid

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
| attempt settled succeeded | `GET /api/v1/payments/{{payment}}` | user | 200 | 200 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-own-7fec98e9@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "ece5e044-11f0-4f2e-bb8a-79734a2dc7b7",
    "email": "e2e-own-7fec98e9@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-own-7fec98e9@example.com",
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
    "name": "T11 reconcile 7fec98e9",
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
      "id": "1064b401-ed8d-449f-9997-822d8da84f00",
      "name": "T11 reconcile 7fec98e9",
      "description": "reconcile evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-23T06:16:17.164679793Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/1064b401-ed8d-449f-9997-822d8da84f00/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "19edc0ef-9427-4957-8533-37ebb62a6c34",
        "event_id": "1064b401-ed8d-449f-9997-822d8da84f00",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "4a7d9898-340a-4eef-afa3-84a4bf200aed",
        "event_id": "1064b401-ed8d-449f-9997-822d8da84f00",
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
    "event_id": "1064b401-ed8d-449f-9997-822d8da84f00",
    "seat_ids": [
      "19edc0ef-9427-4957-8533-37ebb62a6c34"
    ]
  },
  "response": {
    "id": "cc889e9f-1d2f-4b57-8a8b-342b546f5892",
    "user_id": "ece5e044-11f0-4f2e-bb8a-79734a2dc7b7",
    "event_id": "1064b401-ed8d-449f-9997-822d8da84f00",
    "seat_ids": [
      "19edc0ef-9427-4957-8533-37ebb62a6c34"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-23T06:16:17.332489918Z",
    "updated_at": "2026-12-23T06:16:17.332489918Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/cc889e9f-1d2f-4b57-8a8b-342b546f5892 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "cc889e9f-1d2f-4b57-8a8b-342b546f5892",
    "user_id": "ece5e044-11f0-4f2e-bb8a-79734a2dc7b7",
    "event_id": "1064b401-ed8d-449f-9997-822d8da84f00",
    "seat_ids": [
      "19edc0ef-9427-4957-8533-37ebb62a6c34"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T06:16:48.423537Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T06:16:17.332489Z",
    "updated_at": "2026-12-23T06:16:18.423537Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout: POST /api/v1/bookings/cc889e9f-1d2f-4b57-8a8b-342b546f5892/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "cc889e9f-1d2f-4b57-8a8b-342b546f5892",
    "user_id": "ece5e044-11f0-4f2e-bb8a-79734a2dc7b7",
    "event_id": "1064b401-ed8d-449f-9997-822d8da84f00",
    "seat_ids": [
      "19edc0ef-9427-4957-8533-37ebb62a6c34"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T06:16:48.423537Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T06:16:17.332489Z",
    "updated_at": "2026-12-23T06:16:19.516645127Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears: GET /api/v1/payments?booking_id=cc889e9f-1d2f-4b57-8a8b-342b546f5892 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "34ae320e-88ee-4bc0-a41e-23f56358bf70",
        "booking_id": "cc889e9f-1d2f-4b57-8a8b-342b546f5892",
        "ticketed_event_id": "1064b401-ed8d-449f-9997-822d8da84f00",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-23T06:16:48.423537Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-23T06:16:19.674915Z",
        "updated_at": "2026-12-23T06:16:19.674915Z"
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
    "booking_id": "cc889e9f-1d2f-4b57-8a8b-342b546f5892",
    "method": "card"
  },
  "response": {
    "id": "34ae320e-88ee-4bc0-a41e-23f56358bf70",
    "booking_id": "cc889e9f-1d2f-4b57-8a8b-342b546f5892",
    "ticketed_event_id": "1064b401-ed8d-449f-9997-822d8da84f00",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-23T06:16:48.423537Z",
    "session_expires_at": "2026-12-23T06:16:48.423537Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/34ae320e-88ee-4bc0-a41e-23f56358bf70",
    "created_at": "2026-12-23T06:16:19.674915Z",
    "updated_at": "2026-12-23T06:16:21.732304879Z"
  }
}
```

</details>

<details>
<summary>attempt settled succeeded: GET /api/v1/payments/34ae320e-88ee-4bc0-a41e-23f56358bf70 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "34ae320e-88ee-4bc0-a41e-23f56358bf70",
    "booking_id": "cc889e9f-1d2f-4b57-8a8b-342b546f5892",
    "ticketed_event_id": "1064b401-ed8d-449f-9997-822d8da84f00",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-23T06:16:48.423537Z",
    "session_expires_at": "2026-12-23T06:16:48.423537Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "created_at": "2026-12-23T06:16:19.674915Z",
    "updated_at": "2026-12-23T06:16:50.373571Z"
  }
}
```

</details>

# T11: past expiry, the provider says expired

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
| attempt settled expired | `GET /api/v1/payments/{{payment}}` | user | 200 | 200 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-own-9be0d12b@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "5b262dc4-b986-4036-980a-d5905b587c4e",
    "email": "e2e-own-9be0d12b@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-own-9be0d12b@example.com",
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
    "name": "T11 reconcile 9be0d12b",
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
      "id": "66e89322-2dce-4e5a-8084-fe3fc826d560",
      "name": "T11 reconcile 9be0d12b",
      "description": "reconcile evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-23T06:18:49.175431711Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/66e89322-2dce-4e5a-8084-fe3fc826d560/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "415b1065-8b29-4e8d-b33a-7397a3b34313",
        "event_id": "66e89322-2dce-4e5a-8084-fe3fc826d560",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "7a7f2a34-418b-48bf-93f0-a743c0ddcf4f",
        "event_id": "66e89322-2dce-4e5a-8084-fe3fc826d560",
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
    "event_id": "66e89322-2dce-4e5a-8084-fe3fc826d560",
    "seat_ids": [
      "415b1065-8b29-4e8d-b33a-7397a3b34313"
    ]
  },
  "response": {
    "id": "240aab19-ae46-4d90-99ed-9ab77a32492c",
    "user_id": "5b262dc4-b986-4036-980a-d5905b587c4e",
    "event_id": "66e89322-2dce-4e5a-8084-fe3fc826d560",
    "seat_ids": [
      "415b1065-8b29-4e8d-b33a-7397a3b34313"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-23T06:18:49.220813544Z",
    "updated_at": "2026-12-23T06:18:49.220813544Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/240aab19-ae46-4d90-99ed-9ab77a32492c → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "240aab19-ae46-4d90-99ed-9ab77a32492c",
    "user_id": "5b262dc4-b986-4036-980a-d5905b587c4e",
    "event_id": "66e89322-2dce-4e5a-8084-fe3fc826d560",
    "seat_ids": [
      "415b1065-8b29-4e8d-b33a-7397a3b34313"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T06:19:20.374898Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T06:18:49.220813Z",
    "updated_at": "2026-12-23T06:18:50.374898Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout: POST /api/v1/bookings/240aab19-ae46-4d90-99ed-9ab77a32492c/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "240aab19-ae46-4d90-99ed-9ab77a32492c",
    "user_id": "5b262dc4-b986-4036-980a-d5905b587c4e",
    "event_id": "66e89322-2dce-4e5a-8084-fe3fc826d560",
    "seat_ids": [
      "415b1065-8b29-4e8d-b33a-7397a3b34313"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T06:19:20.374898Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T06:18:49.220813Z",
    "updated_at": "2026-12-23T06:18:51.435762545Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears: GET /api/v1/payments?booking_id=240aab19-ae46-4d90-99ed-9ab77a32492c → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "3a8d9973-e76b-404c-998e-de57b0a44e9d",
        "booking_id": "240aab19-ae46-4d90-99ed-9ab77a32492c",
        "ticketed_event_id": "66e89322-2dce-4e5a-8084-fe3fc826d560",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-23T06:19:20.374898Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-23T06:18:52.332378Z",
        "updated_at": "2026-12-23T06:18:52.332378Z"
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
    "booking_id": "240aab19-ae46-4d90-99ed-9ab77a32492c",
    "method": "card"
  },
  "response": {
    "id": "3a8d9973-e76b-404c-998e-de57b0a44e9d",
    "booking_id": "240aab19-ae46-4d90-99ed-9ab77a32492c",
    "ticketed_event_id": "66e89322-2dce-4e5a-8084-fe3fc826d560",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-23T06:19:20.374898Z",
    "session_expires_at": "2026-12-23T06:19:20.374898Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/3a8d9973-e76b-404c-998e-de57b0a44e9d",
    "created_at": "2026-12-23T06:18:52.332378Z",
    "updated_at": "2026-12-23T06:18:53.667007296Z"
  }
}
```

</details>

<details>
<summary>attempt settled expired: GET /api/v1/payments/3a8d9973-e76b-404c-998e-de57b0a44e9d → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "3a8d9973-e76b-404c-998e-de57b0a44e9d",
    "booking_id": "240aab19-ae46-4d90-99ed-9ab77a32492c",
    "ticketed_event_id": "66e89322-2dce-4e5a-8084-fe3fc826d560",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "expired",
    "attempt": 1,
    "failure_reason": "provider_expired",
    "hold_expires_at": "2026-12-23T06:19:20.374898Z",
    "session_expires_at": "2026-12-23T06:19:20.374898Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "created_at": "2026-12-23T06:18:52.332378Z",
    "updated_at": "2026-12-23T06:19:22.575916Z"
  }
}
```

</details>

# T11: past expiry, the provider stub is unreachable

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
| attempt still pending with a retry count | `GET /api/v1/payments/{{payment}}` | user | 200 | 200 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-own-53a65c81@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "5ad43190-aaf7-4268-b7a0-60172f30b026",
    "email": "e2e-own-53a65c81@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-own-53a65c81@example.com",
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
    "name": "T11 reconcile 53a65c81",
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
      "id": "56b26a89-bc23-4583-af2b-eafe8b712c86",
      "name": "T11 reconcile 53a65c81",
      "description": "reconcile evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-23T06:21:03.586261176Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/56b26a89-bc23-4583-af2b-eafe8b712c86/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "c4a7cb9e-b93d-42b0-8f80-5fe6f5d83d60",
        "event_id": "56b26a89-bc23-4583-af2b-eafe8b712c86",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "9d43ca6e-1139-4d7f-a9e6-814d8b02789a",
        "event_id": "56b26a89-bc23-4583-af2b-eafe8b712c86",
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
    "event_id": "56b26a89-bc23-4583-af2b-eafe8b712c86",
    "seat_ids": [
      "c4a7cb9e-b93d-42b0-8f80-5fe6f5d83d60"
    ]
  },
  "response": {
    "id": "32cba4d5-1c7b-4fa4-9c05-19d650f37dd0",
    "user_id": "5ad43190-aaf7-4268-b7a0-60172f30b026",
    "event_id": "56b26a89-bc23-4583-af2b-eafe8b712c86",
    "seat_ids": [
      "c4a7cb9e-b93d-42b0-8f80-5fe6f5d83d60"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-23T06:21:03.621902342Z",
    "updated_at": "2026-12-23T06:21:03.621902342Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/32cba4d5-1c7b-4fa4-9c05-19d650f37dd0 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "32cba4d5-1c7b-4fa4-9c05-19d650f37dd0",
    "user_id": "5ad43190-aaf7-4268-b7a0-60172f30b026",
    "event_id": "56b26a89-bc23-4583-af2b-eafe8b712c86",
    "seat_ids": [
      "c4a7cb9e-b93d-42b0-8f80-5fe6f5d83d60"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T06:21:34.394749Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T06:21:03.621902Z",
    "updated_at": "2026-12-23T06:21:04.394749Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout: POST /api/v1/bookings/32cba4d5-1c7b-4fa4-9c05-19d650f37dd0/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "32cba4d5-1c7b-4fa4-9c05-19d650f37dd0",
    "user_id": "5ad43190-aaf7-4268-b7a0-60172f30b026",
    "event_id": "56b26a89-bc23-4583-af2b-eafe8b712c86",
    "seat_ids": [
      "c4a7cb9e-b93d-42b0-8f80-5fe6f5d83d60"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T06:21:34.394749Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T06:21:03.621902Z",
    "updated_at": "2026-12-23T06:21:05.922716510Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears: GET /api/v1/payments?booking_id=32cba4d5-1c7b-4fa4-9c05-19d650f37dd0 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "1f2e6a5c-b923-4cfd-ab44-da99b56985f9",
        "booking_id": "32cba4d5-1c7b-4fa4-9c05-19d650f37dd0",
        "ticketed_event_id": "56b26a89-bc23-4583-af2b-eafe8b712c86",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-23T06:21:34.394749Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-23T06:21:06.355941Z",
        "updated_at": "2026-12-23T06:21:06.355941Z"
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
    "booking_id": "32cba4d5-1c7b-4fa4-9c05-19d650f37dd0",
    "method": "card"
  },
  "response": {
    "id": "1f2e6a5c-b923-4cfd-ab44-da99b56985f9",
    "booking_id": "32cba4d5-1c7b-4fa4-9c05-19d650f37dd0",
    "ticketed_event_id": "56b26a89-bc23-4583-af2b-eafe8b712c86",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-23T06:21:34.394749Z",
    "session_expires_at": "2026-12-23T06:21:34.394749Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/1f2e6a5c-b923-4cfd-ab44-da99b56985f9",
    "created_at": "2026-12-23T06:21:06.355941Z",
    "updated_at": "2026-12-23T06:21:08.085183678Z"
  }
}
```

</details>

<details>
<summary>attempt still pending with a retry count: GET /api/v1/payments/1f2e6a5c-b923-4cfd-ab44-da99b56985f9 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "1f2e6a5c-b923-4cfd-ab44-da99b56985f9",
    "booking_id": "32cba4d5-1c7b-4fa4-9c05-19d650f37dd0",
    "ticketed_event_id": "56b26a89-bc23-4583-af2b-eafe8b712c86",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-23T06:21:34.394749Z",
    "session_expires_at": "2026-12-23T06:21:34.394749Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 1,
    "created_at": "2026-12-23T06:21:06.355941Z",
    "updated_at": "2026-12-23T06:21:08.088975Z"
  }
}
```

</details>
