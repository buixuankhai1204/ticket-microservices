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
    "email": "e2e-b3b66798@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "email": "e2e-b3b66798@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-b3b66798@example.com",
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
    "name": "T4 confirm b3b66798",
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
      "id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
      "name": "T4 confirm b3b66798",
      "description": "payment confirm evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-25T02:37:12.285608342Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/85cb62df-3c3d-48de-b6ff-fe84dbdb4233/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "70ada10b-4eb4-4d0b-a9e1-848fc404de4f",
        "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "4419e272-fa35-49c8-9b19-cc6e175ffdfe",
        "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "631ddf83-a43e-4a36-a6a4-7d4214d77193",
        "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "fdaf8e9a-ee24-4694-925d-4bb48b519f2f",
        "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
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
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "70ada10b-4eb4-4d0b-a9e1-848fc404de4f"
    ]
  },
  "response": {
    "id": "d254f64a-86a4-44f6-9440-6d9f6ae207c1",
    "user_id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "70ada10b-4eb4-4d0b-a9e1-848fc404de4f"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-25T02:37:12.300022842Z",
    "updated_at": "2026-12-25T02:37:12.300022842Z"
  }
}
```

</details>

<details>
<summary>booking is held and priced: GET /api/v1/bookings/d254f64a-86a4-44f6-9440-6d9f6ae207c1 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d254f64a-86a4-44f6-9440-6d9f6ae207c1",
    "user_id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "70ada10b-4eb4-4d0b-a9e1-848fc404de4f"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-25T02:37:58.357290Z",
    "hold_seconds_remaining": 44,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:37:12.300022Z",
    "updated_at": "2026-12-25T02:37:13.357290Z"
  }
}
```

</details>

<details>
<summary>a plain confirm is refused when payment is required: POST /api/v1/bookings/d254f64a-86a4-44f6-9440-6d9f6ae207c1/confirm → 409</summary>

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
<summary>PaymentSucceeded confirms the held booking: GET /api/v1/bookings/d254f64a-86a4-44f6-9440-6d9f6ae207c1 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d254f64a-86a4-44f6-9440-6d9f6ae207c1",
    "user_id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "70ada10b-4eb4-4d0b-a9e1-848fc404de4f"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:37:12.300022Z",
    "updated_at": "2026-12-25T02:37:14.933721Z"
  }
}
```

</details>

<details>
<summary>confirm again answers 200: POST /api/v1/bookings/d254f64a-86a4-44f6-9440-6d9f6ae207c1/confirm → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d254f64a-86a4-44f6-9440-6d9f6ae207c1",
    "user_id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "70ada10b-4eb4-4d0b-a9e1-848fc404de4f"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:37:12.300022Z",
    "updated_at": "2026-12-25T02:37:14.933721Z"
  }
}
```

</details>

<details>
<summary>owner books a second seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "4419e272-fa35-49c8-9b19-cc6e175ffdfe"
    ]
  },
  "response": {
    "id": "5521f2a0-73a4-49ac-9db5-6f961c9cd57b",
    "user_id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "4419e272-fa35-49c8-9b19-cc6e175ffdfe"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-25T02:37:16.411208052Z",
    "updated_at": "2026-12-25T02:37:16.411208052Z"
  }
}
```

</details>

<details>
<summary>second booking is held: GET /api/v1/bookings/5521f2a0-73a4-49ac-9db5-6f961c9cd57b → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "5521f2a0-73a4-49ac-9db5-6f961c9cd57b",
    "user_id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "4419e272-fa35-49c8-9b19-cc6e175ffdfe"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-25T02:38:02.371628Z",
    "hold_seconds_remaining": 43,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:37:16.411208Z",
    "updated_at": "2026-12-25T02:37:17.371628Z"
  }
}
```

</details>

<details>
<summary>second hold runs out: GET /api/v1/bookings/5521f2a0-73a4-49ac-9db5-6f961c9cd57b → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "5521f2a0-73a4-49ac-9db5-6f961c9cd57b",
    "user_id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "4419e272-fa35-49c8-9b19-cc6e175ffdfe"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-25T02:38:02.371628Z",
    "hold_seconds_remaining": 0,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:37:16.411208Z",
    "updated_at": "2026-12-25T02:37:17.371628Z"
  }
}
```

</details>

<details>
<summary>owner books a third seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "631ddf83-a43e-4a36-a6a4-7d4214d77193"
    ]
  },
  "response": {
    "id": "d4578325-766a-4001-8b00-516f96b2818e",
    "user_id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "631ddf83-a43e-4a36-a6a4-7d4214d77193"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-25T02:38:02.901776838Z",
    "updated_at": "2026-12-25T02:38:02.901776838Z"
  }
}
```

</details>

<details>
<summary>third booking is held: GET /api/v1/bookings/d4578325-766a-4001-8b00-516f96b2818e → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d4578325-766a-4001-8b00-516f96b2818e",
    "user_id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "631ddf83-a43e-4a36-a6a4-7d4214d77193"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-25T02:38:49.034668Z",
    "hold_seconds_remaining": 44,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:38:02.901776Z",
    "updated_at": "2026-12-25T02:38:04.034668Z"
  }
}
```

</details>

<details>
<summary>PaymentSucceeded for the third booking, sent after the expired one, confirms it: GET /api/v1/bookings/d4578325-766a-4001-8b00-516f96b2818e → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "d4578325-766a-4001-8b00-516f96b2818e",
    "user_id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "631ddf83-a43e-4a36-a6a4-7d4214d77193"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:38:02.901776Z",
    "updated_at": "2026-12-25T02:38:09.584692Z"
  }
}
```

</details>

<details>
<summary>the expired hold is still held after its PaymentSucceeded was read: GET /api/v1/bookings/5521f2a0-73a4-49ac-9db5-6f961c9cd57b → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "5521f2a0-73a4-49ac-9db5-6f961c9cd57b",
    "user_id": "767e0818-c381-4da5-97a7-a281b783ea0f",
    "event_id": "85cb62df-3c3d-48de-b6ff-fe84dbdb4233",
    "seat_ids": [
      "4419e272-fa35-49c8-9b19-cc6e175ffdfe"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-25T02:38:02.371628Z",
    "hold_seconds_remaining": 0,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-25T02:37:16.411208Z",
    "updated_at": "2026-12-25T02:37:17.371628Z"
  }
}
```

</details>

## How this was run

[`run.sh`](run.sh) `<env id>` starts a fresh environment and runs [`scenario.json`](scenario.json):

```
ticket-env.py up <env id> --services booking,event,user --fresh
  --set PAYMENTS_ENABLED=true
  --set BOOKING_HOLD_TIMEOUT=45
  --set BOOKING_REAPER_INTERVAL=3600
```

It starts `inject.py` in the background, runs the scenario, and waits for the injector. The injector reads the booking DB and the booking-service access log and publishes a `PaymentSucceeded` (key = booking id, header `event_type`) to `payment.events` through the broker container's console producer. After each one it waits until `kafka-consumer-groups.sh --describe` shows lag 0 for `booking-service-PaymentSucceeded`:

1. the first held booking, once the access log shows the scenario's plain confirm answered 409;
2. the second booking, once its 45 second hold has expired (a no-op);
3. the third booking, once the access log shows the scenario has read it again after it was held. The scenario then waits to see it `confirmed` before it reads the second booking.

Because step 3 is published only after the lag of step 2 reached 0, the second booking's last read happens after its event was consumed.

### Injector output

```
injected PaymentSucceeded for d254f64a-86a4-44f6-9440-6d9f6ae207c1 09:37:15
group booking-service-PaymentSucceeded has lag 0 on payment.events 09:37:16
injected PaymentSucceeded for 5521f2a0-73a4-49ac-9db5-6f961c9cd57b 09:38:03
group booking-service-PaymentSucceeded has lag 0 on payment.events 09:38:04
injected PaymentSucceeded for d4578325-766a-4001-8b00-516f96b2818e 09:38:09
group booking-service-PaymentSucceeded has lag 0 on payment.events 09:38:10
```

### Consumer log lines

```
2026-12-25T02:37:14.934928Z saga event processed booking-service-PaymentSucceeded d254f64a-86a4-44f6-9440-6d9f6ae207c1
2026-12-25T02:38:03.297149Z saga event processed booking-service-PaymentSucceeded 5521f2a0-73a4-49ac-9db5-6f961c9cd57b
2026-12-25T02:38:09.586269Z saga event processed booking-service-PaymentSucceeded d4578325-766a-4001-8b00-516f96b2818e
```
