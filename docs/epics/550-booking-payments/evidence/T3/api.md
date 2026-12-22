# T3: start checkout

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register owner | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| register another user | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in another user | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin publishes an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list seats | `GET /api/v1/events/{{event}}/seats?limit=10` | anonymous | 200 | 200 | ✅ |
| owner books a seat | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| checkout before the hold is refused | `POST /api/v1/bookings/{{booking}}/checkout` | user | 409 | 409 | ✅ |
| booking is held | `GET /api/v1/bookings/{{booking}}` | user | 200 | 200 | ✅ |
| another user cannot start checkout | `POST /api/v1/bookings/{{booking}}/checkout` | user | 404 | 404 | ✅ |
| owner starts checkout | `POST /api/v1/bookings/{{booking}}/checkout` | user | 202 | 202 | ✅ |
| checkout again is refused | `POST /api/v1/bookings/{{booking}}/checkout` | user | 409 | 409 | ✅ |
| a discount after checkout is refused | `POST /api/v1/bookings/{{booking}}/discount` | user | 409 | 409 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-64975606@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "4c7a79bd-8544-4c05-8bdb-145176f0d5a3",
    "email": "e2e-64975606@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-64975606@example.com",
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
    "email": "e2e-other-64975606@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "4fa63eda-c246-4e44-8c8b-bfeeae655547",
    "email": "e2e-other-64975606@example.com"
  }
}
```

</details>

<details>
<summary>log in another user: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-other-64975606@example.com",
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
    "name": "T3 checkout 64975606",
    "description": "checkout evidence",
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
      "id": "e7e0b357-e18a-45f2-b5da-663004379869",
      "name": "T3 checkout 64975606",
      "description": "checkout evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T08:46:19.161055086Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/e7e0b357-e18a-45f2-b5da-663004379869/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "d4171649-67e2-464d-b835-9758438133a9",
        "event_id": "e7e0b357-e18a-45f2-b5da-663004379869",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "9edb5f18-1f5b-4ff2-8d11-d02ae75b6c77",
        "event_id": "e7e0b357-e18a-45f2-b5da-663004379869",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "78d7f41e-3212-4c56-86a8-8e7e58db6896",
        "event_id": "e7e0b357-e18a-45f2-b5da-663004379869",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "2b0b884b-b711-41ad-94a5-277987adfc3e",
        "event_id": "e7e0b357-e18a-45f2-b5da-663004379869",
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
    "event_id": "e7e0b357-e18a-45f2-b5da-663004379869",
    "seat_ids": [
      "d4171649-67e2-464d-b835-9758438133a9"
    ]
  },
  "response": {
    "id": "9984c6e4-c378-4073-9f2a-8fb73b7999e4",
    "user_id": "4c7a79bd-8544-4c05-8bdb-145176f0d5a3",
    "event_id": "e7e0b357-e18a-45f2-b5da-663004379869",
    "seat_ids": [
      "d4171649-67e2-464d-b835-9758438133a9"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T08:46:19.374693420Z",
    "updated_at": "2026-12-22T08:46:19.374693420Z"
  }
}
```

</details>

<details>
<summary>checkout before the hold is refused: POST /api/v1/bookings/9984c6e4-c378-4073-9f2a-8fb73b7999e4/checkout → 409</summary>

```json
{
  "request": null,
  "response": {
    "error": "booking is not held"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/9984c6e4-c378-4073-9f2a-8fb73b7999e4 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "9984c6e4-c378-4073-9f2a-8fb73b7999e4",
    "user_id": "4c7a79bd-8544-4c05-8bdb-145176f0d5a3",
    "event_id": "e7e0b357-e18a-45f2-b5da-663004379869",
    "seat_ids": [
      "d4171649-67e2-464d-b835-9758438133a9"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T08:56:20.607898Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T08:46:19.374693Z",
    "updated_at": "2026-12-22T08:46:20.607898Z"
  }
}
```

</details>

<details>
<summary>another user cannot start checkout: POST /api/v1/bookings/9984c6e4-c378-4073-9f2a-8fb73b7999e4/checkout → 404</summary>

```json
{
  "request": null,
  "response": {
    "error": "booking not found"
  }
}
```

</details>

<details>
<summary>owner starts checkout: POST /api/v1/bookings/9984c6e4-c378-4073-9f2a-8fb73b7999e4/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "9984c6e4-c378-4073-9f2a-8fb73b7999e4",
    "user_id": "4c7a79bd-8544-4c05-8bdb-145176f0d5a3",
    "event_id": "e7e0b357-e18a-45f2-b5da-663004379869",
    "seat_ids": [
      "d4171649-67e2-464d-b835-9758438133a9"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T08:56:20.607898Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T08:46:19.374693Z",
    "updated_at": "2026-12-22T08:46:21.400053962Z"
  }
}
```

</details>

<details>
<summary>checkout again is refused: POST /api/v1/bookings/9984c6e4-c378-4073-9f2a-8fb73b7999e4/checkout → 409</summary>

```json
{
  "request": null,
  "response": {
    "error": "checkout already started"
  }
}
```

</details>

<details>
<summary>a discount after checkout is refused: POST /api/v1/bookings/9984c6e4-c378-4073-9f2a-8fb73b7999e4/discount → 409</summary>

```json
{
  "request": {
    "stars": 10
  },
  "response": {
    "error": "checkout already started"
  }
}
```

</details>
