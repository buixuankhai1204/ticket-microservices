# T9 setup: five held bookings with a pending attempt each (stub mode)

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register owner | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin publishes an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list seats | `GET /api/v1/events/{{event}}/seats?limit=10` | anonymous | 200 | 200 | ✅ |
| owner books a seat for A | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking A is held | `GET /api/v1/bookings/{{bookingA}}` | user | 200 | 200 | ✅ |
| owner starts checkout for A | `POST /api/v1/bookings/{{bookingA}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for A | `GET /api/v1/payments?booking_id={{bookingA}}` | user | 200 | 200 | ✅ |
| owner pays A by vnpay | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner books a seat for B | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking B is held | `GET /api/v1/bookings/{{bookingB}}` | user | 200 | 200 | ✅ |
| owner starts checkout for B | `POST /api/v1/bookings/{{bookingB}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for B | `GET /api/v1/payments?booking_id={{bookingB}}` | user | 200 | 200 | ✅ |
| owner pays B by card | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner books a seat for C | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking C is held | `GET /api/v1/bookings/{{bookingC}}` | user | 200 | 200 | ✅ |
| owner starts checkout for C | `POST /api/v1/bookings/{{bookingC}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for C | `GET /api/v1/payments?booking_id={{bookingC}}` | user | 200 | 200 | ✅ |
| owner pays C by card | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner books a seat for D | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking D is held | `GET /api/v1/bookings/{{bookingD}}` | user | 200 | 200 | ✅ |
| owner starts checkout for D | `POST /api/v1/bookings/{{bookingD}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for D | `GET /api/v1/payments?booking_id={{bookingD}}` | user | 200 | 200 | ✅ |
| owner pays D by card | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner books a seat for E | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking E is held | `GET /api/v1/bookings/{{bookingE}}` | user | 200 | 200 | ✅ |
| owner starts checkout for E | `POST /api/v1/bookings/{{bookingE}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for E | `GET /api/v1/payments?booking_id={{bookingE}}` | user | 200 | 200 | ✅ |
| owner pays E by card | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner cancels booking C | `POST /api/v1/bookings/{{bookingC}}/cancel` | user | 200 | 200 | ✅ |
| the attempt of C is cancelled | `GET /api/v1/payments/{{paymentC}}` | user | 200 | 200 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-t9-f2702d99@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "email": "e2e-t9-f2702d99@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t9-f2702d99@example.com",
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
    "name": "T9 webhooks f2702d99",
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
      "id": "b99fddb1-4241-411c-908a-9645684a320e",
      "name": "T9 webhooks f2702d99",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T11:57:51.508103128Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 6
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/b99fddb1-4241-411c-908a-9645684a320e/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "992b2109-7bcd-4ba0-8a31-69f486ba6a15",
        "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "2e20281b-54e4-470b-8960-8d8583d37b5b",
        "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "d9b4bd4f-a041-48c7-b7c9-9f4b73fbb0cb",
        "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "5ec3ea3b-4602-4449-9258-279c48d31888",
        "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
        "section": "A",
        "row": "1",
        "number": "4",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "14dd39b6-f35b-4e69-8dd0-3c1ad01f2561",
        "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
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

<details>
<summary>owner books a seat for A: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "992b2109-7bcd-4ba0-8a31-69f486ba6a15"
    ]
  },
  "response": {
    "id": "d9a5f651-b8db-4dd0-9e40-0a55081895db",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "992b2109-7bcd-4ba0-8a31-69f486ba6a15"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:57:51.572006295Z",
    "updated_at": "2026-12-22T11:57:51.572006295Z"
  }
}
```

</details>

<details>
<summary>booking A is held: GET /api/v1/bookings/d9a5f651-b8db-4dd0-9e40-0a55081895db → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d9a5f651-b8db-4dd0-9e40-0a55081895db",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "992b2109-7bcd-4ba0-8a31-69f486ba6a15"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:57:52.563650Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:51.572006Z",
    "updated_at": "2026-12-22T11:57:52.563650Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for A: POST /api/v1/bookings/d9a5f651-b8db-4dd0-9e40-0a55081895db/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "d9a5f651-b8db-4dd0-9e40-0a55081895db",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "992b2109-7bcd-4ba0-8a31-69f486ba6a15"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:57:52.563650Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:51.572006Z",
    "updated_at": "2026-12-22T11:57:53.612188087Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for A: GET /api/v1/payments?booking_id=d9a5f651-b8db-4dd0-9e40-0a55081895db → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "8f2ceb3a-350e-4c8b-8793-7dbaf638a62b",
        "booking_id": "d9a5f651-b8db-4dd0-9e40-0a55081895db",
        "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T12:57:52.56365Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:57:54.074117Z",
        "updated_at": "2026-12-22T11:57:54.074117Z"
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
<summary>owner pays A by vnpay: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "d9a5f651-b8db-4dd0-9e40-0a55081895db",
    "method": "vnpay"
  },
  "response": {
    "id": "8f2ceb3a-350e-4c8b-8793-7dbaf638a62b",
    "booking_id": "d9a5f651-b8db-4dd0-9e40-0a55081895db",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T12:57:52.56365Z",
    "session_expires_at": "2026-12-22T12:57:52.56365Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/8f2ceb3a-350e-4c8b-8793-7dbaf638a62b",
    "created_at": "2026-12-22T11:57:54.074117Z",
    "updated_at": "2026-12-22T11:57:55.661585672Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for B: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "2e20281b-54e4-470b-8960-8d8583d37b5b"
    ]
  },
  "response": {
    "id": "1f3556b9-9238-423a-b767-0325c8261ba8",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "2e20281b-54e4-470b-8960-8d8583d37b5b"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:57:55.670992088Z",
    "updated_at": "2026-12-22T11:57:55.670992088Z"
  }
}
```

</details>

<details>
<summary>booking B is held: GET /api/v1/bookings/1f3556b9-9238-423a-b767-0325c8261ba8 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "1f3556b9-9238-423a-b767-0325c8261ba8",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "2e20281b-54e4-470b-8960-8d8583d37b5b"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:57:56.586456Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:55.670992Z",
    "updated_at": "2026-12-22T11:57:56.586456Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for B: POST /api/v1/bookings/1f3556b9-9238-423a-b767-0325c8261ba8/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "1f3556b9-9238-423a-b767-0325c8261ba8",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "2e20281b-54e4-470b-8960-8d8583d37b5b"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:57:56.586456Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:55.670992Z",
    "updated_at": "2026-12-22T11:57:57.712135464Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for B: GET /api/v1/payments?booking_id=1f3556b9-9238-423a-b767-0325c8261ba8 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "7cd4f1de-4f45-40be-8c8f-76872472b4e7",
        "booking_id": "1f3556b9-9238-423a-b767-0325c8261ba8",
        "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T12:57:56.586456Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:57:58.095977Z",
        "updated_at": "2026-12-22T11:57:58.095977Z"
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
    "booking_id": "1f3556b9-9238-423a-b767-0325c8261ba8",
    "method": "card"
  },
  "response": {
    "id": "7cd4f1de-4f45-40be-8c8f-76872472b4e7",
    "booking_id": "1f3556b9-9238-423a-b767-0325c8261ba8",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T12:57:56.586456Z",
    "session_expires_at": "2026-12-22T12:57:56.586456Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/7cd4f1de-4f45-40be-8c8f-76872472b4e7",
    "created_at": "2026-12-22T11:57:58.095977Z",
    "updated_at": "2026-12-22T11:57:59.745614799Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for C: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "d9b4bd4f-a041-48c7-b7c9-9f4b73fbb0cb"
    ]
  },
  "response": {
    "id": "2682d86b-b480-44d7-a1c1-d8e1e12e2325",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "d9b4bd4f-a041-48c7-b7c9-9f4b73fbb0cb"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:57:59.754866215Z",
    "updated_at": "2026-12-22T11:57:59.754866215Z"
  }
}
```

</details>

<details>
<summary>booking C is held: GET /api/v1/bookings/2682d86b-b480-44d7-a1c1-d8e1e12e2325 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "2682d86b-b480-44d7-a1c1-d8e1e12e2325",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "d9b4bd4f-a041-48c7-b7c9-9f4b73fbb0cb"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:58:00.603461Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:59.754866Z",
    "updated_at": "2026-12-22T11:58:00.603461Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for C: POST /api/v1/bookings/2682d86b-b480-44d7-a1c1-d8e1e12e2325/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "2682d86b-b480-44d7-a1c1-d8e1e12e2325",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "d9b4bd4f-a041-48c7-b7c9-9f4b73fbb0cb"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:58:00.603461Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:59.754866Z",
    "updated_at": "2026-12-22T11:58:01.790402591Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for C: GET /api/v1/payments?booking_id=2682d86b-b480-44d7-a1c1-d8e1e12e2325 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "da9875ef-74f4-4101-be41-839041b9dfd8",
        "booking_id": "2682d86b-b480-44d7-a1c1-d8e1e12e2325",
        "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T12:58:00.603461Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:58:02.115909Z",
        "updated_at": "2026-12-22T11:58:02.115909Z"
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
    "booking_id": "2682d86b-b480-44d7-a1c1-d8e1e12e2325",
    "method": "card"
  },
  "response": {
    "id": "da9875ef-74f4-4101-be41-839041b9dfd8",
    "booking_id": "2682d86b-b480-44d7-a1c1-d8e1e12e2325",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T12:58:00.603461Z",
    "session_expires_at": "2026-12-22T12:58:00.603461Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/da9875ef-74f4-4101-be41-839041b9dfd8",
    "created_at": "2026-12-22T11:58:02.115909Z",
    "updated_at": "2026-12-22T11:58:03.826661009Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for D: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "5ec3ea3b-4602-4449-9258-279c48d31888"
    ]
  },
  "response": {
    "id": "fdf1dc0e-c5eb-402a-87f1-3472ef34645b",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "5ec3ea3b-4602-4449-9258-279c48d31888"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:58:03.835741092Z",
    "updated_at": "2026-12-22T11:58:03.835741092Z"
  }
}
```

</details>

<details>
<summary>booking D is held: GET /api/v1/bookings/fdf1dc0e-c5eb-402a-87f1-3472ef34645b → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "fdf1dc0e-c5eb-402a-87f1-3472ef34645b",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "5ec3ea3b-4602-4449-9258-279c48d31888"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:58:04.613519Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:58:03.835741Z",
    "updated_at": "2026-12-22T11:58:04.613519Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for D: POST /api/v1/bookings/fdf1dc0e-c5eb-402a-87f1-3472ef34645b/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "fdf1dc0e-c5eb-402a-87f1-3472ef34645b",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "5ec3ea3b-4602-4449-9258-279c48d31888"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:58:04.613519Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:58:03.835741Z",
    "updated_at": "2026-12-22T11:58:05.885657968Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for D: GET /api/v1/payments?booking_id=fdf1dc0e-c5eb-402a-87f1-3472ef34645b → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "d394d02b-8ca9-457d-bd47-72ff212e2193",
        "booking_id": "fdf1dc0e-c5eb-402a-87f1-3472ef34645b",
        "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T12:58:04.613519Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:58:06.122798Z",
        "updated_at": "2026-12-22T11:58:06.122798Z"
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
<summary>owner pays D by card: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "fdf1dc0e-c5eb-402a-87f1-3472ef34645b",
    "method": "card"
  },
  "response": {
    "id": "d394d02b-8ca9-457d-bd47-72ff212e2193",
    "booking_id": "fdf1dc0e-c5eb-402a-87f1-3472ef34645b",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T12:58:04.613519Z",
    "session_expires_at": "2026-12-22T12:58:04.613519Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/d394d02b-8ca9-457d-bd47-72ff212e2193",
    "created_at": "2026-12-22T11:58:06.122798Z",
    "updated_at": "2026-12-22T11:58:07.936674344Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for E: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "14dd39b6-f35b-4e69-8dd0-3c1ad01f2561"
    ]
  },
  "response": {
    "id": "f6175095-fe82-444d-ab01-7e8de645ea18",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "14dd39b6-f35b-4e69-8dd0-3c1ad01f2561"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:58:07.945642136Z",
    "updated_at": "2026-12-22T11:58:07.945642136Z"
  }
}
```

</details>

<details>
<summary>booking E is held: GET /api/v1/bookings/f6175095-fe82-444d-ab01-7e8de645ea18 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "f6175095-fe82-444d-ab01-7e8de645ea18",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "14dd39b6-f35b-4e69-8dd0-3c1ad01f2561"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:58:08.629323Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:58:07.945642Z",
    "updated_at": "2026-12-22T11:58:08.629323Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for E: POST /api/v1/bookings/f6175095-fe82-444d-ab01-7e8de645ea18/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "f6175095-fe82-444d-ab01-7e8de645ea18",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "14dd39b6-f35b-4e69-8dd0-3c1ad01f2561"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:58:08.629323Z",
    "hold_seconds_remaining": 3598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:58:07.945642Z",
    "updated_at": "2026-12-22T11:58:10.002596720Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for E: GET /api/v1/payments?booking_id=f6175095-fe82-444d-ab01-7e8de645ea18 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "0022a8d3-ea29-4852-8db7-e0bed2e29515",
        "booking_id": "f6175095-fe82-444d-ab01-7e8de645ea18",
        "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T12:58:08.629323Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:58:10.140897Z",
        "updated_at": "2026-12-22T11:58:10.140897Z"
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
<summary>owner pays E by card: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "f6175095-fe82-444d-ab01-7e8de645ea18",
    "method": "card"
  },
  "response": {
    "id": "0022a8d3-ea29-4852-8db7-e0bed2e29515",
    "booking_id": "f6175095-fe82-444d-ab01-7e8de645ea18",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T12:58:08.629323Z",
    "session_expires_at": "2026-12-22T12:58:08.629323Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/0022a8d3-ea29-4852-8db7-e0bed2e29515",
    "created_at": "2026-12-22T11:58:10.140897Z",
    "updated_at": "2026-12-22T11:58:12.06401468Z"
  }
}
```

</details>

<details>
<summary>owner cancels booking C: POST /api/v1/bookings/2682d86b-b480-44d7-a1c1-d8e1e12e2325/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "2682d86b-b480-44d7-a1c1-d8e1e12e2325",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "d9b4bd4f-a041-48c7-b7c9-9f4b73fbb0cb"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:59.754866Z",
    "updated_at": "2026-12-22T11:58:12.078455263Z"
  }
}
```

</details>

<details>
<summary>the attempt of C is cancelled: GET /api/v1/payments/da9875ef-74f4-4101-be41-839041b9dfd8 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "da9875ef-74f4-4101-be41-839041b9dfd8",
    "booking_id": "2682d86b-b480-44d7-a1c1-d8e1e12e2325",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "cancelled",
    "attempt": 1,
    "failure_reason": "booking_cancelled",
    "hold_expires_at": "2026-12-22T12:58:00.603461Z",
    "session_expires_at": "2026-12-22T12:58:00.603461Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:58:02.115909Z",
    "updated_at": "2026-12-22T11:58:12.648179Z"
  }
}
```

</details>

# T9 stub webhook (stub mode)

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| stub webhook with a wrong signature is refused | `POST /api/v1/payment-webhooks/stub` | anonymous | 400 | 400 | ✅ |
| the refused webhook left D pending | `GET /api/v1/payments/d394d02b-8ca9-457d-bd47-72ff212e2193` | user | 200 | 200 | ✅ |
| stub webhook settles D as succeeded | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| the same stub webhook again changes nothing | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| D is succeeded | `GET /api/v1/payments/d394d02b-8ca9-457d-bd47-72ff212e2193` | user | 200 | 200 | ✅ |
| booking D is confirmed | `GET /api/v1/bookings/fdf1dc0e-c5eb-402a-87f1-3472ef34645b` | user | 200 | 200 | ✅ |
| stub webhook fails E | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| booking E is still held | `GET /api/v1/bookings/f6175095-fe82-444d-ab01-7e8de645ea18` | user | 200 | 200 | ✅ |
| E is failed | `GET /api/v1/payments/0022a8d3-ea29-4852-8db7-e0bed2e29515` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t9-f2702d99@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>stub webhook with a wrong signature is refused: POST /api/v1/payment-webhooks/stub → 400</summary>

```json
{
  "request": {
    "payment_id": "d394d02b-8ca9-457d-bd47-72ff212e2193",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": {
    "error": "invalid webhook"
  }
}
```

</details>

<details>
<summary>the refused webhook left D pending: GET /api/v1/payments/d394d02b-8ca9-457d-bd47-72ff212e2193 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d394d02b-8ca9-457d-bd47-72ff212e2193",
    "booking_id": "fdf1dc0e-c5eb-402a-87f1-3472ef34645b",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T12:58:04.613519Z",
    "session_expires_at": "2026-12-22T12:58:04.613519Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:58:06.122798Z",
    "updated_at": "2026-12-22T11:58:07.937481Z"
  }
}
```

</details>

<details>
<summary>stub webhook settles D as succeeded: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "d394d02b-8ca9-457d-bd47-72ff212e2193",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>the same stub webhook again changes nothing: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "d394d02b-8ca9-457d-bd47-72ff212e2193",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>D is succeeded: GET /api/v1/payments/d394d02b-8ca9-457d-bd47-72ff212e2193 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d394d02b-8ca9-457d-bd47-72ff212e2193",
    "booking_id": "fdf1dc0e-c5eb-402a-87f1-3472ef34645b",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T12:58:04.613519Z",
    "session_expires_at": "2026-12-22T12:58:04.613519Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:58:06.122798Z",
    "updated_at": "2026-12-22T11:58:14.274563Z"
  }
}
```

</details>

<details>
<summary>booking D is confirmed: GET /api/v1/bookings/fdf1dc0e-c5eb-402a-87f1-3472ef34645b → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "fdf1dc0e-c5eb-402a-87f1-3472ef34645b",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "5ec3ea3b-4602-4449-9258-279c48d31888"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:58:03.835741Z",
    "updated_at": "2026-12-22T11:58:14.730573Z"
  }
}
```

</details>

<details>
<summary>stub webhook fails E: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "0022a8d3-ea29-4852-8db7-e0bed2e29515",
    "outcome": "fail",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>booking E is still held: GET /api/v1/bookings/f6175095-fe82-444d-ab01-7e8de645ea18 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "f6175095-fe82-444d-ab01-7e8de645ea18",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "14dd39b6-f35b-4e69-8dd0-3c1ad01f2561"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:58:08.629323Z",
    "hold_seconds_remaining": 3592,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:58:07.945642Z",
    "updated_at": "2026-12-22T11:58:10.002596Z"
  }
}
```

</details>

<details>
<summary>E is failed: GET /api/v1/payments/0022a8d3-ea29-4852-8db7-e0bed2e29515 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "0022a8d3-ea29-4852-8db7-e0bed2e29515",
    "booking_id": "f6175095-fe82-444d-ab01-7e8de645ea18",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "failed",
    "attempt": 1,
    "failure_reason": "provider_failed",
    "hold_expires_at": "2026-12-22T12:58:08.629323Z",
    "session_expires_at": "2026-12-22T12:58:08.629323Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:58:10.140897Z",
    "updated_at": "2026-12-22T11:58:16.326077Z"
  }
}
```

</details>

# T9 VNPay and Stripe webhooks (live mode with run-time secrets)

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| booking A is still held | `GET /api/v1/bookings/d9a5f651-b8db-4dd0-9e40-0a55081895db` | user | 200 | 200 | ✅ |
| booking B is still held | `GET /api/v1/bookings/1f3556b9-9238-423a-b767-0325c8261ba8` | user | 200 | 200 | ✅ |
| VNPay IPN with a bad signature answers 97 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=8f2ceb3a-350e-4c8b-8793-7dbaf638a62b&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| VNPay IPN for an unknown payment answers 01 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=00000000-0000-4000-8000-000000000001&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| VNPay IPN with a differing amount answers 04 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=8f2ceb3a-350e-4c8b-8793-7dbaf638a62b&vnp_Amount=499900&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| A is still pending | `GET /api/v1/payments/8f2ceb3a-350e-4c8b-8793-7dbaf638a62b` | user | 200 | 200 | ✅ |
| VNPay IPN settles A | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=8f2ceb3a-350e-4c8b-8793-7dbaf638a62b&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| VNPay IPN replay answers 02 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=8f2ceb3a-350e-4c8b-8793-7dbaf638a62b&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| A is succeeded | `GET /api/v1/payments/8f2ceb3a-350e-4c8b-8793-7dbaf638a62b` | user | 200 | 200 | ✅ |
| booking A is confirmed by the PaymentSucceeded consumer | `GET /api/v1/bookings/d9a5f651-b8db-4dd0-9e40-0a55081895db` | user | 200 | 200 | ✅ |
| Stripe webhook with a bad signature is refused | `POST /api/v1/payment-webhooks/stripe` | anonymous | 400 | 400 | ✅ |
| Stripe webhook with a differing amount is refused | `POST /api/v1/payment-webhooks/stripe` | anonymous | 400 | 400 | ✅ |
| B is still pending | `GET /api/v1/payments/7cd4f1de-4f45-40be-8c8f-76872472b4e7` | user | 200 | 200 | ✅ |
| Stripe webhook settles B | `POST /api/v1/payment-webhooks/stripe` | anonymous | 200 | 200 | ✅ |
| the same Stripe event again changes nothing | `POST /api/v1/payment-webhooks/stripe` | anonymous | 200 | 200 | ✅ |
| B is succeeded | `GET /api/v1/payments/7cd4f1de-4f45-40be-8c8f-76872472b4e7` | user | 200 | 200 | ✅ |
| booking B is confirmed | `GET /api/v1/bookings/1f3556b9-9238-423a-b767-0325c8261ba8` | user | 200 | 200 | ✅ |
| a late Stripe success arrives for the cancelled attempt C | `POST /api/v1/payment-webhooks/stripe` | anonymous | 200 | 200 | ✅ |
| C is succeeded and marked for refund | `GET /api/v1/payments/da9875ef-74f4-4101-be41-839041b9dfd8` | user | 200 | 200 | ✅ |
| booking C stays cancelled | `GET /api/v1/bookings/2682d86b-b480-44d7-a1c1-d8e1e12e2325` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t9-f2702d99@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>booking A is still held: GET /api/v1/bookings/d9a5f651-b8db-4dd0-9e40-0a55081895db → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d9a5f651-b8db-4dd0-9e40-0a55081895db",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "992b2109-7bcd-4ba0-8a31-69f486ba6a15"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:57:52.563650Z",
    "hold_seconds_remaining": 2997,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:51.572006Z",
    "updated_at": "2026-12-22T11:57:53.612188Z"
  }
}
```

</details>

<details>
<summary>booking B is still held: GET /api/v1/bookings/1f3556b9-9238-423a-b767-0325c8261ba8 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "1f3556b9-9238-423a-b767-0325c8261ba8",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "2e20281b-54e4-470b-8960-8d8583d37b5b"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T12:57:56.586456Z",
    "hold_seconds_remaining": 3001,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:55.670992Z",
    "updated_at": "2026-12-22T11:57:57.712135Z"
  }
}
```

</details>

<details>
<summary>VNPay IPN with a bad signature answers 97: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=8f2ceb3a-350e-4c8b-8793-7dbaf638a62b&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

```json
{
  "request": null,
  "response": {
    "RspCode": "97",
    "Message": "Invalid signature"
  }
}
```

</details>

<details>
<summary>VNPay IPN for an unknown payment answers 01: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=00000000-0000-4000-8000-000000000001&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

```json
{
  "request": null,
  "response": {
    "RspCode": "01",
    "Message": "Order not found"
  }
}
```

</details>

<details>
<summary>VNPay IPN with a differing amount answers 04: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=8f2ceb3a-350e-4c8b-8793-7dbaf638a62b&vnp_Amount=499900&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

```json
{
  "request": null,
  "response": {
    "RspCode": "04",
    "Message": "Invalid amount"
  }
}
```

</details>

<details>
<summary>A is still pending: GET /api/v1/payments/8f2ceb3a-350e-4c8b-8793-7dbaf638a62b → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "8f2ceb3a-350e-4c8b-8793-7dbaf638a62b",
    "booking_id": "d9a5f651-b8db-4dd0-9e40-0a55081895db",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T12:57:52.56365Z",
    "session_expires_at": "2026-12-22T12:57:52.56365Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:57:54.074117Z",
    "updated_at": "2026-12-22T11:57:55.664278Z"
  }
}
```

</details>

<details>
<summary>VNPay IPN settles A: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=8f2ceb3a-350e-4c8b-8793-7dbaf638a62b&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

```json
{
  "request": null,
  "response": {
    "RspCode": "00",
    "Message": "Confirm Success"
  }
}
```

</details>

<details>
<summary>VNPay IPN replay answers 02: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=8f2ceb3a-350e-4c8b-8793-7dbaf638a62b&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

```json
{
  "request": null,
  "response": {
    "RspCode": "02",
    "Message": "Order already confirmed"
  }
}
```

</details>

<details>
<summary>A is succeeded: GET /api/v1/payments/8f2ceb3a-350e-4c8b-8793-7dbaf638a62b → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "8f2ceb3a-350e-4c8b-8793-7dbaf638a62b",
    "booking_id": "d9a5f651-b8db-4dd0-9e40-0a55081895db",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T12:57:52.56365Z",
    "session_expires_at": "2026-12-22T12:57:52.56365Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:57:54.074117Z",
    "updated_at": "2026-12-22T12:07:55.072106Z"
  }
}
```

</details>

<details>
<summary>booking A is confirmed by the PaymentSucceeded consumer: GET /api/v1/bookings/d9a5f651-b8db-4dd0-9e40-0a55081895db → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d9a5f651-b8db-4dd0-9e40-0a55081895db",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "992b2109-7bcd-4ba0-8a31-69f486ba6a15"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:51.572006Z",
    "updated_at": "2026-12-22T12:07:55.343223Z"
  }
}
```

</details>

<details>
<summary>Stripe webhook with a bad signature is refused: POST /api/v1/payment-webhooks/stripe → 400</summary>

```json
{
  "request": {
    "id": "evt_bad_signature_f2702d99",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "7cd4f1de-4f45-40be-8c8f-76872472b4e7",
        "payment_status": "paid",
        "amount_total": 5000,
        "currency": "vnd"
      }
    }
  },
  "response": {
    "error": "invalid webhook"
  }
}
```

</details>

<details>
<summary>Stripe webhook with a differing amount is refused: POST /api/v1/payment-webhooks/stripe → 400</summary>

```json
{
  "request": {
    "id": "evt_bad_amount_f2702d99",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "7cd4f1de-4f45-40be-8c8f-76872472b4e7",
        "payment_status": "paid",
        "amount_total": 5001,
        "currency": "vnd"
      }
    }
  },
  "response": {
    "error": "invalid webhook"
  }
}
```

</details>

<details>
<summary>B is still pending: GET /api/v1/payments/7cd4f1de-4f45-40be-8c8f-76872472b4e7 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "7cd4f1de-4f45-40be-8c8f-76872472b4e7",
    "booking_id": "1f3556b9-9238-423a-b767-0325c8261ba8",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T12:57:56.586456Z",
    "session_expires_at": "2026-12-22T12:57:56.586456Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:57:58.095977Z",
    "updated_at": "2026-12-22T11:57:59.747523Z"
  }
}
```

</details>

<details>
<summary>Stripe webhook settles B: POST /api/v1/payment-webhooks/stripe → 200</summary>

```json
{
  "request": {
    "id": "evt_settle_b_f2702d99",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "7cd4f1de-4f45-40be-8c8f-76872472b4e7",
        "payment_status": "paid",
        "amount_total": 5000,
        "currency": "vnd"
      }
    }
  },
  "response": {
    "received": true
  }
}
```

</details>

<details>
<summary>the same Stripe event again changes nothing: POST /api/v1/payment-webhooks/stripe → 200</summary>

```json
{
  "request": {
    "id": "evt_settle_b_f2702d99",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "7cd4f1de-4f45-40be-8c8f-76872472b4e7",
        "payment_status": "paid",
        "amount_total": 5000,
        "currency": "vnd"
      }
    }
  },
  "response": {
    "received": true
  }
}
```

</details>

<details>
<summary>B is succeeded: GET /api/v1/payments/7cd4f1de-4f45-40be-8c8f-76872472b4e7 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "7cd4f1de-4f45-40be-8c8f-76872472b4e7",
    "booking_id": "1f3556b9-9238-423a-b767-0325c8261ba8",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T12:57:56.586456Z",
    "session_expires_at": "2026-12-22T12:57:56.586456Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:57:58.095977Z",
    "updated_at": "2026-12-22T12:07:57.157899Z"
  }
}
```

</details>

<details>
<summary>booking B is confirmed: GET /api/v1/bookings/1f3556b9-9238-423a-b767-0325c8261ba8 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "1f3556b9-9238-423a-b767-0325c8261ba8",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "2e20281b-54e4-470b-8960-8d8583d37b5b"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:55.670992Z",
    "updated_at": "2026-12-22T12:07:57.847716Z"
  }
}
```

</details>

<details>
<summary>a late Stripe success arrives for the cancelled attempt C: POST /api/v1/payment-webhooks/stripe → 200</summary>

```json
{
  "request": {
    "id": "evt_late_c_f2702d99",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "da9875ef-74f4-4101-be41-839041b9dfd8",
        "payment_status": "paid",
        "amount_total": 5000,
        "currency": "vnd"
      }
    }
  },
  "response": {
    "received": true
  }
}
```

</details>

<details>
<summary>C is succeeded and marked for refund: GET /api/v1/payments/da9875ef-74f4-4101-be41-839041b9dfd8 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "da9875ef-74f4-4101-be41-839041b9dfd8",
    "booking_id": "2682d86b-b480-44d7-a1c1-d8e1e12e2325",
    "ticketed_event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "failure_reason": "booking_cancelled",
    "hold_expires_at": "2026-12-22T12:58:00.603461Z",
    "session_expires_at": "2026-12-22T12:58:00.603461Z",
    "refund_status": "pending",
    "created_at": "2026-12-22T11:58:02.115909Z",
    "updated_at": "2026-12-22T12:07:59.216334Z"
  }
}
```

</details>

<details>
<summary>booking C stays cancelled: GET /api/v1/bookings/2682d86b-b480-44d7-a1c1-d8e1e12e2325 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "2682d86b-b480-44d7-a1c1-d8e1e12e2325",
    "user_id": "abe1f4d8-7b26-41dd-9699-6124b17bd79d",
    "event_id": "b99fddb1-4241-411c-908a-9645684a320e",
    "seat_ids": [
      "d9b4bd4f-a041-48c7-b7c9-9f4b73fbb0cb"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:57:59.754866Z",
    "updated_at": "2026-12-22T11:58:12.078455Z"
  }
}
```

</details>

## How this was run

Environment: `ticket-env.py up 550-booking-payments-t9 --services payment,booking,user,event` with `PAYMENTS_ENABLED=true`, `PAYMENT_PROVIDER_MODE=stub` and a run-time `PAYMENT_STUB_SECRET` for the first two scenarios, then the same `up` with `PAYMENT_PROVIDER_MODE=live`, `VNPAY_TMN_CODE`, and run-time `VNPAY_HASH_SECRET`, `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` for the third. Payments are created in stub mode, whose rows the live service then settles. The environment is brought up from scratch (`--fresh`) with a one-hour hold (`BOOKING_HOLD_TIMEOUT=3600`) and a one-hour reaper interval, so the holds outlast the stack restart into live mode; the live scenario still starts by checking that bookings A and B are held.

[`run.sh`](run.sh) runs everything and calls [`gen.py`](gen.py), which writes each scenario from the payment ids of the earlier steps and signs with the secrets `run.sh` generated with `openssl rand`. No secret or signature is committed, signature fields and the `vnp_SecureHash` query value are redacted in this report, and the generated scenario files are not committed because they carry those run-time signatures. `scripts/evidence.py` gained `headers`, `form`, `no_redirect` and the `EVIDENCE_UID` variable for this.
