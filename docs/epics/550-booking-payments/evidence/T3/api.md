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
    "email": "e2e-fd132082@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "6b82e949-d1cb-4281-a1e4-bd6ec7884bb1",
    "email": "e2e-fd132082@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-fd132082@example.com",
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
    "email": "e2e-other-fd132082@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "f51153de-1a53-41cd-9bd3-f35cc1cc0bd3",
    "email": "e2e-other-fd132082@example.com"
  }
}
```

</details>

<details>
<summary>log in another user: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-other-fd132082@example.com",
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
    "name": "T3 checkout fd132082",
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
      "id": "a2718f61-4e3e-49d9-8124-05ed771af7ed",
      "name": "T3 checkout fd132082",
      "description": "checkout evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T09:09:05.702999552Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/a2718f61-4e3e-49d9-8124-05ed771af7ed/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "fe81a126-586e-4c0f-b14d-858d880a5072",
        "event_id": "a2718f61-4e3e-49d9-8124-05ed771af7ed",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "6f862928-b0c1-45c2-a111-770620797d63",
        "event_id": "a2718f61-4e3e-49d9-8124-05ed771af7ed",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "7ab0cc4a-b205-4bad-996f-120ea4d16a94",
        "event_id": "a2718f61-4e3e-49d9-8124-05ed771af7ed",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "b08cc774-976f-4ff0-a300-6785dfa65218",
        "event_id": "a2718f61-4e3e-49d9-8124-05ed771af7ed",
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
    "event_id": "a2718f61-4e3e-49d9-8124-05ed771af7ed",
    "seat_ids": [
      "fe81a126-586e-4c0f-b14d-858d880a5072"
    ]
  },
  "response": {
    "id": "05cc95cc-12e9-4343-b47b-6b52ada72630",
    "user_id": "6b82e949-d1cb-4281-a1e4-bd6ec7884bb1",
    "event_id": "a2718f61-4e3e-49d9-8124-05ed771af7ed",
    "seat_ids": [
      "fe81a126-586e-4c0f-b14d-858d880a5072"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T09:09:05.752297636Z",
    "updated_at": "2026-12-22T09:09:05.752297636Z"
  }
}
```

</details>

<details>
<summary>checkout before the hold is refused: POST /api/v1/bookings/05cc95cc-12e9-4343-b47b-6b52ada72630/checkout → 409</summary>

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
<summary>booking is held: GET /api/v1/bookings/05cc95cc-12e9-4343-b47b-6b52ada72630 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "05cc95cc-12e9-4343-b47b-6b52ada72630",
    "user_id": "6b82e949-d1cb-4281-a1e4-bd6ec7884bb1",
    "event_id": "a2718f61-4e3e-49d9-8124-05ed771af7ed",
    "seat_ids": [
      "fe81a126-586e-4c0f-b14d-858d880a5072"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T09:19:06.895714Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T09:09:05.752297Z",
    "updated_at": "2026-12-22T09:09:06.895714Z"
  }
}
```

</details>

<details>
<summary>another user cannot start checkout: POST /api/v1/bookings/05cc95cc-12e9-4343-b47b-6b52ada72630/checkout → 404</summary>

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
<summary>owner starts checkout: POST /api/v1/bookings/05cc95cc-12e9-4343-b47b-6b52ada72630/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "05cc95cc-12e9-4343-b47b-6b52ada72630",
    "user_id": "6b82e949-d1cb-4281-a1e4-bd6ec7884bb1",
    "event_id": "a2718f61-4e3e-49d9-8124-05ed771af7ed",
    "seat_ids": [
      "fe81a126-586e-4c0f-b14d-858d880a5072"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T09:19:06.895714Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T09:09:05.752297Z",
    "updated_at": "2026-12-22T09:09:07.774225220Z"
  }
}
```

</details>

<details>
<summary>checkout again answers 202: POST /api/v1/bookings/05cc95cc-12e9-4343-b47b-6b52ada72630/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "05cc95cc-12e9-4343-b47b-6b52ada72630",
    "user_id": "6b82e949-d1cb-4281-a1e4-bd6ec7884bb1",
    "event_id": "a2718f61-4e3e-49d9-8124-05ed771af7ed",
    "seat_ids": [
      "fe81a126-586e-4c0f-b14d-858d880a5072"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T09:19:06.895714Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T09:09:05.752297Z",
    "updated_at": "2026-12-22T09:09:07.774225Z"
  }
}
```

</details>

<details>
<summary>a discount after checkout is refused: POST /api/v1/bookings/05cc95cc-12e9-4343-b47b-6b52ada72630/discount → 409</summary>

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
