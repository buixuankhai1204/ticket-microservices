# T9 setup: five held bookings with a pending attempt each (stub mode)

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register owner | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin publishes an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list seats | `GET /api/v1/events/{{event}}/seats?limit=10` | anonymous | 200 | 200 | ✅ |
| owner books a seat for A | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking A is held | `GET /api/v1/bookings/{{bookingA}}` | user | 200 | 200 | ✅ |
| owner starts checkout for A | `POST /api/v1/bookings/{{bookingA}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for A | `GET /api/v1/payments?booking_id={{bookingA}}` | user | 200 | 200 | ✅ |
| owner pays A by vnpay | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner books a seat for B | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking B is held | `GET /api/v1/bookings/{{bookingB}}` | user | 200 | 200 | ✅ |
| owner starts checkout for B | `POST /api/v1/bookings/{{bookingB}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for B | `GET /api/v1/payments?booking_id={{bookingB}}` | user | 200 | 200 | ✅ |
| owner pays B by card | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner books a seat for C | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking C is held | `GET /api/v1/bookings/{{bookingC}}` | user | 200 | 200 | ✅ |
| owner starts checkout for C | `POST /api/v1/bookings/{{bookingC}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for C | `GET /api/v1/payments?booking_id={{bookingC}}` | user | 200 | 200 | ✅ |
| owner pays C by card | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner books a seat for D | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking D is held | `GET /api/v1/bookings/{{bookingD}}` | user | 200 | 200 | ✅ |
| owner starts checkout for D | `POST /api/v1/bookings/{{bookingD}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for D | `GET /api/v1/payments?booking_id={{bookingD}}` | user | 200 | 200 | ✅ |
| owner pays D by card | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner books a seat for E | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking E is held | `GET /api/v1/bookings/{{bookingE}}` | user | 200 | 200 | ✅ |
| owner starts checkout for E | `POST /api/v1/bookings/{{bookingE}}/checkout` | user | 202 | 202 | ✅ |
| payable attempt appears for E | `GET /api/v1/payments?booking_id={{bookingE}}` | user | 200 | 200 | ✅ |
| owner pays E by card | `POST /api/v1/payments` | user | 201 | 201 | ✅ |
| owner cancels booking C | `POST /api/v1/bookings/{{bookingC}}/cancel` | user | 200 | 200 | ✅ |
| the attempt of C is cancelled | `GET /api/v1/payments/{{paymentC}}` | user | 200 | 200 | ✅ |

<details>
<summary>register owner: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-t9-231afffd@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "email": "e2e-t9-231afffd@example.com"
  }
}
```

</details>

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t9-231afffd@example.com",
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
    "name": "T9 webhooks 231afffd",
    "description": "payment evidence",
    "venue": "Test Arena",
    "starts_at": "2031-01-01T19:00:00Z",
    "ends_at": "2031-01-01T22:00:00Z",
    "layout": {
      "sections": [
        {
          "name": "A",
          "rows": 1,
          "seats_per_row": 6,
          "price_minor": 5000
        }
      ]
    }
  },
  "response": {
    "event": {
      "id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
      "name": "T9 webhooks 231afffd",
      "description": "payment evidence",
      "venue": "Test Arena",
      "starts_at": "2031-01-01T19:00:00Z",
      "ends_at": "2031-01-01T22:00:00Z",
      "created_at": "2026-12-22T11:43:22.78999867Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 6
  }
}
```

</details>

<details>
<summary>list seats: GET /api/v1/events/a18959cc-7215-4582-9d22-9bc0e75b4ca7/seats?limit=10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "3fa3b814-7942-4bd0-bac2-0c7ea20bd028",
        "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
        "section": "A",
        "row": "1",
        "number": "1",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "328663be-2343-4288-b03f-fccf7fb83bbf",
        "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
        "section": "A",
        "row": "1",
        "number": "2",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "9c6c8bae-50bb-427f-84c3-49d46ecda105",
        "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
        "section": "A",
        "row": "1",
        "number": "3",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "e5f8f069-ff7a-4c4a-9f19-3c620462db53",
        "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
        "section": "A",
        "row": "1",
        "number": "4",
        "status": "available",
        "price_minor": 5000
      },
      {
        "id": "3c4f3e8f-46a8-4704-b432-2bed43a25338",
        "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
        "section": "A",
        "row": "1",
        "number": "5",
        "status": "available",
        "price_minor": 5000
      }
    ],
    "pagination": {
      "limit": 10,
      "offset": 0,
      "total": 6,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>owner books a seat for A: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "3fa3b814-7942-4bd0-bac2-0c7ea20bd028"
    ]
  },
  "response": {
    "id": "b9726a28-ee47-41b9-b29c-55f24f22d5eb",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "3fa3b814-7942-4bd0-bac2-0c7ea20bd028"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:43:22.875155795Z",
    "updated_at": "2026-12-22T11:43:22.875155795Z"
  }
}
```

</details>

<details>
<summary>booking A is held: GET /api/v1/bookings/b9726a28-ee47-41b9-b29c-55f24f22d5eb → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "b9726a28-ee47-41b9-b29c-55f24f22d5eb",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "3fa3b814-7942-4bd0-bac2-0c7ea20bd028"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:24.260071Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:22.875155Z",
    "updated_at": "2026-12-22T11:43:24.260071Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for A: POST /api/v1/bookings/b9726a28-ee47-41b9-b29c-55f24f22d5eb/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "b9726a28-ee47-41b9-b29c-55f24f22d5eb",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "3fa3b814-7942-4bd0-bac2-0c7ea20bd028"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:24.260071Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:22.875155Z",
    "updated_at": "2026-12-22T11:43:24.913628421Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for A: GET /api/v1/payments?booking_id=b9726a28-ee47-41b9-b29c-55f24f22d5eb → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "6ca05e3c-3774-449a-82f7-25f70347ddc3",
        "booking_id": "b9726a28-ee47-41b9-b29c-55f24f22d5eb",
        "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T11:53:24.260071Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:43:25.75085Z",
        "updated_at": "2026-12-22T11:43:25.75085Z"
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
<summary>owner pays A by vnpay: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "b9726a28-ee47-41b9-b29c-55f24f22d5eb",
    "method": "vnpay"
  },
  "response": {
    "id": "6ca05e3c-3774-449a-82f7-25f70347ddc3",
    "booking_id": "b9726a28-ee47-41b9-b29c-55f24f22d5eb",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:53:24.260071Z",
    "session_expires_at": "2026-12-22T11:53:24.260071Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/6ca05e3c-3774-449a-82f7-25f70347ddc3",
    "created_at": "2026-12-22T11:43:25.75085Z",
    "updated_at": "2026-12-22T11:43:26.961207422Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for B: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "328663be-2343-4288-b03f-fccf7fb83bbf"
    ]
  },
  "response": {
    "id": "251714a2-72fb-440c-8617-a305f947354d",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "328663be-2343-4288-b03f-fccf7fb83bbf"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:43:26.971366172Z",
    "updated_at": "2026-12-22T11:43:26.971366172Z"
  }
}
```

</details>

<details>
<summary>booking B is held: GET /api/v1/bookings/251714a2-72fb-440c-8617-a305f947354d → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "251714a2-72fb-440c-8617-a305f947354d",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "328663be-2343-4288-b03f-fccf7fb83bbf"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:28.268481Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:26.971366Z",
    "updated_at": "2026-12-22T11:43:28.268481Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for B: POST /api/v1/bookings/251714a2-72fb-440c-8617-a305f947354d/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "251714a2-72fb-440c-8617-a305f947354d",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "328663be-2343-4288-b03f-fccf7fb83bbf"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:28.268481Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:26.971366Z",
    "updated_at": "2026-12-22T11:43:29.016095340Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for B: GET /api/v1/payments?booking_id=251714a2-72fb-440c-8617-a305f947354d → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "bbfa383d-6207-448d-a65d-13892f81528a",
        "booking_id": "251714a2-72fb-440c-8617-a305f947354d",
        "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T11:53:28.268481Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:43:29.769663Z",
        "updated_at": "2026-12-22T11:43:29.769663Z"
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
<summary>owner pays B by card: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "251714a2-72fb-440c-8617-a305f947354d",
    "method": "card"
  },
  "response": {
    "id": "bbfa383d-6207-448d-a65d-13892f81528a",
    "booking_id": "251714a2-72fb-440c-8617-a305f947354d",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:53:28.268481Z",
    "session_expires_at": "2026-12-22T11:53:28.268481Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/bbfa383d-6207-448d-a65d-13892f81528a",
    "created_at": "2026-12-22T11:43:29.769663Z",
    "updated_at": "2026-12-22T11:43:31.056159549Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for C: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "9c6c8bae-50bb-427f-84c3-49d46ecda105"
    ]
  },
  "response": {
    "id": "c6283cb2-8be1-42a5-8677-24bade6d407f",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "9c6c8bae-50bb-427f-84c3-49d46ecda105"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:43:31.064241258Z",
    "updated_at": "2026-12-22T11:43:31.064241258Z"
  }
}
```

</details>

<details>
<summary>booking C is held: GET /api/v1/bookings/c6283cb2-8be1-42a5-8677-24bade6d407f → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c6283cb2-8be1-42a5-8677-24bade6d407f",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "9c6c8bae-50bb-427f-84c3-49d46ecda105"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:32.281922Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:31.064241Z",
    "updated_at": "2026-12-22T11:43:32.281922Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for C: POST /api/v1/bookings/c6283cb2-8be1-42a5-8677-24bade6d407f/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "c6283cb2-8be1-42a5-8677-24bade6d407f",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "9c6c8bae-50bb-427f-84c3-49d46ecda105"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:32.281922Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:31.064241Z",
    "updated_at": "2026-12-22T11:43:33.121261884Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for C: GET /api/v1/payments?booking_id=c6283cb2-8be1-42a5-8677-24bade6d407f → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "8bc667fa-2d8b-4a66-b95e-262f96311b10",
        "booking_id": "c6283cb2-8be1-42a5-8677-24bade6d407f",
        "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T11:53:32.281922Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:43:33.78789Z",
        "updated_at": "2026-12-22T11:43:33.78789Z"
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
<summary>owner pays C by card: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "c6283cb2-8be1-42a5-8677-24bade6d407f",
    "method": "card"
  },
  "response": {
    "id": "8bc667fa-2d8b-4a66-b95e-262f96311b10",
    "booking_id": "c6283cb2-8be1-42a5-8677-24bade6d407f",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:53:32.281922Z",
    "session_expires_at": "2026-12-22T11:53:32.281922Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/8bc667fa-2d8b-4a66-b95e-262f96311b10",
    "created_at": "2026-12-22T11:43:33.78789Z",
    "updated_at": "2026-12-22T11:43:35.166185176Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for D: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "e5f8f069-ff7a-4c4a-9f19-3c620462db53"
    ]
  },
  "response": {
    "id": "77775468-e94a-45b1-bb03-48e58b26204c",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "e5f8f069-ff7a-4c4a-9f19-3c620462db53"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:43:35.176184718Z",
    "updated_at": "2026-12-22T11:43:35.176184718Z"
  }
}
```

</details>

<details>
<summary>booking D is held: GET /api/v1/bookings/77775468-e94a-45b1-bb03-48e58b26204c → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "77775468-e94a-45b1-bb03-48e58b26204c",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "e5f8f069-ff7a-4c4a-9f19-3c620462db53"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:36.295592Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:35.176184Z",
    "updated_at": "2026-12-22T11:43:36.295592Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for D: POST /api/v1/bookings/77775468-e94a-45b1-bb03-48e58b26204c/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "77775468-e94a-45b1-bb03-48e58b26204c",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "e5f8f069-ff7a-4c4a-9f19-3c620462db53"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:36.295592Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:35.176184Z",
    "updated_at": "2026-12-22T11:43:37.228165469Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for D: GET /api/v1/payments?booking_id=77775468-e94a-45b1-bb03-48e58b26204c → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "abec5f37-fdb1-45d5-a86f-93b99554d6b6",
        "booking_id": "77775468-e94a-45b1-bb03-48e58b26204c",
        "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T11:53:36.295592Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:43:37.810046Z",
        "updated_at": "2026-12-22T11:43:37.810046Z"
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
<summary>owner pays D by card: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "77775468-e94a-45b1-bb03-48e58b26204c",
    "method": "card"
  },
  "response": {
    "id": "abec5f37-fdb1-45d5-a86f-93b99554d6b6",
    "booking_id": "77775468-e94a-45b1-bb03-48e58b26204c",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:53:36.295592Z",
    "session_expires_at": "2026-12-22T11:53:36.295592Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/abec5f37-fdb1-45d5-a86f-93b99554d6b6",
    "created_at": "2026-12-22T11:43:37.810046Z",
    "updated_at": "2026-12-22T11:43:39.266216928Z"
  }
}
```

</details>

<details>
<summary>owner books a seat for E: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "3c4f3e8f-46a8-4704-b432-2bed43a25338"
    ]
  },
  "response": {
    "id": "51d207bb-1e89-4a25-84f9-c1f373a3899a",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "3c4f3e8f-46a8-4704-b432-2bed43a25338"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "payment_required": false,
    "discount": null,
    "created_at": "2026-12-22T11:43:39.278105053Z",
    "updated_at": "2026-12-22T11:43:39.278105053Z"
  }
}
```

</details>

<details>
<summary>booking E is held: GET /api/v1/bookings/51d207bb-1e89-4a25-84f9-c1f373a3899a → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "51d207bb-1e89-4a25-84f9-c1f373a3899a",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "3c4f3e8f-46a8-4704-b432-2bed43a25338"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:40.306303Z",
    "hold_seconds_remaining": 599,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:39.278105Z",
    "updated_at": "2026-12-22T11:43:40.306303Z"
  }
}
```

</details>

<details>
<summary>owner starts checkout for E: POST /api/v1/bookings/51d207bb-1e89-4a25-84f9-c1f373a3899a/checkout → 202</summary>

```json
{
  "request": null,
  "response": {
    "id": "51d207bb-1e89-4a25-84f9-c1f373a3899a",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "3c4f3e8f-46a8-4704-b432-2bed43a25338"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:40.306303Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:39.278105Z",
    "updated_at": "2026-12-22T11:43:41.311987304Z"
  }
}
```

</details>

<details>
<summary>payable attempt appears for E: GET /api/v1/payments?booking_id=51d207bb-1e89-4a25-84f9-c1f373a3899a → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "7f7e0249-85de-4f63-88fb-b94f1ced6a2f",
        "booking_id": "51d207bb-1e89-4a25-84f9-c1f373a3899a",
        "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
        "amount_minor": 5000,
        "currency": "VND",
        "status": "payable",
        "attempt": 1,
        "hold_expires_at": "2026-12-22T11:53:40.306303Z",
        "refund_status": "none",
        "created_at": "2026-12-22T11:43:41.818815Z",
        "updated_at": "2026-12-22T11:43:41.818815Z"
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
<summary>owner pays E by card: POST /api/v1/payments → 201</summary>

```json
{
  "request": {
    "booking_id": "51d207bb-1e89-4a25-84f9-c1f373a3899a",
    "method": "card"
  },
  "response": {
    "id": "7f7e0249-85de-4f63-88fb-b94f1ced6a2f",
    "booking_id": "51d207bb-1e89-4a25-84f9-c1f373a3899a",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:53:40.306303Z",
    "session_expires_at": "2026-12-22T11:53:40.306303Z",
    "refund_status": "none",
    "redirect_url": "http://localhost:8000/api/v1/payment-webhooks/stub/7f7e0249-85de-4f63-88fb-b94f1ced6a2f",
    "created_at": "2026-12-22T11:43:41.818815Z",
    "updated_at": "2026-12-22T11:43:43.346805722Z"
  }
}
```

</details>

<details>
<summary>owner cancels booking C: POST /api/v1/bookings/c6283cb2-8be1-42a5-8677-24bade6d407f/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c6283cb2-8be1-42a5-8677-24bade6d407f",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "9c6c8bae-50bb-427f-84c3-49d46ecda105"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:31.064241Z",
    "updated_at": "2026-12-22T11:43:43.355827347Z"
  }
}
```

</details>

<details>
<summary>the attempt of C is cancelled: GET /api/v1/payments/8bc667fa-2d8b-4a66-b95e-262f96311b10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "8bc667fa-2d8b-4a66-b95e-262f96311b10",
    "booking_id": "c6283cb2-8be1-42a5-8677-24bade6d407f",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "cancelled",
    "attempt": 1,
    "failure_reason": "booking_cancelled",
    "hold_expires_at": "2026-12-22T11:53:32.281922Z",
    "session_expires_at": "2026-12-22T11:53:32.281922Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:43:33.78789Z",
    "updated_at": "2026-12-22T11:43:43.825203Z"
  }
}
```

</details>

# T9 stub webhook (stub mode)

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| stub webhook with a wrong signature is refused | `POST /api/v1/payment-webhooks/stub` | anonymous | 400 | 400 | ✅ |
| the refused webhook left D pending | `GET /api/v1/payments/abec5f37-fdb1-45d5-a86f-93b99554d6b6` | user | 200 | 200 | ✅ |
| stub webhook settles D as succeeded | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| the same stub webhook again changes nothing | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| D is succeeded | `GET /api/v1/payments/abec5f37-fdb1-45d5-a86f-93b99554d6b6` | user | 200 | 200 | ✅ |
| booking D is confirmed | `GET /api/v1/bookings/77775468-e94a-45b1-bb03-48e58b26204c` | user | 200 | 200 | ✅ |
| stub webhook fails E | `POST /api/v1/payment-webhooks/stub` | anonymous | 303 | 303 | ✅ |
| booking E is still held | `GET /api/v1/bookings/51d207bb-1e89-4a25-84f9-c1f373a3899a` | user | 200 | 200 | ✅ |
| E is failed | `GET /api/v1/payments/7f7e0249-85de-4f63-88fb-b94f1ced6a2f` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t9-231afffd@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>stub webhook with a wrong signature is refused: POST /api/v1/payment-webhooks/stub → 400</summary>

```json
{
  "request": {
    "payment_id": "abec5f37-fdb1-45d5-a86f-93b99554d6b6",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": {
    "error": "invalid webhook"
  }
}
```

</details>

<details>
<summary>the refused webhook left D pending: GET /api/v1/payments/abec5f37-fdb1-45d5-a86f-93b99554d6b6 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "abec5f37-fdb1-45d5-a86f-93b99554d6b6",
    "booking_id": "77775468-e94a-45b1-bb03-48e58b26204c",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:53:36.295592Z",
    "session_expires_at": "2026-12-22T11:53:36.295592Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:43:37.810046Z",
    "updated_at": "2026-12-22T11:43:39.267296Z"
  }
}
```

</details>

<details>
<summary>stub webhook settles D as succeeded: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "abec5f37-fdb1-45d5-a86f-93b99554d6b6",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>the same stub webhook again changes nothing: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "abec5f37-fdb1-45d5-a86f-93b99554d6b6",
    "outcome": "succeed",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>D is succeeded: GET /api/v1/payments/abec5f37-fdb1-45d5-a86f-93b99554d6b6 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "abec5f37-fdb1-45d5-a86f-93b99554d6b6",
    "booking_id": "77775468-e94a-45b1-bb03-48e58b26204c",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:53:36.295592Z",
    "session_expires_at": "2026-12-22T11:53:36.295592Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:43:37.810046Z",
    "updated_at": "2026-12-22T11:43:45.54405Z"
  }
}
```

</details>

<details>
<summary>booking D is confirmed: GET /api/v1/bookings/77775468-e94a-45b1-bb03-48e58b26204c → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "77775468-e94a-45b1-bb03-48e58b26204c",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "e5f8f069-ff7a-4c4a-9f19-3c620462db53"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:35.176184Z",
    "updated_at": "2026-12-22T11:43:45.802057Z"
  }
}
```

</details>

<details>
<summary>stub webhook fails E: POST /api/v1/payment-webhooks/stub → 303</summary>

```json
{
  "request": {
    "payment_id": "7f7e0249-85de-4f63-88fb-b94f1ced6a2f",
    "outcome": "fail",
    "signature": "<redacted>"
  },
  "response": null
}
```

</details>

<details>
<summary>booking E is still held: GET /api/v1/bookings/51d207bb-1e89-4a25-84f9-c1f373a3899a → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "51d207bb-1e89-4a25-84f9-c1f373a3899a",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "3c4f3e8f-46a8-4704-b432-2bed43a25338"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:40.306303Z",
    "hold_seconds_remaining": 592,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:39.278105Z",
    "updated_at": "2026-12-22T11:43:41.311987Z"
  }
}
```

</details>

<details>
<summary>E is failed: GET /api/v1/payments/7f7e0249-85de-4f63-88fb-b94f1ced6a2f → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "7f7e0249-85de-4f63-88fb-b94f1ced6a2f",
    "booking_id": "51d207bb-1e89-4a25-84f9-c1f373a3899a",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "failed",
    "attempt": 1,
    "failure_reason": "provider_failed",
    "hold_expires_at": "2026-12-22T11:53:40.306303Z",
    "session_expires_at": "2026-12-22T11:53:40.306303Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:43:41.818815Z",
    "updated_at": "2026-12-22T11:43:47.591986Z"
  }
}
```

</details>

# T9 VNPay and Stripe webhooks (live mode with run-time secrets)

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| log in owner | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| booking A is still held | `GET /api/v1/bookings/b9726a28-ee47-41b9-b29c-55f24f22d5eb` | user | 200 | 200 | ✅ |
| booking B is still held | `GET /api/v1/bookings/251714a2-72fb-440c-8617-a305f947354d` | user | 200 | 200 | ✅ |
| VNPay IPN with a bad signature answers 97 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=6ca05e3c-3774-449a-82f7-25f70347ddc3&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| VNPay IPN for an unknown payment answers 01 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=00000000-0000-4000-8000-000000000001&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| VNPay IPN with a differing amount answers 04 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=6ca05e3c-3774-449a-82f7-25f70347ddc3&vnp_Amount=499900&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| A is still pending | `GET /api/v1/payments/6ca05e3c-3774-449a-82f7-25f70347ddc3` | user | 200 | 200 | ✅ |
| VNPay IPN settles A | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=6ca05e3c-3774-449a-82f7-25f70347ddc3&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| VNPay IPN replay answers 02 | `GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=6ca05e3c-3774-449a-82f7-25f70347ddc3&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted>` | anonymous | 200 | 200 | ✅ |
| A is succeeded | `GET /api/v1/payments/6ca05e3c-3774-449a-82f7-25f70347ddc3` | user | 200 | 200 | ✅ |
| booking A is confirmed by the PaymentSucceeded consumer | `GET /api/v1/bookings/b9726a28-ee47-41b9-b29c-55f24f22d5eb` | user | 200 | 200 | ✅ |
| Stripe webhook with a bad signature is refused | `POST /api/v1/payment-webhooks/stripe` | anonymous | 400 | 400 | ✅ |
| Stripe webhook with a differing amount is refused | `POST /api/v1/payment-webhooks/stripe` | anonymous | 400 | 400 | ✅ |
| B is still pending | `GET /api/v1/payments/bbfa383d-6207-448d-a65d-13892f81528a` | user | 200 | 200 | ✅ |
| Stripe webhook settles B | `POST /api/v1/payment-webhooks/stripe` | anonymous | 200 | 200 | ✅ |
| the same Stripe event again changes nothing | `POST /api/v1/payment-webhooks/stripe` | anonymous | 200 | 200 | ✅ |
| B is succeeded | `GET /api/v1/payments/bbfa383d-6207-448d-a65d-13892f81528a` | user | 200 | 200 | ✅ |
| booking B is confirmed | `GET /api/v1/bookings/251714a2-72fb-440c-8617-a305f947354d` | user | 200 | 200 | ✅ |
| a late Stripe success arrives for the cancelled attempt C | `POST /api/v1/payment-webhooks/stripe` | anonymous | 200 | 200 | ✅ |
| C is succeeded and marked for refund | `GET /api/v1/payments/8bc667fa-2d8b-4a66-b95e-262f96311b10` | user | 200 | 200 | ✅ |
| booking C stays cancelled | `GET /api/v1/bookings/c6283cb2-8be1-42a5-8677-24bade6d407f` | user | 200 | 200 | ✅ |

<details>
<summary>log in owner: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-t9-231afffd@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>booking A is still held: GET /api/v1/bookings/b9726a28-ee47-41b9-b29c-55f24f22d5eb → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "b9726a28-ee47-41b9-b29c-55f24f22d5eb",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "3fa3b814-7942-4bd0-bac2-0c7ea20bd028"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:24.260071Z",
    "hold_seconds_remaining": 557,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:22.875155Z",
    "updated_at": "2026-12-22T11:43:24.913628Z"
  }
}
```

</details>

<details>
<summary>booking B is still held: GET /api/v1/bookings/251714a2-72fb-440c-8617-a305f947354d → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "251714a2-72fb-440c-8617-a305f947354d",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "328663be-2343-4288-b03f-fccf7fb83bbf"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-22T11:53:28.268481Z",
    "hold_seconds_remaining": 561,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:26.971366Z",
    "updated_at": "2026-12-22T11:43:29.016095Z"
  }
}
```

</details>

<details>
<summary>VNPay IPN with a bad signature answers 97: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=6ca05e3c-3774-449a-82f7-25f70347ddc3&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

```json
{
  "request": null,
  "response": {
    "RspCode": "97",
    "Message": "Invalid signature"
  }
}
```

</details>

<details>
<summary>VNPay IPN for an unknown payment answers 01: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=00000000-0000-4000-8000-000000000001&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

```json
{
  "request": null,
  "response": {
    "RspCode": "01",
    "Message": "Order not found"
  }
}
```

</details>

<details>
<summary>VNPay IPN with a differing amount answers 04: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=6ca05e3c-3774-449a-82f7-25f70347ddc3&vnp_Amount=499900&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

```json
{
  "request": null,
  "response": {
    "RspCode": "04",
    "Message": "Invalid amount"
  }
}
```

</details>

<details>
<summary>A is still pending: GET /api/v1/payments/6ca05e3c-3774-449a-82f7-25f70347ddc3 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "6ca05e3c-3774-449a-82f7-25f70347ddc3",
    "booking_id": "b9726a28-ee47-41b9-b29c-55f24f22d5eb",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:53:24.260071Z",
    "session_expires_at": "2026-12-22T11:53:24.260071Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:43:25.75085Z",
    "updated_at": "2026-12-22T11:43:26.964787Z"
  }
}
```

</details>

<details>
<summary>VNPay IPN settles A: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=6ca05e3c-3774-449a-82f7-25f70347ddc3&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

```json
{
  "request": null,
  "response": {
    "RspCode": "00",
    "Message": "Confirm Success"
  }
}
```

</details>

<details>
<summary>VNPay IPN replay answers 02: GET /api/v1/payment-webhooks/vnpay?vnp_TmnCode=TMN&vnp_TxnRef=6ca05e3c-3774-449a-82f7-25f70347ddc3&vnp_Amount=500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000001&vnp_SecureHash=<redacted> → 200</summary>

```json
{
  "request": null,
  "response": {
    "RspCode": "02",
    "Message": "Order already confirmed"
  }
}
```

</details>

<details>
<summary>A is succeeded: GET /api/v1/payments/6ca05e3c-3774-449a-82f7-25f70347ddc3 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "6ca05e3c-3774-449a-82f7-25f70347ddc3",
    "booking_id": "b9726a28-ee47-41b9-b29c-55f24f22d5eb",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "vnpay",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:53:24.260071Z",
    "session_expires_at": "2026-12-22T11:53:24.260071Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:43:25.75085Z",
    "updated_at": "2026-12-22T11:44:07.077488Z"
  }
}
```

</details>

<details>
<summary>booking A is confirmed by the PaymentSucceeded consumer: GET /api/v1/bookings/b9726a28-ee47-41b9-b29c-55f24f22d5eb → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "b9726a28-ee47-41b9-b29c-55f24f22d5eb",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "3fa3b814-7942-4bd0-bac2-0c7ea20bd028"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:22.875155Z",
    "updated_at": "2026-12-22T11:44:07.362080Z"
  }
}
```

</details>

<details>
<summary>Stripe webhook with a bad signature is refused: POST /api/v1/payment-webhooks/stripe → 400</summary>

```json
{
  "request": {
    "id": "evt_bad_signature_231afffd",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "bbfa383d-6207-448d-a65d-13892f81528a",
        "payment_status": "paid",
        "amount_total": 5000,
        "currency": "vnd"
      }
    }
  },
  "response": {
    "error": "invalid webhook"
  }
}
```

</details>

<details>
<summary>Stripe webhook with a differing amount is refused: POST /api/v1/payment-webhooks/stripe → 400</summary>

```json
{
  "request": {
    "id": "evt_bad_amount_231afffd",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "bbfa383d-6207-448d-a65d-13892f81528a",
        "payment_status": "paid",
        "amount_total": 5001,
        "currency": "vnd"
      }
    }
  },
  "response": {
    "error": "invalid webhook"
  }
}
```

</details>

<details>
<summary>B is still pending: GET /api/v1/payments/bbfa383d-6207-448d-a65d-13892f81528a → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "bbfa383d-6207-448d-a65d-13892f81528a",
    "booking_id": "251714a2-72fb-440c-8617-a305f947354d",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "pending",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:53:28.268481Z",
    "session_expires_at": "2026-12-22T11:53:28.268481Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:43:29.769663Z",
    "updated_at": "2026-12-22T11:43:31.056965Z"
  }
}
```

</details>

<details>
<summary>Stripe webhook settles B: POST /api/v1/payment-webhooks/stripe → 200</summary>

```json
{
  "request": {
    "id": "evt_settle_b_231afffd",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "bbfa383d-6207-448d-a65d-13892f81528a",
        "payment_status": "paid",
        "amount_total": 5000,
        "currency": "vnd"
      }
    }
  },
  "response": {
    "received": true
  }
}
```

</details>

<details>
<summary>the same Stripe event again changes nothing: POST /api/v1/payment-webhooks/stripe → 200</summary>

```json
{
  "request": {
    "id": "evt_settle_b_231afffd",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "bbfa383d-6207-448d-a65d-13892f81528a",
        "payment_status": "paid",
        "amount_total": 5000,
        "currency": "vnd"
      }
    }
  },
  "response": {
    "received": true
  }
}
```

</details>

<details>
<summary>B is succeeded: GET /api/v1/payments/bbfa383d-6207-448d-a65d-13892f81528a → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "bbfa383d-6207-448d-a65d-13892f81528a",
    "booking_id": "251714a2-72fb-440c-8617-a305f947354d",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "hold_expires_at": "2026-12-22T11:53:28.268481Z",
    "session_expires_at": "2026-12-22T11:53:28.268481Z",
    "refund_status": "none",
    "created_at": "2026-12-22T11:43:29.769663Z",
    "updated_at": "2026-12-22T11:44:09.150217Z"
  }
}
```

</details>

<details>
<summary>booking B is confirmed: GET /api/v1/bookings/251714a2-72fb-440c-8617-a305f947354d → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "251714a2-72fb-440c-8617-a305f947354d",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "328663be-2343-4288-b03f-fccf7fb83bbf"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:26.971366Z",
    "updated_at": "2026-12-22T11:44:09.369961Z"
  }
}
```

</details>

<details>
<summary>a late Stripe success arrives for the cancelled attempt C: POST /api/v1/payment-webhooks/stripe → 200</summary>

```json
{
  "request": {
    "id": "evt_late_c_231afffd",
    "type": "checkout.session.completed",
    "data": {
      "object": {
        "id": "cs_evidence",
        "client_reference_id": "8bc667fa-2d8b-4a66-b95e-262f96311b10",
        "payment_status": "paid",
        "amount_total": 5000,
        "currency": "vnd"
      }
    }
  },
  "response": {
    "received": true
  }
}
```

</details>

<details>
<summary>C is succeeded and marked for refund: GET /api/v1/payments/8bc667fa-2d8b-4a66-b95e-262f96311b10 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "8bc667fa-2d8b-4a66-b95e-262f96311b10",
    "booking_id": "c6283cb2-8be1-42a5-8677-24bade6d407f",
    "ticketed_event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "amount_minor": 5000,
    "currency": "VND",
    "method": "card",
    "status": "succeeded",
    "attempt": 1,
    "failure_reason": "booking_cancelled",
    "hold_expires_at": "2026-12-22T11:53:32.281922Z",
    "session_expires_at": "2026-12-22T11:53:32.281922Z",
    "refund_status": "pending",
    "created_at": "2026-12-22T11:43:33.78789Z",
    "updated_at": "2026-12-22T11:44:11.202035Z"
  }
}
```

</details>

<details>
<summary>booking C stays cancelled: GET /api/v1/bookings/c6283cb2-8be1-42a5-8677-24bade6d407f → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "c6283cb2-8be1-42a5-8677-24bade6d407f",
    "user_id": "df77b1e9-22ca-48af-9294-deb7fa461766",
    "event_id": "a18959cc-7215-4582-9d22-9bc0e75b4ca7",
    "seat_ids": [
      "9c6c8bae-50bb-427f-84c3-49d46ecda105"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 5000,
    "total_minor": 5000,
    "payment_required": true,
    "discount": null,
    "created_at": "2026-12-22T11:43:31.064241Z",
    "updated_at": "2026-12-22T11:43:43.355827Z"
  }
}
```

</details>

## How this was run

Environment: `ticket-env.py up 550-booking-payments-t9 --services payment,booking,user,event` with `PAYMENTS_ENABLED=true`, `PAYMENT_PROVIDER_MODE=stub` and a run-time `PAYMENT_STUB_SECRET` for the first two scenarios, then the same `up` with `PAYMENT_PROVIDER_MODE=live`, `VNPAY_TMN_CODE`, and run-time `VNPAY_HASH_SECRET`, `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` for the third. Payments are created in stub mode, whose rows the live service then settles. The bookings are created before the stack is recreated in live mode and their holds last 10 minutes, so the whole run must finish within that time; the live scenario starts by checking that bookings A and B are still held and fails there if a hold ran out.

[`run.sh`](run.sh) runs everything and calls [`gen.py`](gen.py), which writes each scenario from the payment ids of the earlier steps and signs with the secrets `run.sh` generated with `openssl rand`. No secret or signature is committed, signature fields and the `vnp_SecureHash` query value are redacted in this report, and the generated scenario files are not committed because they carry those run-time signatures. `scripts/evidence.py` gained `headers`, `form`, `no_redirect` and the `EVIDENCE_UID` variable for this.
