# T4: confirm a held booking from PaymentSucceeded

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register owner | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin publishes an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list seats | `GET /api/v1/events/{{event}}/seats?limit=10` | anonymous | 200 | 200 | ✅ |
| owner books a seat | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking is held and priced | `GET /api/v1/bookings/{{a}}` | user | 200 | 200 | ✅ |
| a plain confirm is refused when payment is required | `POST /api/v1/bookings/{{a}}/confirm` | user | 409 | 409 | ✅ |
| PaymentSucceeded confirms the held booking | `GET /api/v1/bookings/{{a}}` | user | 200 | 200 | ✅ |
| confirm again answers 200 | `POST /api/v1/bookings/{{a}}/confirm` | user | 200 | 200 | ✅ |
| owner books a second seat | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| second booking is held | `GET /api/v1/bookings/{{b}}` | user | 200 | 200 | ✅ |
| second hold runs out | `GET /api/v1/bookings/{{b}}` | user | 200 | 200 | ✅ |
| owner books a third seat | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| third booking is held | `GET /api/v1/bookings/{{c}}` | user | 200 | 200 | ✅ |
| PaymentSucceeded for the third booking, sent after the expired one, confirms it | `GET /api/v1/bookings/{{c}}` | user | 200 | 200 | ✅ |
| the expired hold is still held after its PaymentSucceeded was read | `GET /api/v1/bookings/{{b}}` | user | 200 | 200 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-482d7a47@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "7c925f39-6851-407c-8236-58b4623ca704",
    "email": "e2e-482d7a47@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-482d7a47@example.com",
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
    "name": "T4 confirm 482d7a47",
    "description": "payment confirm evidence",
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
      "id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
      "name": "T4 confirm 482d7a47",
      "description": "payment confirm evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T10:20:32.592945925Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/897a9a08-724b-470a-bb7a-b5c02b3b20c0/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "d50fb5cb-1180-4200-abe7-dfea5465a39a",
        "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "d89d75d6-c3bf-4abc-9f0a-5bf47997d6c3",
        "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "e5ddea57-c7e8-4a0a-8987-d09fb6c84168",
        "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "e2f9d6cb-35c2-40cc-ab7a-7d791e1ca538",
        "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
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
<summary>owner books a seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "d50fb5cb-1180-4200-abe7-dfea5465a39a"
    ]
  },
  "response": {
    "id": "80418033-db95-4ac1-996d-8a1b1233ed3d",
    "user_id": "7c925f39-6851-407c-8236-58b4623ca704",
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "d50fb5cb-1180-4200-abe7-dfea5465a39a"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:20:32.646842384Z",
    "updated_at": "2026-12-22T10:20:32.646842384Z"
  }
}
```

</details>

<details>
<summary>booking is held and priced: GET /api/v1/bookings/80418033-db95-4ac1-996d-8a1b1233ed3d → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "80418033-db95-4ac1-996d-8a1b1233ed3d",
    "user_id": "7c925f39-6851-407c-8236-58b4623ca704",
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "d50fb5cb-1180-4200-abe7-dfea5465a39a"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:21:03.856249Z",
    "hold_seconds_remaining": 29,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:20:32.646842Z",
    "updated_at": "2026-12-22T10:20:33.856249Z"
  }
}
```

</details>

<details>
<summary>a plain confirm is refused when payment is required: POST /api/v1/bookings/80418033-db95-4ac1-996d-8a1b1233ed3d/confirm → 409</summary>

```json
{
  "request": null,
  "response": {
    "error": "payment_required"
  }
}
```

</details>

<details>
<summary>PaymentSucceeded confirms the held booking: GET /api/v1/bookings/80418033-db95-4ac1-996d-8a1b1233ed3d → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "80418033-db95-4ac1-996d-8a1b1233ed3d",
    "user_id": "7c925f39-6851-407c-8236-58b4623ca704",
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "d50fb5cb-1180-4200-abe7-dfea5465a39a"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:20:32.646842Z",
    "updated_at": "2026-12-22T10:20:39.248587Z"
  }
}
```

</details>

<details>
<summary>confirm again answers 200: POST /api/v1/bookings/80418033-db95-4ac1-996d-8a1b1233ed3d/confirm → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "80418033-db95-4ac1-996d-8a1b1233ed3d",
    "user_id": "7c925f39-6851-407c-8236-58b4623ca704",
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "d50fb5cb-1180-4200-abe7-dfea5465a39a"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:20:32.646842Z",
    "updated_at": "2026-12-22T10:20:39.248587Z"
  }
}
```

</details>

<details>
<summary>owner books a second seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "d89d75d6-c3bf-4abc-9f0a-5bf47997d6c3"
    ]
  },
  "response": {
    "id": "c22ee46a-352e-40f2-9cd3-5ea3cb03aa0a",
    "user_id": "7c925f39-6851-407c-8236-58b4623ca704",
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "d89d75d6-c3bf-4abc-9f0a-5bf47997d6c3"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:20:40.699978888Z",
    "updated_at": "2026-12-22T10:20:40.699978888Z"
  }
}
```

</details>

<details>
<summary>second booking is held: GET /api/v1/bookings/c22ee46a-352e-40f2-9cd3-5ea3cb03aa0a → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c22ee46a-352e-40f2-9cd3-5ea3cb03aa0a",
    "user_id": "7c925f39-6851-407c-8236-58b4623ca704",
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "d89d75d6-c3bf-4abc-9f0a-5bf47997d6c3"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:21:11.386926Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:20:40.699978Z",
    "updated_at": "2026-12-22T10:20:41.386926Z"
  }
}
```

</details>

<details>
<summary>second hold runs out: GET /api/v1/bookings/c22ee46a-352e-40f2-9cd3-5ea3cb03aa0a → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c22ee46a-352e-40f2-9cd3-5ea3cb03aa0a",
    "user_id": "7c925f39-6851-407c-8236-58b4623ca704",
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "d89d75d6-c3bf-4abc-9f0a-5bf47997d6c3"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:21:11.386926Z",
    "hold_seconds_remaining": 0,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:20:40.699978Z",
    "updated_at": "2026-12-22T10:20:41.386926Z"
  }
}
```

</details>

<details>
<summary>owner books a third seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "e5ddea57-c7e8-4a0a-8987-d09fb6c84168"
    ]
  },
  "response": {
    "id": "e643b375-6bb8-4af5-88ad-13a604d5a6c0",
    "user_id": "7c925f39-6851-407c-8236-58b4623ca704",
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "e5ddea57-c7e8-4a0a-8987-d09fb6c84168"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:21:10.907645846Z",
    "updated_at": "2026-12-22T10:21:10.907645846Z"
  }
}
```

</details>

<details>
<summary>third booking is held: GET /api/v1/bookings/e643b375-6bb8-4af5-88ad-13a604d5a6c0 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "e643b375-6bb8-4af5-88ad-13a604d5a6c0",
    "user_id": "7c925f39-6851-407c-8236-58b4623ca704",
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "e5ddea57-c7e8-4a0a-8987-d09fb6c84168"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:21:41.995933Z",
    "hold_seconds_remaining": 29,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:21:10.907645Z",
    "updated_at": "2026-12-22T10:21:11.995933Z"
  }
}
```

</details>

<details>
<summary>PaymentSucceeded for the third booking, sent after the expired one, confirms it: GET /api/v1/bookings/e643b375-6bb8-4af5-88ad-13a604d5a6c0 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "e643b375-6bb8-4af5-88ad-13a604d5a6c0",
    "user_id": "7c925f39-6851-407c-8236-58b4623ca704",
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "e5ddea57-c7e8-4a0a-8987-d09fb6c84168"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:21:10.907645Z",
    "updated_at": "2026-12-22T10:21:16.531291Z"
  }
}
```

</details>

<details>
<summary>the expired hold is still held after its PaymentSucceeded was read: GET /api/v1/bookings/c22ee46a-352e-40f2-9cd3-5ea3cb03aa0a → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c22ee46a-352e-40f2-9cd3-5ea3cb03aa0a",
    "user_id": "7c925f39-6851-407c-8236-58b4623ca704",
    "event_id": "897a9a08-724b-470a-bb7a-b5c02b3b20c0",
    "seat_ids": [
      "d89d75d6-c3bf-4abc-9f0a-5bf47997d6c3"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:21:11.386926Z",
    "hold_seconds_remaining": 0,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:20:40.699978Z",
    "updated_at": "2026-12-22T10:20:41.386926Z"
  }
}
```

</details>
