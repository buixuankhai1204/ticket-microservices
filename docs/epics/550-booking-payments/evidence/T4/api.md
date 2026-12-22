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
    "email": "e2e-820c96a5@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "email": "e2e-820c96a5@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-820c96a5@example.com",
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
    "name": "T4 confirm 820c96a5",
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
      "id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
      "name": "T4 confirm 820c96a5",
      "description": "payment confirm evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T10:50:31.557606216Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 4
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "bdd188b6-5b64-4370-b235-3455769cc4d5",
        "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "3bb5d22a-948c-45cf-b2cf-8d1b6cfc06cd",
        "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "8d0bf69f-6629-4d64-91aa-791147eadb28",
        "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "7d17ce58-769a-4cb7-bf28-8385cf92de56",
        "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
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
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "bdd188b6-5b64-4370-b235-3455769cc4d5"
    ]
  },
  "response": {
    "id": "ab2866c0-efb2-43f0-9b53-cdf610d3c029",
    "user_id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "bdd188b6-5b64-4370-b235-3455769cc4d5"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:50:31.709791342Z",
    "updated_at": "2026-12-22T10:50:31.709791342Z"
  }
}
```

</details>

<details>
<summary>booking is held and priced: GET /api/v1/bookings/ab2866c0-efb2-43f0-9b53-cdf610d3c029 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "ab2866c0-efb2-43f0-9b53-cdf610d3c029",
    "user_id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "bdd188b6-5b64-4370-b235-3455769cc4d5"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:51:02.506203Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:50:31.709791Z",
    "updated_at": "2026-12-22T10:50:32.506203Z"
  }
}
```

</details>

<details>
<summary>a plain confirm is refused when payment is required: POST /api/v1/bookings/ab2866c0-efb2-43f0-9b53-cdf610d3c029/confirm → 409</summary>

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
<summary>PaymentSucceeded confirms the held booking: GET /api/v1/bookings/ab2866c0-efb2-43f0-9b53-cdf610d3c029 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "ab2866c0-efb2-43f0-9b53-cdf610d3c029",
    "user_id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "bdd188b6-5b64-4370-b235-3455769cc4d5"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:50:31.709791Z",
    "updated_at": "2026-12-22T10:50:38.009093Z"
  }
}
```

</details>

<details>
<summary>confirm again answers 200: POST /api/v1/bookings/ab2866c0-efb2-43f0-9b53-cdf610d3c029/confirm → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "ab2866c0-efb2-43f0-9b53-cdf610d3c029",
    "user_id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "bdd188b6-5b64-4370-b235-3455769cc4d5"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:50:31.709791Z",
    "updated_at": "2026-12-22T10:50:38.009093Z"
  }
}
```

</details>

<details>
<summary>owner books a second seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "3bb5d22a-948c-45cf-b2cf-8d1b6cfc06cd"
    ]
  },
  "response": {
    "id": "9484614d-ba65-44cb-a782-baf7969011e9",
    "user_id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "3bb5d22a-948c-45cf-b2cf-8d1b6cfc06cd"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:50:39.783000345Z",
    "updated_at": "2026-12-22T10:50:39.783000345Z"
  }
}
```

</details>

<details>
<summary>second booking is held: GET /api/v1/bookings/9484614d-ba65-44cb-a782-baf7969011e9 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "9484614d-ba65-44cb-a782-baf7969011e9",
    "user_id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "3bb5d22a-948c-45cf-b2cf-8d1b6cfc06cd"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:51:11.535155Z",
    "hold_seconds_remaining": 29,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:50:39.783Z",
    "updated_at": "2026-12-22T10:50:41.535155Z"
  }
}
```

</details>

<details>
<summary>second hold runs out: GET /api/v1/bookings/9484614d-ba65-44cb-a782-baf7969011e9 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "9484614d-ba65-44cb-a782-baf7969011e9",
    "user_id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "3bb5d22a-948c-45cf-b2cf-8d1b6cfc06cd"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:51:11.535155Z",
    "hold_seconds_remaining": 0,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:50:39.783Z",
    "updated_at": "2026-12-22T10:50:41.535155Z"
  }
}
```

</details>

<details>
<summary>owner books a third seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "8d0bf69f-6629-4d64-91aa-791147eadb28"
    ]
  },
  "response": {
    "id": "7db50460-d8e8-49ec-8459-47da7e3108af",
    "user_id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "8d0bf69f-6629-4d64-91aa-791147eadb28"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T10:51:12.004251888Z",
    "updated_at": "2026-12-22T10:51:12.004251888Z"
  }
}
```

</details>

<details>
<summary>third booking is held: GET /api/v1/bookings/7db50460-d8e8-49ec-8459-47da7e3108af → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "7db50460-d8e8-49ec-8459-47da7e3108af",
    "user_id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "8d0bf69f-6629-4d64-91aa-791147eadb28"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:51:42.662353Z",
    "hold_seconds_remaining": 28,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:51:12.004251Z",
    "updated_at": "2026-12-22T10:51:12.662353Z"
  }
}
```

</details>

<details>
<summary>PaymentSucceeded for the third booking, sent after the expired one, confirms it: GET /api/v1/bookings/7db50460-d8e8-49ec-8459-47da7e3108af → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "7db50460-d8e8-49ec-8459-47da7e3108af",
    "user_id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "8d0bf69f-6629-4d64-91aa-791147eadb28"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:51:12.004251Z",
    "updated_at": "2026-12-22T10:51:17.746273Z"
  }
}
```

</details>

<details>
<summary>the expired hold is still held after its PaymentSucceeded was read: GET /api/v1/bookings/9484614d-ba65-44cb-a782-baf7969011e9 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "9484614d-ba65-44cb-a782-baf7969011e9",
    "user_id": "c5285588-93f1-4f95-987e-63161d5669a2",
    "event_id": "0cc47e28-5db6-4fd4-bb24-d279f8fbf8a4",
    "seat_ids": [
      "3bb5d22a-948c-45cf-b2cf-8d1b6cfc06cd"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T10:51:11.535155Z",
    "hold_seconds_remaining": 0,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T10:50:39.783Z",
    "updated_at": "2026-12-22T10:50:41.535155Z"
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
injected PaymentSucceeded for ab2866c0-efb2-43f0-9b53-cdf610d3c029 17:50:38
group booking-service-PaymentSucceeded has lag 0 on payment.events 17:50:39
injected PaymentSucceeded for 9484614d-ba65-44cb-a782-baf7969011e9 17:51:13
group booking-service-PaymentSucceeded has lag 0 on payment.events 17:51:15
injected PaymentSucceeded for 7db50460-d8e8-49ec-8459-47da7e3108af 17:51:18
group booking-service-PaymentSucceeded has lag 0 on payment.events 17:51:19
```

### Consumer log lines

```
2026-12-22T10:50:38.012529Z saga event processed booking-service-PaymentSucceeded ab2866c0-efb2-43f0-9b53-cdf610d3c029
2026-12-22T10:51:13.573531Z saga event processed booking-service-PaymentSucceeded 9484614d-ba65-44cb-a782-baf7969011e9
2026-12-22T10:51:17.749370Z saga event processed booking-service-PaymentSucceeded 7db50460-d8e8-49ec-8459-47da7e3108af
```
