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
    "email": "e2e-42635d51@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "email": "e2e-42635d51@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-42635d51@example.com",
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
    "name": "T4 confirm 42635d51",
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
      "id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
      "name": "T4 confirm 42635d51",
      "description": "payment confirm evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T10:37:11.258982888Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/63eaef40-2073-49e7-bf17-3f1b138721c7/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "83f7a4aa-abe1-4f3c-82ab-7bce312a9e67",
        "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "22143b43-fe50-49e6-b827-a29f2a87a72e",
        "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "5ebb5a7f-69f8-4365-b32b-6a7ffb0aab94",
        "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "b8291901-f9a8-42ae-9fa1-0cd59ad14853",
        "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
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
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "83f7a4aa-abe1-4f3c-82ab-7bce312a9e67"
    ]
  },
  "response": {
    "id": "7d0483a6-78aa-4deb-91da-79e4dd67ed28",
    "user_id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "83f7a4aa-abe1-4f3c-82ab-7bce312a9e67"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:37:11.269339721Z",
    "updated_at": "2026-12-22T10:37:11.269339721Z"
  }
}
```

</details>

<details>
<summary>booking is held and priced: GET /api/v1/bookings/7d0483a6-78aa-4deb-91da-79e4dd67ed28 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "7d0483a6-78aa-4deb-91da-79e4dd67ed28",
    "user_id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "83f7a4aa-abe1-4f3c-82ab-7bce312a9e67"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:37:42.448534Z",
    "hold_seconds_remaining": 29,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:37:11.269339Z",
    "updated_at": "2026-12-22T10:37:12.448534Z"
  }
}
```

</details>

<details>
<summary>a plain confirm is refused when payment is required: POST /api/v1/bookings/7d0483a6-78aa-4deb-91da-79e4dd67ed28/confirm → 409</summary>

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
<summary>PaymentSucceeded confirms the held booking: GET /api/v1/bookings/7d0483a6-78aa-4deb-91da-79e4dd67ed28 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "7d0483a6-78aa-4deb-91da-79e4dd67ed28",
    "user_id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "83f7a4aa-abe1-4f3c-82ab-7bce312a9e67"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:37:11.269339Z",
    "updated_at": "2026-12-22T10:37:18.267930Z"
  }
}
```

</details>

<details>
<summary>confirm again answers 200: POST /api/v1/bookings/7d0483a6-78aa-4deb-91da-79e4dd67ed28/confirm → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "7d0483a6-78aa-4deb-91da-79e4dd67ed28",
    "user_id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "83f7a4aa-abe1-4f3c-82ab-7bce312a9e67"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:37:11.269339Z",
    "updated_at": "2026-12-22T10:37:18.267930Z"
  }
}
```

</details>

<details>
<summary>owner books a second seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "22143b43-fe50-49e6-b827-a29f2a87a72e"
    ]
  },
  "response": {
    "id": "11af34ee-ce84-45a9-86dd-4896f5f0c151",
    "user_id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "22143b43-fe50-49e6-b827-a29f2a87a72e"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:37:19.334404961Z",
    "updated_at": "2026-12-22T10:37:19.334404961Z"
  }
}
```

</details>

<details>
<summary>second booking is held: GET /api/v1/bookings/11af34ee-ce84-45a9-86dd-4896f5f0c151 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "11af34ee-ce84-45a9-86dd-4896f5f0c151",
    "user_id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "22143b43-fe50-49e6-b827-a29f2a87a72e"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:37:49.966927Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:37:19.334404Z",
    "updated_at": "2026-12-22T10:37:19.966927Z"
  }
}
```

</details>

<details>
<summary>second hold runs out: GET /api/v1/bookings/11af34ee-ce84-45a9-86dd-4896f5f0c151 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "11af34ee-ce84-45a9-86dd-4896f5f0c151",
    "user_id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "22143b43-fe50-49e6-b827-a29f2a87a72e"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:37:49.966927Z",
    "hold_seconds_remaining": 0,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:37:19.334404Z",
    "updated_at": "2026-12-22T10:37:19.966927Z"
  }
}
```

</details>

<details>
<summary>owner books a third seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "5ebb5a7f-69f8-4365-b32b-6a7ffb0aab94"
    ]
  },
  "response": {
    "id": "777f4eb4-c027-4b1b-b0d8-d6b38037128f",
    "user_id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "5ebb5a7f-69f8-4365-b32b-6a7ffb0aab94"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:37:49.540034419Z",
    "updated_at": "2026-12-22T10:37:49.540034419Z"
  }
}
```

</details>

<details>
<summary>third booking is held: GET /api/v1/bookings/777f4eb4-c027-4b1b-b0d8-d6b38037128f → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "777f4eb4-c027-4b1b-b0d8-d6b38037128f",
    "user_id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "5ebb5a7f-69f8-4365-b32b-6a7ffb0aab94"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:38:20.568173Z",
    "hold_seconds_remaining": 29,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:37:49.540034Z",
    "updated_at": "2026-12-22T10:37:50.568173Z"
  }
}
```

</details>

<details>
<summary>PaymentSucceeded for the third booking, sent after the expired one, confirms it: GET /api/v1/bookings/777f4eb4-c027-4b1b-b0d8-d6b38037128f → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "777f4eb4-c027-4b1b-b0d8-d6b38037128f",
    "user_id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "5ebb5a7f-69f8-4365-b32b-6a7ffb0aab94"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:37:49.540034Z",
    "updated_at": "2026-12-22T10:37:54.121816Z"
  }
}
```

</details>

<details>
<summary>the expired hold is still held after its PaymentSucceeded was read: GET /api/v1/bookings/11af34ee-ce84-45a9-86dd-4896f5f0c151 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "11af34ee-ce84-45a9-86dd-4896f5f0c151",
    "user_id": "c5cb9380-5522-40fb-95bc-eab0d8bdc74f",
    "event_id": "63eaef40-2073-49e7-bf17-3f1b138721c7",
    "seat_ids": [
      "22143b43-fe50-49e6-b827-a29f2a87a72e"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:37:49.966927Z",
    "hold_seconds_remaining": 0,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:37:19.334404Z",
    "updated_at": "2026-12-22T10:37:19.966927Z"
  }
}
```

</details>

## How this was run

Environment: `python3 scripts/ticket-env.py up 550-booking-payments-t4 --services booking --set PAYMENTS_ENABLED=true --set BOOKING_HOLD_TIMEOUT=30 --set BOOKING_REAPER_INTERVAL=3600`, then `python3 scripts/ticket-env.py add 550-booking-payments-t4 user event`.

Then `docs/epics/550-booking-payments/evidence/T4/run.sh 550-booking-payments-t4`. It starts `inject.py` in the background, runs `scenario.json`, and waits for the injector. The injector reads the booking DB and publishes a `PaymentSucceeded` (key = booking id, header `event_type`) to `payment.events` through the broker container's console producer, in this order, waiting after each one until `kafka-consumer-groups.sh --describe` shows lag 0 for `booking-service-PaymentSucceeded`:

1. the first held booking, 4 seconds after it is seen held (the scenario's plain confirm has already answered 409);
2. the second booking once its 30 second hold has expired (a no-op);
3. the third booking, which the scenario waits to see `confirmed` before it reads the second booking again.

Because step 3 is published only after the lag of step 2 reached 0, the second booking's last read happens after its event was consumed.

### Injector output

```
injected PaymentSucceeded for 7d0483a6-78aa-4deb-91da-79e4dd67ed28 17:37:18
group booking-service-PaymentSucceeded has lag 0 on payment.events 17:37:19
injected PaymentSucceeded for 11af34ee-ce84-45a9-86dd-4896f5f0c151 17:37:51
group booking-service-PaymentSucceeded has lag 0 on payment.events 17:37:52
injected PaymentSucceeded for 777f4eb4-c027-4b1b-b0d8-d6b38037128f 17:37:54
group booking-service-PaymentSucceeded has lag 0 on payment.events 17:37:55
```

### Consumer log lines

```
2026-12-22T10:32:19.033619Z saga event processed booking-service-PaymentSucceeded b2f65eb2-619f-49e7-b8e9-b33137c9c657
2026-12-22T10:35:13.007431Z saga event processed booking-service-PaymentSucceeded 327844bc-e3a8-4b4c-b72c-44ba026ace03
2026-12-22T10:35:46.544559Z saga event processed booking-service-PaymentSucceeded 2c264e55-e1ff-484b-a04a-f30733ac439d
2026-12-22T10:37:18.269596Z saga event processed booking-service-PaymentSucceeded 7d0483a6-78aa-4deb-91da-79e4dd67ed28
2026-12-22T10:37:50.876353Z saga event processed booking-service-PaymentSucceeded 11af34ee-ce84-45a9-86dd-4896f5f0c151
2026-12-22T10:37:54.123399Z saga event processed booking-service-PaymentSucceeded 777f4eb4-c027-4b1b-b0d8-d6b38037128f
```
