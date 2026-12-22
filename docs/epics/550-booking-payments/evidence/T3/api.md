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
| checkout again answers 202 | `POST /api/v1/bookings/{{booking}}/checkout` | user | 202 | 202 | ✅ |
| a discount after checkout is refused | `POST /api/v1/bookings/{{booking}}/discount` | user | 409 | 409 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-b79d246c@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "e7ce4c5a-afb6-4e17-8be7-f4d9992c6499",
    "email": "e2e-b79d246c@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-b79d246c@example.com",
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
    "email": "e2e-other-b79d246c@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "877bdfb6-6f91-433c-8dea-ef28d60489c3",
    "email": "e2e-other-b79d246c@example.com"
  }
}
```

</details>

<details>
<summary>log in another user: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-other-b79d246c@example.com",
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
    "name": "T3 checkout b79d246c",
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
      "id": "62686204-5365-4b85-b5ee-671ea2f56726",
      "name": "T3 checkout b79d246c",
      "description": "checkout evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T09:05:33.127007426Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/62686204-5365-4b85-b5ee-671ea2f56726/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "824a8490-3b40-4764-b70c-509fd85e9677",
        "event_id": "62686204-5365-4b85-b5ee-671ea2f56726",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "1c8aacb8-a1dc-4a7a-948e-7d573abb4d09",
        "event_id": "62686204-5365-4b85-b5ee-671ea2f56726",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "9dd7cb60-4d6e-488b-a1d0-2365d595f6d3",
        "event_id": "62686204-5365-4b85-b5ee-671ea2f56726",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "53be46d9-18a7-4c70-977a-2418518ee458",
        "event_id": "62686204-5365-4b85-b5ee-671ea2f56726",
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
    "event_id": "62686204-5365-4b85-b5ee-671ea2f56726",
    "seat_ids": [
      "824a8490-3b40-4764-b70c-509fd85e9677"
    ]
  },
  "response": {
    "id": "b70fd4fc-4ea8-4121-9314-83d32353f2aa",
    "user_id": "e7ce4c5a-afb6-4e17-8be7-f4d9992c6499",
    "event_id": "62686204-5365-4b85-b5ee-671ea2f56726",
    "seat_ids": [
      "824a8490-3b40-4764-b70c-509fd85e9677"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T09:05:33.176339093Z",
    "updated_at": "2026-12-22T09:05:33.176339093Z"
  }
}
```

</details>

<details>
<summary>checkout before the hold is refused: POST /api/v1/bookings/b70fd4fc-4ea8-4121-9314-83d32353f2aa/checkout → 409</summary>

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
<summary>booking is held: GET /api/v1/bookings/b70fd4fc-4ea8-4121-9314-83d32353f2aa → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "b70fd4fc-4ea8-4121-9314-83d32353f2aa",
    "user_id": "e7ce4c5a-afb6-4e17-8be7-f4d9992c6499",
    "event_id": "62686204-5365-4b85-b5ee-671ea2f56726",
    "seat_ids": [
      "824a8490-3b40-4764-b70c-509fd85e9677"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T09:15:34.102245Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T09:05:33.176339Z",
    "updated_at": "2026-12-22T09:05:34.102245Z"
  }
}
```

</details>

<details>
<summary>another user cannot start checkout: POST /api/v1/bookings/b70fd4fc-4ea8-4121-9314-83d32353f2aa/checkout → 404</summary>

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
<summary>owner starts checkout: POST /api/v1/bookings/b70fd4fc-4ea8-4121-9314-83d32353f2aa/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "b70fd4fc-4ea8-4121-9314-83d32353f2aa",
    "user_id": "e7ce4c5a-afb6-4e17-8be7-f4d9992c6499",
    "event_id": "62686204-5365-4b85-b5ee-671ea2f56726",
    "seat_ids": [
      "824a8490-3b40-4764-b70c-509fd85e9677"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T09:15:34.102245Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T09:05:33.176339Z",
    "updated_at": "2026-12-22T09:05:35.196621094Z"
  }
}
```

</details>

<details>
<summary>checkout again answers 202: POST /api/v1/bookings/b70fd4fc-4ea8-4121-9314-83d32353f2aa/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "b70fd4fc-4ea8-4121-9314-83d32353f2aa",
    "user_id": "e7ce4c5a-afb6-4e17-8be7-f4d9992c6499",
    "event_id": "62686204-5365-4b85-b5ee-671ea2f56726",
    "seat_ids": [
      "824a8490-3b40-4764-b70c-509fd85e9677"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T09:15:34.102245Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T09:05:33.176339Z",
    "updated_at": "2026-12-22T09:05:35.196621Z"
  }
}
```

</details>

<details>
<summary>a discount after checkout is refused: POST /api/v1/bookings/b70fd4fc-4ea8-4121-9314-83d32353f2aa/discount → 409</summary>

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
