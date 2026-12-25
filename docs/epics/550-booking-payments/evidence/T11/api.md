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
    "email": "e2e-own-7b57fcf8@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "c25110aa-84dc-4a8f-a57d-238180e646eb",
    "email": "e2e-own-7b57fcf8@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-own-7b57fcf8@example.com",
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
    "name": "T11 reconcile 7b57fcf8",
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
      "id": "5e1e850f-00a4-4eef-b8cb-e5c5bd6ceda4",
      "name": "T11 reconcile 7b57fcf8",
      "description": "reconcile evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-25T02:44:25.722641792Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/5e1e850f-00a4-4eef-b8cb-e5c5bd6ceda4/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "ed645cd8-3953-4be9-8b7e-46d4d7fcf746",
        "event_id": "5e1e850f-00a4-4eef-b8cb-e5c5bd6ceda4",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "ead55639-1824-4f15-9c18-a8763e8febe0",
        "event_id": "5e1e850f-00a4-4eef-b8cb-e5c5bd6ceda4",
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
    "event_id": "5e1e850f-00a4-4eef-b8cb-e5c5bd6ceda4",
    "seat_ids": [
      "ed645cd8-3953-4be9-8b7e-46d4d7fcf746"
    ]
  },
  "response": {
    "id": "c684a185-9b1f-47c9-9982-7c9bacf3afb0",
    "user_id": "c25110aa-84dc-4a8f-a57d-238180e646eb",
    "event_id": "5e1e850f-00a4-4eef-b8cb-e5c5bd6ceda4",
    "seat_ids": [
      "ed645cd8-3953-4be9-8b7e-46d4d7fcf746"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-25T02:44:25.743894542Z",
    "updated_at": "2026-12-25T02:44:25.743894542Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/c684a185-9b1f-47c9-9982-7c9bacf3afb0 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c684a185-9b1f-47c9-9982-7c9bacf3afb0",
    "user_id": "c25110aa-84dc-4a8f-a57d-238180e646eb",
    "event_id": "5e1e850f-00a4-4eef-b8cb-e5c5bd6ceda4",
    "seat_ids": [
      "ed645cd8-3953-4be9-8b7e-46d4d7fcf746"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-25T02:45:11.745Z",
    "hold_seconds_remaining": 43,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:44:25.743894Z",
    "updated_at": "2026-12-25T02:44:26.745Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout: POST /api/v1/bookings/c684a185-9b1f-47c9-9982-7c9bacf3afb0/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "c684a185-9b1f-47c9-9982-7c9bacf3afb0",
    "user_id": "c25110aa-84dc-4a8f-a57d-238180e646eb",
    "event_id": "5e1e850f-00a4-4eef-b8cb-e5c5bd6ceda4",
    "seat_ids": [
      "ed645cd8-3953-4be9-8b7e-46d4d7fcf746"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-25T02:45:11.745Z",
    "hold_seconds_remaining": 43,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:44:25.743894Z",
    "updated_at": "2026-12-25T02:44:27.780375585Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears: GET /api/v1/payments?booking_id=c684a185-9b1f-47c9-9982-7c9bacf3afb0 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "a0df3b28-648a-459b-b2a8-7a93c4a30842",
        "booking_id": "c684a185-9b1f-47c9-9982-7c9bacf3afb0",
        "ticketed_event_id": "5e1e850f-00a4-4eef-b8cb-e5c5bd6ceda4",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-25T02:45:11.745Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-25T02:44:28.260675Z",
        "updated_at": "2026-12-25T02:44:28.260675Z"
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
    "booking_id": "c684a185-9b1f-47c9-9982-7c9bacf3afb0",
    "method": "card"
  },
  "response": {
    "id": "a0df3b28-648a-459b-b2a8-7a93c4a30842",
    "booking_id": "c684a185-9b1f-47c9-9982-7c9bacf3afb0",
    "ticketed_event_id": "5e1e850f-00a4-4eef-b8cb-e5c5bd6ceda4",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-25T02:45:11.745Z",
    "session_expires_at": "2026-12-25T02:45:11.745Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/a0df3b28-648a-459b-b2a8-7a93c4a30842",
    "created_at": "2026-12-25T02:44:28.260675Z",
    "updated_at": "2026-12-25T02:44:29.815199544Z"
  }
}
```

</details>

<details>
<summary>attempt settled succeeded: GET /api/v1/payments/a0df3b28-648a-459b-b2a8-7a93c4a30842 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "a0df3b28-648a-459b-b2a8-7a93c4a30842",
    "booking_id": "c684a185-9b1f-47c9-9982-7c9bacf3afb0",
    "ticketed_event_id": "5e1e850f-00a4-4eef-b8cb-e5c5bd6ceda4",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-25T02:45:11.745Z",
    "session_expires_at": "2026-12-25T02:45:11.745Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "created_at": "2026-12-25T02:44:28.260675Z",
    "updated_at": "2026-12-25T02:45:15.812348Z"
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
    "email": "e2e-own-7b742640@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "6c484304-81c3-4928-a246-940482ed7b2b",
    "email": "e2e-own-7b742640@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-own-7b742640@example.com",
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
    "name": "T11 reconcile 7b742640",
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
      "id": "22f8f05b-78c3-4d76-88ab-e34ede1accaa",
      "name": "T11 reconcile 7b742640",
      "description": "reconcile evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-25T02:46:12.078212467Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/22f8f05b-78c3-4d76-88ab-e34ede1accaa/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "886b1f06-1699-4eee-9db2-2e5b86675c70",
        "event_id": "22f8f05b-78c3-4d76-88ab-e34ede1accaa",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "9c199461-6627-4d19-b589-c4a6a9b1a442",
        "event_id": "22f8f05b-78c3-4d76-88ab-e34ede1accaa",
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
    "event_id": "22f8f05b-78c3-4d76-88ab-e34ede1accaa",
    "seat_ids": [
      "886b1f06-1699-4eee-9db2-2e5b86675c70"
    ]
  },
  "response": {
    "id": "8cfbb0b4-9629-4f1f-a3b9-a891a6c731c3",
    "user_id": "6c484304-81c3-4928-a246-940482ed7b2b",
    "event_id": "22f8f05b-78c3-4d76-88ab-e34ede1accaa",
    "seat_ids": [
      "886b1f06-1699-4eee-9db2-2e5b86675c70"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-25T02:46:12.095902634Z",
    "updated_at": "2026-12-25T02:46:12.095902634Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/8cfbb0b4-9629-4f1f-a3b9-a891a6c731c3 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "8cfbb0b4-9629-4f1f-a3b9-a891a6c731c3",
    "user_id": "6c484304-81c3-4928-a246-940482ed7b2b",
    "event_id": "22f8f05b-78c3-4d76-88ab-e34ede1accaa",
    "seat_ids": [
      "886b1f06-1699-4eee-9db2-2e5b86675c70"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-25T02:46:58.065737Z",
    "hold_seconds_remaining": 43,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:46:12.095902Z",
    "updated_at": "2026-12-25T02:46:13.065737Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout: POST /api/v1/bookings/8cfbb0b4-9629-4f1f-a3b9-a891a6c731c3/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "8cfbb0b4-9629-4f1f-a3b9-a891a6c731c3",
    "user_id": "6c484304-81c3-4928-a246-940482ed7b2b",
    "event_id": "22f8f05b-78c3-4d76-88ab-e34ede1accaa",
    "seat_ids": [
      "886b1f06-1699-4eee-9db2-2e5b86675c70"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-25T02:46:58.065737Z",
    "hold_seconds_remaining": 43,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:46:12.095902Z",
    "updated_at": "2026-12-25T02:46:14.141178926Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears: GET /api/v1/payments?booking_id=8cfbb0b4-9629-4f1f-a3b9-a891a6c731c3 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "01787c7d-f731-49f8-bd92-4f2e62a8b4f3",
        "booking_id": "8cfbb0b4-9629-4f1f-a3b9-a891a6c731c3",
        "ticketed_event_id": "22f8f05b-78c3-4d76-88ab-e34ede1accaa",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-25T02:46:58.065737Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-25T02:46:14.586817Z",
        "updated_at": "2026-12-25T02:46:14.586817Z"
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
    "booking_id": "8cfbb0b4-9629-4f1f-a3b9-a891a6c731c3",
    "method": "card"
  },
  "response": {
    "id": "01787c7d-f731-49f8-bd92-4f2e62a8b4f3",
    "booking_id": "8cfbb0b4-9629-4f1f-a3b9-a891a6c731c3",
    "ticketed_event_id": "22f8f05b-78c3-4d76-88ab-e34ede1accaa",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-25T02:46:58.065737Z",
    "session_expires_at": "2026-12-25T02:46:58.065737Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/01787c7d-f731-49f8-bd92-4f2e62a8b4f3",
    "created_at": "2026-12-25T02:46:14.586817Z",
    "updated_at": "2026-12-25T02:46:16.179998177Z"
  }
}
```

</details>

<details>
<summary>attempt settled expired: GET /api/v1/payments/01787c7d-f731-49f8-bd92-4f2e62a8b4f3 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "01787c7d-f731-49f8-bd92-4f2e62a8b4f3",
    "booking_id": "8cfbb0b4-9629-4f1f-a3b9-a891a6c731c3",
    "ticketed_event_id": "22f8f05b-78c3-4d76-88ab-e34ede1accaa",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "expired",
    "attempt": 1,
    "failure_reason": "provider_expired",
    "hold_expires_at": "2026-12-25T02:46:58.065737Z",
    "session_expires_at": "2026-12-25T02:46:58.065737Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "created_at": "2026-12-25T02:46:14.586817Z",
    "updated_at": "2026-12-25T02:47:02.199744Z"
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
    "email": "e2e-own-1985c39b@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "063732c2-d7af-4aa5-8a33-fd4725283535",
    "email": "e2e-own-1985c39b@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-own-1985c39b@example.com",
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
    "name": "T11 reconcile 1985c39b",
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
      "id": "dcd1373d-823b-4135-8861-0b9835cff541",
      "name": "T11 reconcile 1985c39b",
      "description": "reconcile evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-25T02:48:03.302486504Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/dcd1373d-823b-4135-8861-0b9835cff541/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "ae543f88-7a40-47fe-b10d-3aa0e69a170d",
        "event_id": "dcd1373d-823b-4135-8861-0b9835cff541",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "e3384f53-a48f-4296-8eae-2d0ca38cb548",
        "event_id": "dcd1373d-823b-4135-8861-0b9835cff541",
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
    "event_id": "dcd1373d-823b-4135-8861-0b9835cff541",
    "seat_ids": [
      "ae543f88-7a40-47fe-b10d-3aa0e69a170d"
    ]
  },
  "response": {
    "id": "79915e61-0857-4ea1-90e5-a51c64e376c3",
    "user_id": "063732c2-d7af-4aa5-8a33-fd4725283535",
    "event_id": "dcd1373d-823b-4135-8861-0b9835cff541",
    "seat_ids": [
      "ae543f88-7a40-47fe-b10d-3aa0e69a170d"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-25T02:48:03.319405629Z",
    "updated_at": "2026-12-25T02:48:03.319405629Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/79915e61-0857-4ea1-90e5-a51c64e376c3 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "79915e61-0857-4ea1-90e5-a51c64e376c3",
    "user_id": "063732c2-d7af-4aa5-8a33-fd4725283535",
    "event_id": "dcd1373d-823b-4135-8861-0b9835cff541",
    "seat_ids": [
      "ae543f88-7a40-47fe-b10d-3aa0e69a170d"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-25T02:48:49.345334Z",
    "hold_seconds_remaining": 43,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:48:03.319405Z",
    "updated_at": "2026-12-25T02:48:04.345334Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout: POST /api/v1/bookings/79915e61-0857-4ea1-90e5-a51c64e376c3/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "79915e61-0857-4ea1-90e5-a51c64e376c3",
    "user_id": "063732c2-d7af-4aa5-8a33-fd4725283535",
    "event_id": "dcd1373d-823b-4135-8861-0b9835cff541",
    "seat_ids": [
      "ae543f88-7a40-47fe-b10d-3aa0e69a170d"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-25T02:48:49.345334Z",
    "hold_seconds_remaining": 43,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:48:03.319405Z",
    "updated_at": "2026-12-25T02:48:05.355157630Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears: GET /api/v1/payments?booking_id=79915e61-0857-4ea1-90e5-a51c64e376c3 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "78965555-f335-477b-aedc-d7bad1d09ee0",
        "booking_id": "79915e61-0857-4ea1-90e5-a51c64e376c3",
        "ticketed_event_id": "dcd1373d-823b-4135-8861-0b9835cff541",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-25T02:48:49.345334Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-25T02:48:05.861939Z",
        "updated_at": "2026-12-25T02:48:05.861939Z"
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
    "booking_id": "79915e61-0857-4ea1-90e5-a51c64e376c3",
    "method": "card"
  },
  "response": {
    "id": "78965555-f335-477b-aedc-d7bad1d09ee0",
    "booking_id": "79915e61-0857-4ea1-90e5-a51c64e376c3",
    "ticketed_event_id": "dcd1373d-823b-4135-8861-0b9835cff541",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-25T02:48:49.345334Z",
    "session_expires_at": "2026-12-25T02:48:49.345334Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/78965555-f335-477b-aedc-d7bad1d09ee0",
    "created_at": "2026-12-25T02:48:05.861939Z",
    "updated_at": "2026-12-25T02:48:07.395481173Z"
  }
}
```

</details>

<details>
<summary>attempt still pending with a retry count: GET /api/v1/payments/78965555-f335-477b-aedc-d7bad1d09ee0 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "78965555-f335-477b-aedc-d7bad1d09ee0",
    "booking_id": "79915e61-0857-4ea1-90e5-a51c64e376c3",
    "ticketed_event_id": "dcd1373d-823b-4135-8861-0b9835cff541",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-25T02:48:49.345334Z",
    "session_expires_at": "2026-12-25T02:48:49.345334Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 1,
    "created_at": "2026-12-25T02:48:05.861939Z",
    "updated_at": "2026-12-25T02:48:07.397214Z"
  }
}
```

</details>

## How this was run

[`run.sh`](run.sh) `<env id>` runs the three scenarios, each on a fresh environment, changing only the stub provider's answer to status queries between them. The environment keeps the earlier `--set` values:

```
ticket-env.py up <env id> --services payment,booking,event,user --fresh
  --set PAYMENTS_ENABLED=true
  --set BOOKING_HOLD_TIMEOUT=45
  --set BOOKING_REAPER_INTERVAL=3600
  --set PAYMENT_PROVIDER_MODE=stub
  --set PAYMENT_RECONCILE_INTERVAL=5s
  --set PAYMENT_STUB_QUERY_MODE=paid          scenario.json
ticket-env.py up <env id> --services payment,booking,event,user --fresh --set PAYMENT_STUB_QUERY_MODE=             scenario-expired.json
ticket-env.py up <env id> --services payment,booking,event,user --fresh --set PAYMENT_STUB_QUERY_MODE=unreachable  scenario-unreachable.json
```

The 45s hold is also the provider session's expiry, so the attempt becomes overdue during the run. The one hour reaper interval keeps the booking held, so the late answer is not turned into a refund. Each scenario's last step polls until the attempt reaches the state it asserts.
