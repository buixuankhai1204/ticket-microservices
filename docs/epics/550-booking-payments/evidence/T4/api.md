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
| PaymentSucceeded for the expired hold changes nothing | `GET /api/v1/bookings/{{b}}` | user | 200 | 200 | ✅ |
| still held on a second read | `GET /api/v1/bookings/{{b}}` | user | 200 | 200 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-cd059a15@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "4bfeb814-51c4-404d-a9f8-849588ad6a27",
    "email": "e2e-cd059a15@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-cd059a15@example.com",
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
    "name": "T4 confirm cd059a15",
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
      "id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
      "name": "T4 confirm cd059a15",
      "description": "payment confirm evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T10:16:11.888800138Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/8eaf43cd-1720-4b9e-ab44-69e87655d239/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "587ca014-05b3-492f-8591-549b89c2695e",
        "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "dea9ebb1-5630-48af-a34c-9dac893a1a99",
        "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "00b0dae4-beba-457e-8bc5-9c2173be072e",
        "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "43bc40e4-9bd0-4f6c-a973-abc0cfafeed3",
        "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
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
    "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
    "seat_ids": [
      "587ca014-05b3-492f-8591-549b89c2695e"
    ]
  },
  "response": {
    "id": "8c0cc9cb-7970-4312-a3fc-0bcd05540949",
    "user_id": "4bfeb814-51c4-404d-a9f8-849588ad6a27",
    "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
    "seat_ids": [
      "587ca014-05b3-492f-8591-549b89c2695e"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:16:12.060442597Z",
    "updated_at": "2026-12-22T10:16:12.060442597Z"
  }
}
```

</details>

<details>
<summary>booking is held and priced: GET /api/v1/bookings/8c0cc9cb-7970-4312-a3fc-0bcd05540949 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "8c0cc9cb-7970-4312-a3fc-0bcd05540949",
    "user_id": "4bfeb814-51c4-404d-a9f8-849588ad6a27",
    "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
    "seat_ids": [
      "587ca014-05b3-492f-8591-549b89c2695e"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:16:42.920155Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:16:12.060442Z",
    "updated_at": "2026-12-22T10:16:12.920155Z"
  }
}
```

</details>

<details>
<summary>a plain confirm is refused when payment is required: POST /api/v1/bookings/8c0cc9cb-7970-4312-a3fc-0bcd05540949/confirm → 409</summary>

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
<summary>PaymentSucceeded confirms the held booking: GET /api/v1/bookings/8c0cc9cb-7970-4312-a3fc-0bcd05540949 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "8c0cc9cb-7970-4312-a3fc-0bcd05540949",
    "user_id": "4bfeb814-51c4-404d-a9f8-849588ad6a27",
    "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
    "seat_ids": [
      "587ca014-05b3-492f-8591-549b89c2695e"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:16:12.060442Z",
    "updated_at": "2026-12-22T10:16:20.918825Z"
  }
}
```

</details>

<details>
<summary>confirm again answers 200: POST /api/v1/bookings/8c0cc9cb-7970-4312-a3fc-0bcd05540949/confirm → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "8c0cc9cb-7970-4312-a3fc-0bcd05540949",
    "user_id": "4bfeb814-51c4-404d-a9f8-849588ad6a27",
    "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
    "seat_ids": [
      "587ca014-05b3-492f-8591-549b89c2695e"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:16:12.060442Z",
    "updated_at": "2026-12-22T10:16:20.918825Z"
  }
}
```

</details>

<details>
<summary>owner books a second seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
    "seat_ids": [
      "dea9ebb1-5630-48af-a34c-9dac893a1a99"
    ]
  },
  "response": {
    "id": "c1f4b136-4e9a-4584-9074-19c48efc449c",
    "user_id": "4bfeb814-51c4-404d-a9f8-849588ad6a27",
    "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
    "seat_ids": [
      "dea9ebb1-5630-48af-a34c-9dac893a1a99"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:16:22.191519212Z",
    "updated_at": "2026-12-22T10:16:22.191519212Z"
  }
}
```

</details>

<details>
<summary>second booking is held: GET /api/v1/bookings/c1f4b136-4e9a-4584-9074-19c48efc449c → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c1f4b136-4e9a-4584-9074-19c48efc449c",
    "user_id": "4bfeb814-51c4-404d-a9f8-849588ad6a27",
    "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
    "seat_ids": [
      "dea9ebb1-5630-48af-a34c-9dac893a1a99"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:16:52.967359Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:16:22.191519Z",
    "updated_at": "2026-12-22T10:16:22.967359Z"
  }
}
```

</details>

<details>
<summary>second hold runs out: GET /api/v1/bookings/c1f4b136-4e9a-4584-9074-19c48efc449c → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c1f4b136-4e9a-4584-9074-19c48efc449c",
    "user_id": "4bfeb814-51c4-404d-a9f8-849588ad6a27",
    "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
    "seat_ids": [
      "dea9ebb1-5630-48af-a34c-9dac893a1a99"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:16:52.967359Z",
    "hold_seconds_remaining": 0,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:16:22.191519Z",
    "updated_at": "2026-12-22T10:16:22.967359Z"
  }
}
```

</details>

<details>
<summary>PaymentSucceeded for the expired hold changes nothing: GET /api/v1/bookings/c1f4b136-4e9a-4584-9074-19c48efc449c → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c1f4b136-4e9a-4584-9074-19c48efc449c",
    "user_id": "4bfeb814-51c4-404d-a9f8-849588ad6a27",
    "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
    "seat_ids": [
      "dea9ebb1-5630-48af-a34c-9dac893a1a99"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:16:52.967359Z",
    "hold_seconds_remaining": 0,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:16:22.191519Z",
    "updated_at": "2026-12-22T10:16:22.967359Z"
  }
}
```

</details>

<details>
<summary>still held on a second read: GET /api/v1/bookings/c1f4b136-4e9a-4584-9074-19c48efc449c → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c1f4b136-4e9a-4584-9074-19c48efc449c",
    "user_id": "4bfeb814-51c4-404d-a9f8-849588ad6a27",
    "event_id": "8eaf43cd-1720-4b9e-ab44-69e87655d239",
    "seat_ids": [
      "dea9ebb1-5630-48af-a34c-9dac893a1a99"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:16:52.967359Z",
    "hold_seconds_remaining": 0,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:16:22.191519Z",
    "updated_at": "2026-12-22T10:16:22.967359Z"
  }
}
```

</details>
