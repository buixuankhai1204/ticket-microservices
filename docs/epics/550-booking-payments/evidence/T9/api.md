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
    "email": "e2e-t9-e3db59e1@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "email": "e2e-t9-e3db59e1@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t9-e3db59e1@example.com",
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
    "name": "T9 webhooks e3db59e1",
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
      "id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
      "name": "T9 webhooks e3db59e1",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T11:27:59.635793299Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 6
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/7aee015e-6198-4d00-93b4-a7aa4a18b24e/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "f35e5899-01cc-42db-a634-017f3ed27810",
        "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "1d46b2fa-1d3c-4d16-9981-b1e3927e5ac6",
        "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "37f8d836-6f29-45ac-b4e5-b6286d12a09e",
        "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "3053d914-7b40-43ab-9ffe-9db82b243580",
        "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
        "section": "A",
        "row": "1",
        "number": "4",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "40f5ca68-1487-4ca1-a5d1-fc14fe87b1bd",
        "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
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
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "f35e5899-01cc-42db-a634-017f3ed27810"
    ]
  },
  "response": {
    "id": "82017a6f-7a2e-4d87-b985-4f08bf2bcb28",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "f35e5899-01cc-42db-a634-017f3ed27810"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:28:13.963373541Z",
    "updated_at": "2026-12-22T11:28:13.963373541Z"
  }
}
```

</details>

<details>
<summary>booking A is held: GET /api/v1/bookings/82017a6f-7a2e-4d87-b985-4f08bf2bcb28 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "82017a6f-7a2e-4d87-b985-4f08bf2bcb28",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "f35e5899-01cc-42db-a634-017f3ed27810"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:38:14.940448Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:13.963373Z",
    "updated_at": "2026-12-22T11:28:14.940448Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for A: POST /api/v1/bookings/82017a6f-7a2e-4d87-b985-4f08bf2bcb28/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "82017a6f-7a2e-4d87-b985-4f08bf2bcb28",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "f35e5899-01cc-42db-a634-017f3ed27810"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:38:14.940448Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:13.963373Z",
    "updated_at": "2026-12-22T11:28:16.008071501Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for A: GET /api/v1/payments?booking_id=82017a6f-7a2e-4d87-b985-4f08bf2bcb28 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "b63edd3a-acf4-4186-a081-e22937a47daa",
        "booking_id": "82017a6f-7a2e-4d87-b985-4f08bf2bcb28",
        "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T11:38:14.940448Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:28:16.485439Z",
        "updated_at": "2026-12-22T11:28:16.485439Z"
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
    "booking_id": "82017a6f-7a2e-4d87-b985-4f08bf2bcb28",
    "method": "vnpay"
  },
  "response": {
    "id": "b63edd3a-acf4-4186-a081-e22937a47daa",
    "booking_id": "82017a6f-7a2e-4d87-b985-4f08bf2bcb28",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:14.940448Z",
    "session_expires_at": "2026-12-22T11:38:14.940448Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/b63edd3a-acf4-4186-a081-e22937a47daa",
    "created_at": "2026-12-22T11:28:16.485439Z",
    "updated_at": "2026-12-22T11:28:18.067840085Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for B: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "1d46b2fa-1d3c-4d16-9981-b1e3927e5ac6"
    ]
  },
  "response": {
    "id": "9a55d366-0aaf-4c37-b5ca-bd1bc7393f86",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "1d46b2fa-1d3c-4d16-9981-b1e3927e5ac6"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:28:18.083386293Z",
    "updated_at": "2026-12-22T11:28:18.083386293Z"
  }
}
```

</details>

<details>
<summary>booking B is held: GET /api/v1/bookings/9a55d366-0aaf-4c37-b5ca-bd1bc7393f86 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "9a55d366-0aaf-4c37-b5ca-bd1bc7393f86",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "1d46b2fa-1d3c-4d16-9981-b1e3927e5ac6"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:38:18.959956Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:18.083386Z",
    "updated_at": "2026-12-22T11:28:18.959956Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for B: POST /api/v1/bookings/9a55d366-0aaf-4c37-b5ca-bd1bc7393f86/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "9a55d366-0aaf-4c37-b5ca-bd1bc7393f86",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "1d46b2fa-1d3c-4d16-9981-b1e3927e5ac6"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:38:18.959956Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:18.083386Z",
    "updated_at": "2026-12-22T11:28:20.131162294Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for B: GET /api/v1/payments?booking_id=9a55d366-0aaf-4c37-b5ca-bd1bc7393f86 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "f856da4d-0d09-4fbc-b6ca-f2b258c3925b",
        "booking_id": "9a55d366-0aaf-4c37-b5ca-bd1bc7393f86",
        "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T11:38:18.959956Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:28:21.006384Z",
        "updated_at": "2026-12-22T11:28:21.006384Z"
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
    "booking_id": "9a55d366-0aaf-4c37-b5ca-bd1bc7393f86",
    "method": "card"
  },
  "response": {
    "id": "f856da4d-0d09-4fbc-b6ca-f2b258c3925b",
    "booking_id": "9a55d366-0aaf-4c37-b5ca-bd1bc7393f86",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:18.959956Z",
    "session_expires_at": "2026-12-22T11:38:18.959956Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/f856da4d-0d09-4fbc-b6ca-f2b258c3925b",
    "created_at": "2026-12-22T11:28:21.006384Z",
    "updated_at": "2026-12-22T11:28:22.178338045Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for C: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "37f8d836-6f29-45ac-b4e5-b6286d12a09e"
    ]
  },
  "response": {
    "id": "97456a1d-5531-4bb8-b6ef-58cd43d24899",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "37f8d836-6f29-45ac-b4e5-b6286d12a09e"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:28:22.187536087Z",
    "updated_at": "2026-12-22T11:28:22.187536087Z"
  }
}
```

</details>

<details>
<summary>booking C is held: GET /api/v1/bookings/97456a1d-5531-4bb8-b6ef-58cd43d24899 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "97456a1d-5531-4bb8-b6ef-58cd43d24899",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "37f8d836-6f29-45ac-b4e5-b6286d12a09e"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:38:23.974287Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:22.187536Z",
    "updated_at": "2026-12-22T11:28:23.974287Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for C: POST /api/v1/bookings/97456a1d-5531-4bb8-b6ef-58cd43d24899/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "97456a1d-5531-4bb8-b6ef-58cd43d24899",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "37f8d836-6f29-45ac-b4e5-b6286d12a09e"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:38:23.974287Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:22.187536Z",
    "updated_at": "2026-12-22T11:28:24.220057713Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for C: GET /api/v1/payments?booking_id=97456a1d-5531-4bb8-b6ef-58cd43d24899 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "141d5310-dd98-449c-b736-229e1d5a454d",
        "booking_id": "97456a1d-5531-4bb8-b6ef-58cd43d24899",
        "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T11:38:23.974287Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:28:25.022216Z",
        "updated_at": "2026-12-22T11:28:25.022216Z"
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
    "booking_id": "97456a1d-5531-4bb8-b6ef-58cd43d24899",
    "method": "card"
  },
  "response": {
    "id": "141d5310-dd98-449c-b736-229e1d5a454d",
    "booking_id": "97456a1d-5531-4bb8-b6ef-58cd43d24899",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:23.974287Z",
    "session_expires_at": "2026-12-22T11:38:23.974287Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/141d5310-dd98-449c-b736-229e1d5a454d",
    "created_at": "2026-12-22T11:28:25.022216Z",
    "updated_at": "2026-12-22T11:28:26.25524663Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for D: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "3053d914-7b40-43ab-9ffe-9db82b243580"
    ]
  },
  "response": {
    "id": "5754d9b5-43f1-4010-aee3-76fbc2874d6e",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "3053d914-7b40-43ab-9ffe-9db82b243580"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:28:26.263600589Z",
    "updated_at": "2026-12-22T11:28:26.263600589Z"
  }
}
```

</details>

<details>
<summary>booking D is held: GET /api/v1/bookings/5754d9b5-43f1-4010-aee3-76fbc2874d6e → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "5754d9b5-43f1-4010-aee3-76fbc2874d6e",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "3053d914-7b40-43ab-9ffe-9db82b243580"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:38:27.483999Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:26.263600Z",
    "updated_at": "2026-12-22T11:28:27.483999Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for D: POST /api/v1/bookings/5754d9b5-43f1-4010-aee3-76fbc2874d6e/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "5754d9b5-43f1-4010-aee3-76fbc2874d6e",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "3053d914-7b40-43ab-9ffe-9db82b243580"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:38:27.483999Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:26.263600Z",
    "updated_at": "2026-12-22T11:28:28.318001965Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for D: GET /api/v1/payments?booking_id=5754d9b5-43f1-4010-aee3-76fbc2874d6e → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "c5873055-1f03-408c-9dbb-0838ddcfe69f",
        "booking_id": "5754d9b5-43f1-4010-aee3-76fbc2874d6e",
        "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T11:38:27.483999Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:28:29.035784Z",
        "updated_at": "2026-12-22T11:28:29.035784Z"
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
    "booking_id": "5754d9b5-43f1-4010-aee3-76fbc2874d6e",
    "method": "card"
  },
  "response": {
    "id": "c5873055-1f03-408c-9dbb-0838ddcfe69f",
    "booking_id": "5754d9b5-43f1-4010-aee3-76fbc2874d6e",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:27.483999Z",
    "session_expires_at": "2026-12-22T11:38:27.483999Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/c5873055-1f03-408c-9dbb-0838ddcfe69f",
    "created_at": "2026-12-22T11:28:29.035784Z",
    "updated_at": "2026-12-22T11:28:30.378296466Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for E: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "40f5ca68-1487-4ca1-a5d1-fc14fe87b1bd"
    ]
  },
  "response": {
    "id": "358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "40f5ca68-1487-4ca1-a5d1-fc14fe87b1bd"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:28:30.393506549Z",
    "updated_at": "2026-12-22T11:28:30.393506549Z"
  }
}
```

</details>

<details>
<summary>booking E is held: GET /api/v1/bookings/358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "40f5ca68-1487-4ca1-a5d1-fc14fe87b1bd"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:38:31.510178Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:30.393506Z",
    "updated_at": "2026-12-22T11:28:31.510178Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for E: POST /api/v1/bookings/358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "40f5ca68-1487-4ca1-a5d1-fc14fe87b1bd"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:38:31.510178Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:30.393506Z",
    "updated_at": "2026-12-22T11:28:32.425385425Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for E: GET /api/v1/payments?booking_id=358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "d9922ba9-8e9a-42a4-8988-2e7930f1edc6",
        "booking_id": "358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd",
        "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T11:38:31.510178Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:28:33.053797Z",
        "updated_at": "2026-12-22T11:28:33.053797Z"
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
    "booking_id": "358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd",
    "method": "card"
  },
  "response": {
    "id": "d9922ba9-8e9a-42a4-8988-2e7930f1edc6",
    "booking_id": "358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:31.510178Z",
    "session_expires_at": "2026-12-22T11:38:31.510178Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/d9922ba9-8e9a-42a4-8988-2e7930f1edc6",
    "created_at": "2026-12-22T11:28:33.053797Z",
    "updated_at": "2026-12-22T11:28:34.456815134Z"
  }
}
```

</details>

<details>
<summary>owner cancels booking C: POST /api/v1/bookings/97456a1d-5531-4bb8-b6ef-58cd43d24899/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "97456a1d-5531-4bb8-b6ef-58cd43d24899",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "37f8d836-6f29-45ac-b4e5-b6286d12a09e"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:22.187536Z",
    "updated_at": "2026-12-22T11:28:34.464889593Z"
  }
}
```

</details>

<details>
<summary>the attempt of C is cancelled: GET /api/v1/payments/141d5310-dd98-449c-b736-229e1d5a454d → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "141d5310-dd98-449c-b736-229e1d5a454d",
    "booking_id": "97456a1d-5531-4bb8-b6ef-58cd43d24899",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "cancelled",
    "attempt": 1,
    "failure_reason": "booking_cancelled",
    "hold_expires_at": "2026-12-22T11:38:23.974287Z",
    "session_expires_at": "2026-12-22T11:38:23.974287Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:28:25.022216Z",
    "updated_at": "2026-12-22T11:28:35.061529Z"
  }
}
```

</details>

# T9 stub webhook (stub mode)

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| stub webhook with a wrong signature is refused | `POST /api/v1/payment-webhooks/stub` | anonymous | 400 | 400 | ✅ |
| the refused webhook left D pending | `GET /api/v1/payments/c5873055-1f03-408c-9dbb-0838ddcfe69f` | user | 200 | 200 | ✅ |
| stub webhook settles D as succeeded | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| the same stub webhook again changes nothing | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| D is succeeded | `GET /api/v1/payments/c5873055-1f03-408c-9dbb-0838ddcfe69f` | user | 200 | 200 | ✅ |
| booking D is confirmed | `GET /api/v1/bookings/5754d9b5-43f1-4010-aee3-76fbc2874d6e` | user | 200 | 200 | ✅ |
| stub webhook fails E | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| booking E is still held | `GET /api/v1/bookings/358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd` | user | 200 | 200 | ✅ |
| E is failed | `GET /api/v1/payments/d9922ba9-8e9a-42a4-8988-2e7930f1edc6` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t9-e3db59e1@example.com",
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
    "payment_id": "c5873055-1f03-408c-9dbb-0838ddcfe69f",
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
<summary>the refused webhook left D pending: GET /api/v1/payments/c5873055-1f03-408c-9dbb-0838ddcfe69f → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c5873055-1f03-408c-9dbb-0838ddcfe69f",
    "booking_id": "5754d9b5-43f1-4010-aee3-76fbc2874d6e",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:27.483999Z",
    "session_expires_at": "2026-12-22T11:38:27.483999Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:28:29.035784Z",
    "updated_at": "2026-12-22T11:28:30.380389Z"
  }
}
```

</details>

<details>
<summary>stub webhook settles D as succeeded: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "c5873055-1f03-408c-9dbb-0838ddcfe69f",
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
    "payment_id": "c5873055-1f03-408c-9dbb-0838ddcfe69f",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>D is succeeded: GET /api/v1/payments/c5873055-1f03-408c-9dbb-0838ddcfe69f → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c5873055-1f03-408c-9dbb-0838ddcfe69f",
    "booking_id": "5754d9b5-43f1-4010-aee3-76fbc2874d6e",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:27.483999Z",
    "session_expires_at": "2026-12-22T11:38:27.483999Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:28:29.035784Z",
    "updated_at": "2026-12-22T11:28:36.651958Z"
  }
}
```

</details>

<details>
<summary>booking D is confirmed: GET /api/v1/bookings/5754d9b5-43f1-4010-aee3-76fbc2874d6e → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "5754d9b5-43f1-4010-aee3-76fbc2874d6e",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "3053d914-7b40-43ab-9ffe-9db82b243580"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:26.263600Z",
    "updated_at": "2026-12-22T11:28:37.033257Z"
  }
}
```

</details>

<details>
<summary>stub webhook fails E: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "d9922ba9-8e9a-42a4-8988-2e7930f1edc6",
    "outcome": "fail",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>booking E is still held: GET /api/v1/bookings/358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "40f5ca68-1487-4ca1-a5d1-fc14fe87b1bd"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:38:31.510178Z",
    "hold_seconds_remaining": 592,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:30.393506Z",
    "updated_at": "2026-12-22T11:28:32.425385Z"
  }
}
```

</details>

<details>
<summary>E is failed: GET /api/v1/payments/d9922ba9-8e9a-42a4-8988-2e7930f1edc6 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d9922ba9-8e9a-42a4-8988-2e7930f1edc6",
    "booking_id": "358ecbdf-c3bb-4671-9f6a-bfa9c12c85dd",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "failed",
    "attempt": 1,
    "failure_reason": "provider_failed",
    "hold_expires_at": "2026-12-22T11:38:31.510178Z",
    "session_expires_at": "2026-12-22T11:38:31.510178Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:28:33.053797Z",
    "updated_at": "2026-12-22T11:28:38.700496Z"
  }
}
```

</details>

# T9 VNPay and Stripe webhooks (live mode with run-time secrets)

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| VNPay IPN with a bad signature answers 97 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=b63edd3a-acf4-4186-a081-e22937a47daa&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| VNPay IPN for an unknown payment answers 01 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=00000000-0000-4000-8000-000000000001&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| VNPay IPN with a differing amount answers 04 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=b63edd3a-acf4-4186-a081-e22937a47daa&vnp_Amount=499900&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| A is still pending | `GET /api/v1/payments/b63edd3a-acf4-4186-a081-e22937a47daa` | user | 200 | 200 | ✅ |
| VNPay IPN settles A | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=b63edd3a-acf4-4186-a081-e22937a47daa&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| VNPay IPN replay answers 02 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=b63edd3a-acf4-4186-a081-e22937a47daa&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| A is succeeded | `GET /api/v1/payments/b63edd3a-acf4-4186-a081-e22937a47daa` | user | 200 | 200 | ✅ |
| booking A is confirmed by the PaymentSucceeded consumer | `GET /api/v1/bookings/82017a6f-7a2e-4d87-b985-4f08bf2bcb28` | user | 200 | 200 | ✅ |
| Stripe webhook with a bad signature is refused | `POST /api/v1/payment-webhooks/stripe` | anonymous | 400 | 400 | ✅ |
| Stripe webhook with a differing amount is refused | `POST /api/v1/payment-webhooks/stripe` | anonymous | 400 | 400 | ✅ |
| B is still pending | `GET /api/v1/payments/f856da4d-0d09-4fbc-b6ca-f2b258c3925b` | user | 200 | 200 | ✅ |
| Stripe webhook settles B | `POST /api/v1/payment-webhooks/stripe` | anonymous | 200 | 200 | ✅ |
| the same Stripe event again changes nothing | `POST /api/v1/payment-webhooks/stripe` | anonymous | 200 | 200 | ✅ |
| B is succeeded | `GET /api/v1/payments/f856da4d-0d09-4fbc-b6ca-f2b258c3925b` | user | 200 | 200 | ✅ |
| booking B is confirmed | `GET /api/v1/bookings/9a55d366-0aaf-4c37-b5ca-bd1bc7393f86` | user | 200 | 200 | ✅ |
| a late Stripe success arrives for the cancelled attempt C | `POST /api/v1/payment-webhooks/stripe` | anonymous | 200 | 200 | ✅ |
| C is succeeded and marked for refund | `GET /api/v1/payments/141d5310-dd98-449c-b736-229e1d5a454d` | user | 200 | 200 | ✅ |
| booking C stays cancelled | `GET /api/v1/bookings/97456a1d-5531-4bb8-b6ef-58cd43d24899` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t9-e3db59e1@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>VNPay IPN with a bad signature answers 97: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=b63edd3a-acf4-4186-a081-e22937a47daa&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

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
<summary>VNPay IPN with a differing amount answers 04: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=b63edd3a-acf4-4186-a081-e22937a47daa&vnp_Amount=499900&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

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
<summary>A is still pending: GET /api/v1/payments/b63edd3a-acf4-4186-a081-e22937a47daa → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "b63edd3a-acf4-4186-a081-e22937a47daa",
    "booking_id": "82017a6f-7a2e-4d87-b985-4f08bf2bcb28",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:14.940448Z",
    "session_expires_at": "2026-12-22T11:38:14.940448Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:28:16.485439Z",
    "updated_at": "2026-12-22T11:28:18.070998Z"
  }
}
```

</details>

<details>
<summary>VNPay IPN settles A: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=b63edd3a-acf4-4186-a081-e22937a47daa&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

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
<summary>VNPay IPN replay answers 02: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=b63edd3a-acf4-4186-a081-e22937a47daa&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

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
<summary>A is succeeded: GET /api/v1/payments/b63edd3a-acf4-4186-a081-e22937a47daa → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "b63edd3a-acf4-4186-a081-e22937a47daa",
    "booking_id": "82017a6f-7a2e-4d87-b985-4f08bf2bcb28",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:14.940448Z",
    "session_expires_at": "2026-12-22T11:38:14.940448Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:28:16.485439Z",
    "updated_at": "2026-12-22T11:29:01.984819Z"
  }
}
```

</details>

<details>
<summary>booking A is confirmed by the PaymentSucceeded consumer: GET /api/v1/bookings/82017a6f-7a2e-4d87-b985-4f08bf2bcb28 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "82017a6f-7a2e-4d87-b985-4f08bf2bcb28",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "f35e5899-01cc-42db-a634-017f3ed27810"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:13.963373Z",
    "updated_at": "2026-12-22T11:29:02.127764Z"
  }
}
```

</details>

<details>
<summary>Stripe webhook with a bad signature is refused: POST /api/v1/payment-webhooks/stripe → 400</summary>

```json
{
  "request": {
    "id": "evt_bad_signature_e3db59e1",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "f856da4d-0d09-4fbc-b6ca-f2b258c3925b",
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
    "id": "evt_bad_amount_e3db59e1",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "f856da4d-0d09-4fbc-b6ca-f2b258c3925b",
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
<summary>B is still pending: GET /api/v1/payments/f856da4d-0d09-4fbc-b6ca-f2b258c3925b → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "f856da4d-0d09-4fbc-b6ca-f2b258c3925b",
    "booking_id": "9a55d366-0aaf-4c37-b5ca-bd1bc7393f86",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:18.959956Z",
    "session_expires_at": "2026-12-22T11:38:18.959956Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:28:21.006384Z",
    "updated_at": "2026-12-22T11:28:22.180146Z"
  }
}
```

</details>

<details>
<summary>Stripe webhook settles B: POST /api/v1/payment-webhooks/stripe → 200</summary>

```json
{
  "request": {
    "id": "evt_settle_b_e3db59e1",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "f856da4d-0d09-4fbc-b6ca-f2b258c3925b",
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
    "id": "evt_settle_b_e3db59e1",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "f856da4d-0d09-4fbc-b6ca-f2b258c3925b",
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
<summary>B is succeeded: GET /api/v1/payments/f856da4d-0d09-4fbc-b6ca-f2b258c3925b → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "f856da4d-0d09-4fbc-b6ca-f2b258c3925b",
    "booking_id": "9a55d366-0aaf-4c37-b5ca-bd1bc7393f86",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:18.959956Z",
    "session_expires_at": "2026-12-22T11:38:18.959956Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:28:21.006384Z",
    "updated_at": "2026-12-22T11:29:04.055595Z"
  }
}
```

</details>

<details>
<summary>booking B is confirmed: GET /api/v1/bookings/9a55d366-0aaf-4c37-b5ca-bd1bc7393f86 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "9a55d366-0aaf-4c37-b5ca-bd1bc7393f86",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "1d46b2fa-1d3c-4d16-9981-b1e3927e5ac6"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:18.083386Z",
    "updated_at": "2026-12-22T11:29:04.142639Z"
  }
}
```

</details>

<details>
<summary>a late Stripe success arrives for the cancelled attempt C: POST /api/v1/payment-webhooks/stripe → 200</summary>

```json
{
  "request": {
    "id": "evt_late_c_e3db59e1",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "141d5310-dd98-449c-b736-229e1d5a454d",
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
<summary>C is succeeded and marked for refund: GET /api/v1/payments/141d5310-dd98-449c-b736-229e1d5a454d → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "141d5310-dd98-449c-b736-229e1d5a454d",
    "booking_id": "97456a1d-5531-4bb8-b6ef-58cd43d24899",
    "ticketed_event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:38:23.974287Z",
    "session_expires_at": "2026-12-22T11:38:23.974287Z",
    "refund_status": "pending",
    "created_at": "2026-12-22T11:28:25.022216Z",
    "updated_at": "2026-12-22T11:29:06.106711Z"
  }
}
```

</details>

<details>
<summary>booking C stays cancelled: GET /api/v1/bookings/97456a1d-5531-4bb8-b6ef-58cd43d24899 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "97456a1d-5531-4bb8-b6ef-58cd43d24899",
    "user_id": "e836db42-2e1d-4f12-9a79-2fb384701ec2",
    "event_id": "7aee015e-6198-4d00-93b4-a7aa4a18b24e",
    "seat_ids": [
      "37f8d836-6f29-45ac-b4e5-b6286d12a09e"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:28:22.187536Z",
    "updated_at": "2026-12-22T11:28:34.464889Z"
  }
}
```

</details>

## How this was run

Environment: `ticket-env.py up 550-booking-payments-t9 --services payment,booking,user,event` with `PAYMENTS_ENABLED=true`, `PAYMENT_PROVIDER_MODE=stub` and a run-time `PAYMENT_STUB_SECRET` for the first two scenarios, then the same `up` with `PAYMENT_PROVIDER_MODE=live`, `VNPAY_TMN_CODE`, and run-time `VNPAY_HASH_SECRET`, `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` for the third. Payments are created in stub mode, whose rows the live service then settles.

[`run.sh`](run.sh) runs everything and calls [`gen.py`](gen.py), which writes each scenario from the payment ids of the earlier steps and signs with the secrets `run.sh` generated with `openssl rand`. No secret or signature is committed, signature fields and the `vnp_SecureHash` query value are redacted in this report, and the generated scenario files are not committed because they carry those run-time signatures. `scripts/evidence.py` gained `headers`, `form`, `no_redirect` and the `EVIDENCE_UID` variable for this.
