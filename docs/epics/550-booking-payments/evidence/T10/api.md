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
    "email": "e2e-t10-f76174b2@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "email": "e2e-t10-f76174b2@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t10-f76174b2@example.com",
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
    "name": "T10 refunds f76174b2",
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
      "id": "fce9c298-4728-49c9-8b06-364285a96dc7",
      "name": "T10 refunds f76174b2",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T13:46:58.743288671Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 6
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/fce9c298-4728-49c9-8b06-364285a96dc7/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "c99f2c56-6dcb-4816-be9d-8707de8bc7cb",
        "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "2d2cb179-ee85-44de-810a-9821766d5975",
        "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "53041a5e-88c6-4c70-a602-cf7d6e89eed6",
        "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "7c39c7e2-5ac8-45d4-91ca-fd5c4d7e3392",
        "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
        "section": "A",
        "row": "1",
        "number": "4",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "3bb66a4a-d5b4-401a-83f7-c83b4ecbffcf",
        "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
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
    "email": "e2e-t10-f76174b2@example.com",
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
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "c99f2c56-6dcb-4816-be9d-8707de8bc7cb"
    ]
  },
  "response": {
    "id": "0cce1e96-ead0-4bcf-9557-91d1ed4481cc",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "c99f2c56-6dcb-4816-be9d-8707de8bc7cb"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T13:46:58.878489254Z",
    "updated_at": "2026-12-22T13:46:58.878489254Z"
  }
}
```

</details>

<details>
<summary>booking A is held: GET /api/v1/bookings/0cce1e96-ead0-4bcf-9557-91d1ed4481cc → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "0cce1e96-ead0-4bcf-9557-91d1ed4481cc",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "c99f2c56-6dcb-4816-be9d-8707de8bc7cb"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:46:59.919835Z",
    "hold_seconds_remaining": 3599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:46:58.878489Z",
    "updated_at": "2026-12-22T13:46:59.919835Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for A: POST /api/v1/bookings/0cce1e96-ead0-4bcf-9557-91d1ed4481cc/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "0cce1e96-ead0-4bcf-9557-91d1ed4481cc",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "c99f2c56-6dcb-4816-be9d-8707de8bc7cb"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:46:59.919835Z",
    "hold_seconds_remaining": 3599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:46:58.878489Z",
    "updated_at": "2026-12-22T13:47:00.917814755Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for A: GET /api/v1/payments?booking_id=0cce1e96-ead0-4bcf-9557-91d1ed4481cc → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "890d3ae6-213a-498d-b96a-afbbfbbbb9ec",
        "booking_id": "0cce1e96-ead0-4bcf-9557-91d1ed4481cc",
        "ticketed_event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T14:46:59.919835Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "created_at": "2026-12-22T13:47:01.429602Z",
        "updated_at": "2026-12-22T13:47:01.429602Z"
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
    "booking_id": "0cce1e96-ead0-4bcf-9557-91d1ed4481cc",
    "method": "card"
  },
  "response": {
    "id": "890d3ae6-213a-498d-b96a-afbbfbbbb9ec",
    "booking_id": "0cce1e96-ead0-4bcf-9557-91d1ed4481cc",
    "ticketed_event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:46:59.919835Z",
    "session_expires_at": "2026-12-22T14:46:59.919835Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/890d3ae6-213a-498d-b96a-afbbfbbbb9ec",
    "created_at": "2026-12-22T13:47:01.429602Z",
    "updated_at": "2026-12-22T13:47:02.962708839Z"
  }
}
```

</details>

# T10 refund, provider ok, settle

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| stub webhook settles A as succeeded | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| booking A is confirmed | `GET /api/v1/bookings/0cce1e96-ead0-4bcf-9557-91d1ed4481cc` | user | 200 | 200 | ✅ |
| owner cancels the paid booking A | `POST /api/v1/bookings/0cce1e96-ead0-4bcf-9557-91d1ed4481cc/cancel` | user | 200 | 200 | ✅ |
| payment A is refunded with a provider reference | `GET /api/v1/payments/890d3ae6-213a-498d-b96a-afbbfbbbb9ec` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t10-f76174b2@example.com",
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
    "payment_id": "890d3ae6-213a-498d-b96a-afbbfbbbb9ec",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>booking A is confirmed: GET /api/v1/bookings/0cce1e96-ead0-4bcf-9557-91d1ed4481cc → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "0cce1e96-ead0-4bcf-9557-91d1ed4481cc",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "c99f2c56-6dcb-4816-be9d-8707de8bc7cb"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:46:58.878489Z",
    "updated_at": "2026-12-22T13:47:03.955133Z"
  }
}
```

</details>

<details>
<summary>owner cancels the paid booking A: POST /api/v1/bookings/0cce1e96-ead0-4bcf-9557-91d1ed4481cc/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "0cce1e96-ead0-4bcf-9557-91d1ed4481cc",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "c99f2c56-6dcb-4816-be9d-8707de8bc7cb"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:46:58.878489Z",
    "updated_at": "2026-12-22T13:47:05.139590299Z"
  }
}
```

</details>

<details>
<summary>payment A is refunded with a provider reference: GET /api/v1/payments/890d3ae6-213a-498d-b96a-afbbfbbbb9ec → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "890d3ae6-213a-498d-b96a-afbbfbbbb9ec",
    "booking_id": "0cce1e96-ead0-4bcf-9557-91d1ed4481cc",
    "ticketed_event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:46:59.919835Z",
    "session_expires_at": "2026-12-22T14:46:59.919835Z",
    "refund_status": "refunded",
    "refund_attempts": 0,
    "refund_ref": "stub-refund-890d3ae6-213a-498d-b96a-afbbfbbbb9ec",
    "created_at": "2026-12-22T13:47:01.429602Z",
    "updated_at": "2026-12-22T13:47:07.413624Z"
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
    "email": "e2e-t10-f76174b2@example.com",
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
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "2d2cb179-ee85-44de-810a-9821766d5975"
    ]
  },
  "response": {
    "id": "33884008-d6c5-42b9-8f79-cc48061c3481",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "2d2cb179-ee85-44de-810a-9821766d5975"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T13:57:04.741832757Z",
    "updated_at": "2026-12-22T13:57:04.741832757Z"
  }
}
```

</details>

<details>
<summary>booking B is held: GET /api/v1/bookings/33884008-d6c5-42b9-8f79-cc48061c3481 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "33884008-d6c5-42b9-8f79-cc48061c3481",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "2d2cb179-ee85-44de-810a-9821766d5975"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:57:05.958614Z",
    "hold_seconds_remaining": 3599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:57:04.741832Z",
    "updated_at": "2026-12-22T13:57:05.958614Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for B: POST /api/v1/bookings/33884008-d6c5-42b9-8f79-cc48061c3481/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "33884008-d6c5-42b9-8f79-cc48061c3481",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "2d2cb179-ee85-44de-810a-9821766d5975"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:57:05.958614Z",
    "hold_seconds_remaining": 3599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:57:04.741832Z",
    "updated_at": "2026-12-22T13:57:06.776968633Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for B: GET /api/v1/payments?booking_id=33884008-d6c5-42b9-8f79-cc48061c3481 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "5fb23d21-3e44-4c35-b8c9-d180fa53093a",
        "booking_id": "33884008-d6c5-42b9-8f79-cc48061c3481",
        "ticketed_event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T14:57:05.958614Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "created_at": "2026-12-22T13:57:07.465321Z",
        "updated_at": "2026-12-22T13:57:07.465321Z"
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
    "booking_id": "33884008-d6c5-42b9-8f79-cc48061c3481",
    "method": "card"
  },
  "response": {
    "id": "5fb23d21-3e44-4c35-b8c9-d180fa53093a",
    "booking_id": "33884008-d6c5-42b9-8f79-cc48061c3481",
    "ticketed_event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:57:05.958614Z",
    "session_expires_at": "2026-12-22T14:57:05.958614Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/5fb23d21-3e44-4c35-b8c9-d180fa53093a",
    "created_at": "2026-12-22T13:57:07.465321Z",
    "updated_at": "2026-12-22T13:57:08.817983884Z"
  }
}
```

</details>

# T10 refund, provider transient, settle

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| stub webhook settles B as succeeded | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| booking B is confirmed | `GET /api/v1/bookings/33884008-d6c5-42b9-8f79-cc48061c3481` | user | 200 | 200 | ✅ |
| owner cancels the paid booking B | `POST /api/v1/bookings/33884008-d6c5-42b9-8f79-cc48061c3481/cancel` | user | 200 | 200 | ✅ |
| payment B is back to pending with one attempt counted | `GET /api/v1/payments/5fb23d21-3e44-4c35-b8c9-d180fa53093a` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t10-f76174b2@example.com",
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
    "payment_id": "5fb23d21-3e44-4c35-b8c9-d180fa53093a",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>booking B is confirmed: GET /api/v1/bookings/33884008-d6c5-42b9-8f79-cc48061c3481 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "33884008-d6c5-42b9-8f79-cc48061c3481",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "2d2cb179-ee85-44de-810a-9821766d5975"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:57:04.741832Z",
    "updated_at": "2026-12-22T13:57:09.503491Z"
  }
}
```

</details>

<details>
<summary>owner cancels the paid booking B: POST /api/v1/bookings/33884008-d6c5-42b9-8f79-cc48061c3481/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "33884008-d6c5-42b9-8f79-cc48061c3481",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "2d2cb179-ee85-44de-810a-9821766d5975"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:57:04.741832Z",
    "updated_at": "2026-12-22T13:57:10.997028760Z"
  }
}
```

</details>

<details>
<summary>payment B is back to pending with one attempt counted: GET /api/v1/payments/5fb23d21-3e44-4c35-b8c9-d180fa53093a → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "5fb23d21-3e44-4c35-b8c9-d180fa53093a",
    "booking_id": "33884008-d6c5-42b9-8f79-cc48061c3481",
    "ticketed_event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:57:05.958614Z",
    "session_expires_at": "2026-12-22T14:57:05.958614Z",
    "refund_status": "pending",
    "refund_attempts": 1,
    "created_at": "2026-12-22T13:57:07.465321Z",
    "updated_at": "2026-12-22T13:57:12.083313Z"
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
    "email": "e2e-t10-f76174b2@example.com",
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
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "53041a5e-88c6-4c70-a602-cf7d6e89eed6"
    ]
  },
  "response": {
    "id": "3a72aa87-732d-45e1-b196-0a8603296e33",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "53041a5e-88c6-4c70-a602-cf7d6e89eed6"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T13:57:31.830906839Z",
    "updated_at": "2026-12-22T13:57:31.830906839Z"
  }
}
```

</details>

<details>
<summary>booking C is held: GET /api/v1/bookings/3a72aa87-732d-45e1-b196-0a8603296e33 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "3a72aa87-732d-45e1-b196-0a8603296e33",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "53041a5e-88c6-4c70-a602-cf7d6e89eed6"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:57:33.023382Z",
    "hold_seconds_remaining": 3599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:57:31.830906Z",
    "updated_at": "2026-12-22T13:57:33.023382Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for C: POST /api/v1/bookings/3a72aa87-732d-45e1-b196-0a8603296e33/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "3a72aa87-732d-45e1-b196-0a8603296e33",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "53041a5e-88c6-4c70-a602-cf7d6e89eed6"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T14:57:33.023382Z",
    "hold_seconds_remaining": 3599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:57:31.830906Z",
    "updated_at": "2026-12-22T13:57:33.861474881Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for C: GET /api/v1/payments?booking_id=3a72aa87-732d-45e1-b196-0a8603296e33 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "435a142a-1081-42c9-81d1-3c80d16e8858",
        "booking_id": "3a72aa87-732d-45e1-b196-0a8603296e33",
        "ticketed_event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T14:57:33.023382Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "created_at": "2026-12-22T13:57:34.52897Z",
        "updated_at": "2026-12-22T13:57:34.52897Z"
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
    "booking_id": "3a72aa87-732d-45e1-b196-0a8603296e33",
    "method": "card"
  },
  "response": {
    "id": "435a142a-1081-42c9-81d1-3c80d16e8858",
    "booking_id": "3a72aa87-732d-45e1-b196-0a8603296e33",
    "ticketed_event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:57:33.023382Z",
    "session_expires_at": "2026-12-22T14:57:33.023382Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/435a142a-1081-42c9-81d1-3c80d16e8858",
    "created_at": "2026-12-22T13:57:34.52897Z",
    "updated_at": "2026-12-22T13:57:35.888828757Z"
  }
}
```

</details>

# T10 refund, provider permanent, settle

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| stub webhook settles C as succeeded | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| booking C is confirmed | `GET /api/v1/bookings/3a72aa87-732d-45e1-b196-0a8603296e33` | user | 200 | 200 | ✅ |
| owner cancels the paid booking C | `POST /api/v1/bookings/3a72aa87-732d-45e1-b196-0a8603296e33/cancel` | user | 200 | 200 | ✅ |
| payment C has a failed refund | `GET /api/v1/payments/435a142a-1081-42c9-81d1-3c80d16e8858` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t10-f76174b2@example.com",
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
    "payment_id": "435a142a-1081-42c9-81d1-3c80d16e8858",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>booking C is confirmed: GET /api/v1/bookings/3a72aa87-732d-45e1-b196-0a8603296e33 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "3a72aa87-732d-45e1-b196-0a8603296e33",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "53041a5e-88c6-4c70-a602-cf7d6e89eed6"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:57:31.830906Z",
    "updated_at": "2026-12-22T13:57:36.562993Z"
  }
}
```

</details>

<details>
<summary>owner cancels the paid booking C: POST /api/v1/bookings/3a72aa87-732d-45e1-b196-0a8603296e33/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "3a72aa87-732d-45e1-b196-0a8603296e33",
    "user_id": "8f75a9e7-fe45-4814-b503-e0a53288c316",
    "event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "seat_ids": [
      "53041a5e-88c6-4c70-a602-cf7d6e89eed6"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T13:57:31.830906Z",
    "updated_at": "2026-12-22T13:57:38.049269508Z"
  }
}
```

</details>

<details>
<summary>payment C has a failed refund: GET /api/v1/payments/435a142a-1081-42c9-81d1-3c80d16e8858 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "435a142a-1081-42c9-81d1-3c80d16e8858",
    "booking_id": "3a72aa87-732d-45e1-b196-0a8603296e33",
    "ticketed_event_id": "fce9c298-4728-49c9-8b06-364285a96dc7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T14:57:33.023382Z",
    "session_expires_at": "2026-12-22T14:57:33.023382Z",
    "refund_status": "failed",
    "refund_attempts": 1,
    "created_at": "2026-12-22T13:57:34.52897Z",
    "updated_at": "2026-12-22T13:57:39.559471Z"
  }
}
```

</details>

## How this was run

Environment: `ticket-env.py up 550-booking-payments-t10 --services payment,booking,user,event` with `PAYMENTS_ENABLED=true`, a one-hour hold, `PAYMENT_PROVIDER_MODE=stub`, a run-time `PAYMENT_STUB_SECRET` and `PAYMENT_REFUND_INTERVAL=3s`. The same `up` is run three times, from scratch the first time and on the same databases after that, with `PAYMENT_STUB_REFUND_MODE` empty (the stub provider accepts the refund), `transient` (it answers a 503) and `permanent` (it rejects the refund). Each time a booking is paid through the stub webhook, then cancelled, and the payment is read back.

[`run.sh`](run.sh) runs everything and calls [`gen.py`](gen.py), which writes each scenario from the ids of the earlier steps and signs the stub webhook with the secret `run.sh` generated. The generated scenario files are not committed because they carry the run-time signature, and the signature is redacted in this report.
