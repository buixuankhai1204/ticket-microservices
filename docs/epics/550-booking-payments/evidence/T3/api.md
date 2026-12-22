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
| checkout again answers 202 and publishes nothing more | `POST /api/v1/bookings/{{booking}}/checkout` | user | 202 | 202 | ✅ |
| a discount after checkout is refused | `POST /api/v1/bookings/{{booking}}/discount` | user | 409 | 409 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-5bd88efa@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "9db538a6-df4d-4173-a8ed-f71340d218d4",
    "email": "e2e-5bd88efa@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-5bd88efa@example.com",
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
    "email": "e2e-other-5bd88efa@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "88275e15-b1b8-4d68-a2e7-a0d55e291467",
    "email": "e2e-other-5bd88efa@example.com"
  }
}
```

</details>

<details>
<summary>log in another user: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-other-5bd88efa@example.com",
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
    "name": "T3 checkout 5bd88efa",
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
      "id": "5cc83f58-0f8b-43e7-bf56-27cb1c921aa5",
      "name": "T3 checkout 5bd88efa",
      "description": "checkout evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T08:55:45.92006646Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/5cc83f58-0f8b-43e7-bf56-27cb1c921aa5/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "3150340a-244f-424c-ba33-d8f37727192f",
        "event_id": "5cc83f58-0f8b-43e7-bf56-27cb1c921aa5",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "54ddd9ef-b6ea-459f-b2e7-4f52c906ff5c",
        "event_id": "5cc83f58-0f8b-43e7-bf56-27cb1c921aa5",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "a227bb74-7024-4210-ba2f-1f1bf1680ab6",
        "event_id": "5cc83f58-0f8b-43e7-bf56-27cb1c921aa5",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "6c719ce4-a08d-4283-8d1f-3d73cf7fdfbb",
        "event_id": "5cc83f58-0f8b-43e7-bf56-27cb1c921aa5",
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
    "event_id": "5cc83f58-0f8b-43e7-bf56-27cb1c921aa5",
    "seat_ids": [
      "3150340a-244f-424c-ba33-d8f37727192f"
    ]
  },
  "response": {
    "id": "70b712ba-1dad-4d93-bbcf-96599f8a447a",
    "user_id": "9db538a6-df4d-4173-a8ed-f71340d218d4",
    "event_id": "5cc83f58-0f8b-43e7-bf56-27cb1c921aa5",
    "seat_ids": [
      "3150340a-244f-424c-ba33-d8f37727192f"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T08:55:46.007349960Z",
    "updated_at": "2026-12-22T08:55:46.007349960Z"
  }
}
```

</details>

<details>
<summary>checkout before the hold is refused: POST /api/v1/bookings/70b712ba-1dad-4d93-bbcf-96599f8a447a/checkout → 409</summary>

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
<summary>booking is held: GET /api/v1/bookings/70b712ba-1dad-4d93-bbcf-96599f8a447a → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "70b712ba-1dad-4d93-bbcf-96599f8a447a",
    "user_id": "9db538a6-df4d-4173-a8ed-f71340d218d4",
    "event_id": "5cc83f58-0f8b-43e7-bf56-27cb1c921aa5",
    "seat_ids": [
      "3150340a-244f-424c-ba33-d8f37727192f"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T09:05:47.055905Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T08:55:46.007349Z",
    "updated_at": "2026-12-22T08:55:47.055905Z"
  }
}
```

</details>

<details>
<summary>another user cannot start checkout: POST /api/v1/bookings/70b712ba-1dad-4d93-bbcf-96599f8a447a/checkout → 404</summary>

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
<summary>owner starts checkout: POST /api/v1/bookings/70b712ba-1dad-4d93-bbcf-96599f8a447a/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "70b712ba-1dad-4d93-bbcf-96599f8a447a",
    "user_id": "9db538a6-df4d-4173-a8ed-f71340d218d4",
    "event_id": "5cc83f58-0f8b-43e7-bf56-27cb1c921aa5",
    "seat_ids": [
      "3150340a-244f-424c-ba33-d8f37727192f"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T09:05:47.055905Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T08:55:46.007349Z",
    "updated_at": "2026-12-22T08:55:48.034002669Z"
  }
}
```

</details>

<details>
<summary>checkout again answers 202 and publishes nothing more: POST /api/v1/bookings/70b712ba-1dad-4d93-bbcf-96599f8a447a/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "70b712ba-1dad-4d93-bbcf-96599f8a447a",
    "user_id": "9db538a6-df4d-4173-a8ed-f71340d218d4",
    "event_id": "5cc83f58-0f8b-43e7-bf56-27cb1c921aa5",
    "seat_ids": [
      "3150340a-244f-424c-ba33-d8f37727192f"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T09:05:47.055905Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T08:55:46.007349Z",
    "updated_at": "2026-12-22T08:55:48.034002Z"
  }
}
```

</details>

<details>
<summary>a discount after checkout is refused: POST /api/v1/bookings/70b712ba-1dad-4d93-bbcf-96599f8a447a/discount → 409</summary>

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
