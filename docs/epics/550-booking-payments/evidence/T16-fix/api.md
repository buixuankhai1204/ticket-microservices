# T16-fix: the default local stack still serves the stub page

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin publishes an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list seats | `GET /api/v1/events/{{event}}/seats?limit=2` | anonymous | 200 | 200 | ✅ |
| book a seat | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking is held | `GET /api/v1/bookings/{{booking}}` | user | 200 | 200 | ✅ |
| check out | `POST /api/v1/bookings/{{booking}}/checkout` | user | 202 | 202 | ✅ |
| payment is payable | `GET /api/v1/payments?booking_id={{booking}}` | user | 200 | 200 | ✅ |
| start a VNPay payment | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| stub page is served | `GET /api/v1/payment-webhooks/stub/{{payment}}` | anonymous | 200 | 200 | ✅ |

<details>
<summary>register: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-9e91b398@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "81875cc5-adcb-4d0d-8e57-2c6988b9c1d8",
    "email": "e2e-9e91b398@example.com"
  }
}
```

</details>

<details>
<summary>log in: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-9e91b398@example.com",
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
    "name": "T16 9e91b398",
    "description": "payment evidence",
    "venue": "Test Arena",
    "starts_at": "2031-01-01T19:00:00Z",
    "ends_at": "2031-01-01T22:00:00Z",
    "layout": {
      "sections": [
        {
          "name": "A",
          "rows": 1,
          "seats_per_row": 2,
          "price_minor": 5000
        }
      ]
    }
  },
  "response": {
    "event": {
      "id": "99de1dc9-cb26-4a0b-a655-f43f2648a5f1",
      "name": "T16 9e91b398",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-23T08:35:13.197101875Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 2
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/99de1dc9-cb26-4a0b-a655-f43f2648a5f1/seats?limit=2 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "942fc7ed-16d8-4c52-88a7-993e786b2b1d",
        "event_id": "99de1dc9-cb26-4a0b-a655-f43f2648a5f1",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "1f9c6e2b-7456-491e-86b4-14249b3d6f33",
        "event_id": "99de1dc9-cb26-4a0b-a655-f43f2648a5f1",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      }
    ],
    "pagination": {
      "limit": 2,
      "offset": 0,
      "total": 2,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>book a seat: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "99de1dc9-cb26-4a0b-a655-f43f2648a5f1",
    "seat_ids": [
      "942fc7ed-16d8-4c52-88a7-993e786b2b1d"
    ]
  },
  "response": {
    "id": "3cad6e87-0a2e-4eb3-b4e3-1aff30533e56",
    "user_id": "81875cc5-adcb-4d0d-8e57-2c6988b9c1d8",
    "event_id": "99de1dc9-cb26-4a0b-a655-f43f2648a5f1",
    "seat_ids": [
      "942fc7ed-16d8-4c52-88a7-993e786b2b1d"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-23T08:35:13.228281Z",
    "updated_at": "2026-12-23T08:35:13.228281Z"
  }
}
```

</details>

<details>
<summary>booking is held: GET /api/v1/bookings/3cad6e87-0a2e-4eb3-b4e3-1aff30533e56 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "3cad6e87-0a2e-4eb3-b4e3-1aff30533e56",
    "user_id": "81875cc5-adcb-4d0d-8e57-2c6988b9c1d8",
    "event_id": "99de1dc9-cb26-4a0b-a655-f43f2648a5f1",
    "seat_ids": [
      "942fc7ed-16d8-4c52-88a7-993e786b2b1d"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T08:45:14.251576Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T08:35:13.228281Z",
    "updated_at": "2026-12-23T08:35:14.251576Z"
  }
}
```

</details>

<details>
<summary>check out: POST /api/v1/bookings/3cad6e87-0a2e-4eb3-b4e3-1aff30533e56/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "3cad6e87-0a2e-4eb3-b4e3-1aff30533e56",
    "user_id": "81875cc5-adcb-4d0d-8e57-2c6988b9c1d8",
    "event_id": "99de1dc9-cb26-4a0b-a655-f43f2648a5f1",
    "seat_ids": [
      "942fc7ed-16d8-4c52-88a7-993e786b2b1d"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T08:45:14.251576Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-23T08:35:13.228281Z",
    "updated_at": "2026-12-23T08:35:15.275799834Z"
  }
}
```

</details>

<details>
<summary>payment is payable: GET /api/v1/payments?booking_id=3cad6e87-0a2e-4eb3-b4e3-1aff30533e56 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "576d0ce1-4e36-459a-afd8-1ad925ad5711",
        "booking_id": "3cad6e87-0a2e-4eb3-b4e3-1aff30533e56",
        "ticketed_event_id": "99de1dc9-cb26-4a0b-a655-f43f2648a5f1",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-23T08:45:14.251576Z",
        "refund_status": "none",
        "refund_attempts": 0,
        "reconcile_attempts": 0,
        "created_at": "2026-12-23T08:35:15.748387Z",
        "updated_at": "2026-12-23T08:35:15.748387Z"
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
<summary>start a VNPay payment: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "3cad6e87-0a2e-4eb3-b4e3-1aff30533e56",
    "method": "vnpay"
  },
  "response": {
    "id": "576d0ce1-4e36-459a-afd8-1ad925ad5711",
    "booking_id": "3cad6e87-0a2e-4eb3-b4e3-1aff30533e56",
    "ticketed_event_id": "99de1dc9-cb26-4a0b-a655-f43f2648a5f1",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-23T08:45:14.251576Z",
    "session_expires_at": "2026-12-23T08:45:14.251576Z",
    "refund_status": "none",
    "refund_attempts": 0,
    "reconcile_attempts": 0,
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/576d0ce1-4e36-459a-afd8-1ad925ad5711",
    "created_at": "2026-12-23T08:35:15.748387Z",
    "updated_at": "2026-12-23T08:35:17.32401996Z"
  }
}
```

</details>

<details>
<summary>stub page is served: GET /api/v1/payment-webhooks/stub/576d0ce1-4e36-459a-afd8-1ad925ad5711 → 200</summary>

The response body:

```html
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Stub payment</title></head>
<body><main><h1>Stub payment page</h1><p>Payment 576d0ce1-4e36-459a-afd8-1ad925ad5711</p>
<form method="post" action="/api/v1/payment-webhooks/stub"><input type="hidden" name="payment_id" value="576d0ce1-4e36-459a-afd8-1ad925ad5711"><input type="hidden" name="outcome" value="succeed"><input type="hidden" name="signature" value="<redacted>"><button type="submit">succeed</button></form>
<form method="post" action="/api/v1/payment-webhooks/stub"><input type="hidden" name="payment_id" value="576d0ce1-4e36-459a-afd8-1ad925ad5711"><input type="hidden" name="outcome" value="fail"><input type="hidden" name="signature" value="<redacted>"><button type="submit">fail</button></form>
<form method="post" action="/api/v1/payment-webhooks/stub"><input type="hidden" name="payment_id" value="576d0ce1-4e36-459a-afd8-1ad925ad5711"><input type="hidden" name="outcome" value="expire"><input type="hidden" name="signature" value="<redacted>"><button type="submit">expire</button></form>
</main></body></html>
```

</details>

## Where this ran

Ticket environment `550-booking-payments-t16-fix`, started with `python3 scripts/ticket-env.py up 550-booking-payments-t16-fix --services payment,booking,event,user` and no `--set`. The payment-service container (`tkt-550-booking-payments-t16-fix-payment-service-1`) had:

```
PAYMENT_ENV=development
PAYMENT_PROVIDER_MODE=stub
```
