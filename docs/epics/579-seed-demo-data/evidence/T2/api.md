# T2: the calls the activity seed makes

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| seeded confirmed bookings | `GET /api/v1/admin/bookings?status=confirmed&limit=5` | admin | 200 | 200 | ✅ |
| seeded held bookings | `GET /api/v1/admin/bookings?status=held&limit=5` | admin | 200 | 200 | ✅ |
| seeded cancelled bookings | `GET /api/v1/admin/bookings?status=cancelled&limit=5` | admin | 200 | 200 | ✅ |
| register | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| log in | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| find a seeded event | `GET /api/v1/admin/events?q=Midnight%20Premiere` | admin | 200 | 200 | ✅ |
| seat map | `GET /api/v1/events/{{event}}/seats?limit=100` | anonymous | 200 | 200 | ✅ |
| book seat a | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking a is held | `GET /api/v1/bookings/{{booking_a}}` | user | 200 | 200 | ✅ |
| confirm booking a | `POST /api/v1/bookings/{{booking_a}}/confirm` | user | 200 | 200 | ✅ |
| book seat b | `POST /api/v1/bookings` | user | 202 | 202 | ✅ |
| booking b is held | `GET /api/v1/bookings/{{booking_b}}` | user | 200 | 200 | ✅ |
| cancel booking b | `POST /api/v1/bookings/{{booking_b}}/cancel` | user | 200 | 200 | ✅ |
| own bookings | `GET /api/v1/bookings` | user | 200 | 200 | ✅ |
| event menu | `GET /api/v1/products/events/{{event}}/menu` | anonymous | 200 | 200 | ✅ |
| order on the confirmed booking | `POST /api/v1/product-orders` | user | 201 | 201 | ✅ |
| order on an unknown booking reference | `POST /api/v1/product-orders` | user | 409 | 409 | ✅ |
| own orders | `GET /api/v1/product-orders` | user | 200 | 200 | ✅ |

<details>
<summary>seeded confirmed bookings: GET /api/v1/admin/bookings?status=confirmed&limit=5 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "85bee79b-a654-4668-915f-4bd493fb956f",
        "user_id": "6397f695-5a02-4391-9eb8-40a5b7b50928",
        "event_id": "68a263c8-4593-4e95-a7bd-64bb527d20b2",
        "seat_ids": [
          "5b19f3e5-ecfc-473c-85f5-c76b98e8a937",
          "8f2638e5-c6cf-4974-83bd-08532d6e7382"
        ],
        "status": "confirmed",
        "failure_reason": null,
        "hold_expires_at": null,
        "hold_seconds_remaining": null,
        "subtotal_minor": 100000,
        "total_minor": 100000,
        "discount": null,
        "created_at": "2026-12-23T03:12:46.238394Z",
        "updated_at": "2026-12-23T03:12:48.258739Z",
        "cancelled_by": null,
        "cancel_note": null,
        "checked_in_at": null,
        "checked_in_by": null
      },
      {
        "id": "f891dfde-a233-4fdf-aef2-28a145e7dd43",
        "user_id": "6397f695-5a02-4391-9eb8-40a5b7b50928",
        "event_id": "6a8c7deb-3740-44bb-b32c-965ac40cc5fa",
        "seat_ids": [
          "8be2ed01-9fce-4466-862e-5d46f6564147"
        ],
        "status": "confirmed",
        "failure_reason": null,
        "hold_expires_at": null,
        "hold_seconds_remaining": null,
        "subtotal_minor": 25000,
        "total_minor": 25000,
        "discount": null,
        "created_at": "2026-12-23T03:12:44.214732Z",
        "updated_at": "2026-12-23T03:12:46.233069Z",
        "cancelled_by": null,
        "cancel_note": null,
        "checked_in_at": null,
        "checked_in_by": null
      },
      {
        "id": "3a2e3944-e697-4d50-8371-c15c7ca06f7c",
        "user_id": "b3b3f201-ad51-4389-8e99-d64921ef02e4",
        "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
        "seat_ids": [
          "eb78d2e2-9a70-4386-9a47-96d68cca5a15",
          "cdbb7c7f-628d-41d6-8da6-f93faa2bf9d4",
          "5877320c-e319-4aa3-9174-631abbdb65a4"
        ],
        "status": "confirmed",
        "failure_reason": null,
        "hold_expires_at": null,
        "hold_seconds_remaining": null,
        "subtotal_minor": 45000,
        "total_minor": 45000,
        "discount": null,
        "created_at": "2026-12-23T03:12:42.141867Z",
        "updated_at": "2026-12-23T03:12:44.161749Z",
        "cancelled_by": null,
        "cancel_note": null,
        "checked_in_at": null,
        "checked_in_by": null
      },
      {
        "id": "36e0ad08-5f56-4493-b2c1-05c27c3de453",
        "user_id": "b3b3f201-ad51-4389-8e99-d64921ef02e4",
        "event_id": "a1c8b174-2120-4574-9f14-962c2499c2f6",
        "seat_ids": [
          "0cb82860-6374-43eb-ac5f-4398ed7acef4",
          "5044aaa9-39e4-4034-b2b4-108c06d607f6"
        ],
        "status": "confirmed",
        "failure_reason": null,
        "hold_expires_at": null,
        "hold_seconds_remaining": null,
        "subtotal_minor": 140000,
        "total_minor": 140000,
        "discount": null,
        "created_at": "2026-12-23T03:12:40.106291Z",
        "updated_at": "2026-12-23T0
```

</details>

<details>
<summary>seeded held bookings: GET /api/v1/admin/bookings?status=held&limit=5 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "eb2ad22c-7970-4a99-b848-04013db72257",
        "user_id": "89c44ed6-1909-46c8-9581-45e035dfa5e0",
        "event_id": "a1c8b174-2120-4574-9f14-962c2499c2f6",
        "seat_ids": [
          "a20ef0ca-82bc-4a89-96c4-4f8508382557"
        ],
        "status": "held",
        "failure_reason": null,
        "hold_expires_at": "2026-12-23T03:22:51.580910Z",
        "hold_seconds_remaining": 594,
        "subtotal_minor": 70000,
        "total_minor": 70000,
        "discount": null,
        "created_at": "2026-12-23T03:12:50.334134Z",
        "updated_at": "2026-12-23T03:12:51.580910Z",
        "cancelled_by": null,
        "cancel_note": null,
        "checked_in_at": null,
        "checked_in_by": null
      },
      {
        "id": "effa8c62-86be-4722-bd02-1dc63fd3fbe2",
        "user_id": "89c44ed6-1909-46c8-9581-45e035dfa5e0",
        "event_id": "47ef8fe7-e418-4d44-aed7-46e3e1bf142d",
        "seat_ids": [
          "8793dff4-7ca5-4b05-934a-02c6ed5ba006",
          "86349795-e39f-4c08-adb8-dc42ee386301",
          "05cbbe68-b105-44ec-a27d-9338f7304c4f"
        ],
        "status": "held",
        "failure_reason": null,
        "hold_expires_at": "2026-12-23T03:22:49.573767Z",
        "hold_seconds_remaining": 592,
        "subtotal_minor": 90000,
        "total_minor": 90000,
        "discount": null,
        "created_at": "2026-12-23T03:12:48.307131Z",
        "updated_at": "2026-12-23T03:12:49.573767Z",
        "cancelled_by": null,
        "cancel_note": null,
        "checked_in_at": null,
        "checked_in_by": null
      }
    ],
    "pagination": {
      "limit": 5,
      "offset": 0,
      "total": 2,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>seeded cancelled bookings: GET /api/v1/admin/bookings?status=cancelled&limit=5 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "754b235f-9802-46b5-bff5-b46a9fa9b145",
        "user_id": "f07c21b3-8b72-4129-a2f7-a443736ba3ba",
        "event_id": "6a8c7deb-3740-44bb-b32c-965ac40cc5fa",
        "seat_ids": [
          "4e1d72a2-e922-42d7-a913-e19d2e02ac1c",
          "ad82dc77-bb4c-4c98-af0e-5b8db0e06336",
          "049b1947-f217-4789-9cfa-7e758ebd32d1"
        ],
        "status": "cancelled",
        "failure_reason": "user_cancelled",
        "hold_expires_at": null,
        "hold_seconds_remaining": null,
        "subtotal_minor": 75000,
        "total_minor": 75000,
        "discount": null,
        "created_at": "2026-12-23T03:12:54.445703Z",
        "updated_at": "2026-12-23T03:12:56.466088Z",
        "cancelled_by": null,
        "cancel_note": null,
        "checked_in_at": null,
        "checked_in_by": null
      },
      {
        "id": "55ee574a-06f4-40ae-8d12-478df6c6e498",
        "user_id": "f07c21b3-8b72-4129-a2f7-a443736ba3ba",
        "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
        "seat_ids": [
          "353a33a6-8d08-4c89-8144-a90e1b579e48",
          "a69aedd9-2b43-4971-bebc-cf649086b1a6"
        ],
        "status": "cancelled",
        "failure_reason": "user_cancelled",
        "hold_expires_at": null,
        "hold_seconds_remaining": null,
        "subtotal_minor": 30000,
        "total_minor": 30000,
        "discount": null,
        "created_at": "2026-12-23T03:12:52.405769Z",
        "updated_at": "2026-12-23T03:12:54.434453Z",
        "cancelled_by": null,
        "cancel_note": null,
        "checked_in_at": null,
        "checked_in_by": null
      }
    ],
    "pagination": {
      "limit": 5,
      "offset": 0,
      "total": 2,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>register: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-1f6b0643@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "adc07632-6eee-4101-b346-7f8958544896",
    "email": "e2e-1f6b0643@example.com"
  }
}
```

</details>

<details>
<summary>log in: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-1f6b0643@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>find a seeded event: GET /api/v1/admin/events?q=Midnight%20Premiere → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "event": {
          "id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
          "name": "Midnight Premiere",
          "description": "Midnight Premiere at Galaxy Cinema, Hall 1.",
          "venue": "Galaxy Cinema, Hall 1",
          "starts_at": "2027-01-06T19:00:00Z",
          "ends_at": "2027-01-06T22:00:00Z",
          "created_at": "2026-12-23T03:12:31.599632Z",
          "status": "on_sale",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 64,
          "available": 60,
          "reserved": 0,
          "booked": 4
        }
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
<summary>seat map: GET /api/v1/events/c0e21ed8-f96a-465e-9d02-989f02345eb4/seats?limit=100 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "c762e7a5-ceda-4ad3-99bc-f381737eb784",
        "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
        "section": "Premium",
        "row": "1",
        "number": "1",
        "status": "booked",
        "price_minor": 15000
      },
      {
        "id": "eb78d2e2-9a70-4386-9a47-96d68cca5a15",
        "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
        "section": "Premium",
        "row": "1",
        "number": "2",
        "status": "booked",
        "price_minor": 15000
      },
      {
        "id": "cdbb7c7f-628d-41d6-8da6-f93faa2bf9d4",
        "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
        "section": "Premium",
        "row": "1",
        "number": "3",
        "status": "booked",
        "price_minor": 15000
      },
      {
        "id": "5877320c-e319-4aa3-9174-631abbdb65a4",
        "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
        "section": "Premium",
        "row": "1",
        "number": "4",
        "status": "booked",
        "price_minor": 15000
      },
      {
        "id": "353a33a6-8d08-4c89-8144-a90e1b579e48",
        "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
        "section": "Premium",
        "row": "1",
        "number": "5",
        "status": "available",
        "price_minor": 15000
      }
    ],
    "pagination": {
      "limit": 100,
      "offset": 0,
      "total": 64,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>book seat a: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
    "seat_ids": [
      "9e63d3a1-1e27-4069-9c10-6cb99f55a7c1"
    ]
  },
  "response": {
    "id": "0bf9d819-b67a-4d08-90ed-97650a634345",
    "user_id": "adc07632-6eee-4101-b346-7f8958544896",
    "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
    "seat_ids": [
      "9e63d3a1-1e27-4069-9c10-6cb99f55a7c1"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "discount": null,
    "created_at": "2026-12-23T03:12:57.115989760Z",
    "updated_at": "2026-12-23T03:12:57.115989760Z"
  }
}
```

</details>

<details>
<summary>booking a is held: GET /api/v1/bookings/0bf9d819-b67a-4d08-90ed-97650a634345 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "0bf9d819-b67a-4d08-90ed-97650a634345",
    "user_id": "adc07632-6eee-4101-b346-7f8958544896",
    "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
    "seat_ids": [
      "9e63d3a1-1e27-4069-9c10-6cb99f55a7c1"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T03:22:58.099281Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 9000,
    "total_minor": 9000,
    "discount": null,
    "created_at": "2026-12-23T03:12:57.115989Z",
    "updated_at": "2026-12-23T03:12:58.099281Z"
  }
}
```

</details>

<details>
<summary>confirm booking a: POST /api/v1/bookings/0bf9d819-b67a-4d08-90ed-97650a634345/confirm → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "0bf9d819-b67a-4d08-90ed-97650a634345",
    "user_id": "adc07632-6eee-4101-b346-7f8958544896",
    "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
    "seat_ids": [
      "9e63d3a1-1e27-4069-9c10-6cb99f55a7c1"
    ],
    "status": "confirmed",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 9000,
    "total_minor": 9000,
    "discount": null,
    "created_at": "2026-12-23T03:12:57.115989Z",
    "updated_at": "2026-12-23T03:12:59.133481760Z"
  }
}
```

</details>

<details>
<summary>book seat b: POST /api/v1/bookings → 202</summary>

```json
{
  "request": {
    "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
    "seat_ids": [
      "ec94f495-fb06-4c03-9a91-7190c135d97e"
    ]
  },
  "response": {
    "id": "6399a080-3cb1-4e9d-83e3-76b65336b643",
    "user_id": "adc07632-6eee-4101-b346-7f8958544896",
    "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
    "seat_ids": [
      "ec94f495-fb06-4c03-9a91-7190c135d97e"
    ],
    "status": "pending",
    "failure_reason": null,
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": null,
    "total_minor": null,
    "discount": null,
    "created_at": "2026-12-23T03:12:59.138756344Z",
    "updated_at": "2026-12-23T03:12:59.138756344Z"
  }
}
```

</details>

<details>
<summary>booking b is held: GET /api/v1/bookings/6399a080-3cb1-4e9d-83e3-76b65336b643 → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "6399a080-3cb1-4e9d-83e3-76b65336b643",
    "user_id": "adc07632-6eee-4101-b346-7f8958544896",
    "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
    "seat_ids": [
      "ec94f495-fb06-4c03-9a91-7190c135d97e"
    ],
    "status": "held",
    "failure_reason": null,
    "hold_expires_at": "2026-12-23T03:23:00.107632Z",
    "hold_seconds_remaining": 598,
    "subtotal_minor": 9000,
    "total_minor": 9000,
    "discount": null,
    "created_at": "2026-12-23T03:12:59.138756Z",
    "updated_at": "2026-12-23T03:13:00.107632Z"
  }
}
```

</details>

<details>
<summary>cancel booking b: POST /api/v1/bookings/6399a080-3cb1-4e9d-83e3-76b65336b643/cancel → 200</summary>

```json
{
  "request": null,
  "response": {
    "id": "6399a080-3cb1-4e9d-83e3-76b65336b643",
    "user_id": "adc07632-6eee-4101-b346-7f8958544896",
    "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
    "seat_ids": [
      "ec94f495-fb06-4c03-9a91-7190c135d97e"
    ],
    "status": "cancelled",
    "failure_reason": "user_cancelled",
    "hold_expires_at": null,
    "hold_seconds_remaining": null,
    "subtotal_minor": 9000,
    "total_minor": 9000,
    "discount": null,
    "created_at": "2026-12-23T03:12:59.138756Z",
    "updated_at": "2026-12-23T03:13:01.152206511Z"
  }
}
```

</details>

<details>
<summary>own bookings: GET /api/v1/bookings → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "6399a080-3cb1-4e9d-83e3-76b65336b643",
        "user_id": "adc07632-6eee-4101-b346-7f8958544896",
        "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
        "seat_ids": [
          "ec94f495-fb06-4c03-9a91-7190c135d97e"
        ],
        "status": "cancelled",
        "failure_reason": "user_cancelled",
        "hold_expires_at": null,
        "hold_seconds_remaining": null,
        "subtotal_minor": 9000,
        "total_minor": 9000,
        "discount": null,
        "created_at": "2026-12-23T03:12:59.138756Z",
        "updated_at": "2026-12-23T03:13:01.152206Z"
      },
      {
        "id": "0bf9d819-b67a-4d08-90ed-97650a634345",
        "user_id": "adc07632-6eee-4101-b346-7f8958544896",
        "event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
        "seat_ids": [
          "9e63d3a1-1e27-4069-9c10-6cb99f55a7c1"
        ],
        "status": "confirmed",
        "failure_reason": null,
        "hold_expires_at": null,
        "hold_seconds_remaining": null,
        "subtotal_minor": 9000,
        "total_minor": 9000,
        "discount": null,
        "created_at": "2026-12-23T03:12:57.115989Z",
        "updated_at": "2026-12-23T03:12:59.133481Z"
      }
    ],
    "pagination": {
      "limit": 20,
      "offset": 0,
      "total": 2,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>event menu: GET /api/v1/products/events/c0e21ed8-f96a-465e-9d02-989f02345eb4/menu → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "product": {
          "id": "e7f2a221-f664-41e1-be7e-350ec7177aed",
          "sku": "DEMO-DRINK-2",
          "name": "Craft Cola",
          "description": "",
          "category": "drink",
          "price_minor": 3000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T03:12:31.647Z",
          "updated_at": "2026-12-23T03:12:31.647Z"
        },
        "inventory_id": "86bc860a-7e67-4370-8f78-f098bdc5b4f6",
        "unit_price_minor": 3000,
        "currency": "USD",
        "stock_available": 98,
        "in_stock": true
      },
      {
        "product": {
          "id": "97b10619-0798-4584-89c5-c54768f9ac1d",
          "sku": "DEMO-DRINK-1",
          "name": "Iced Lemon Tea",
          "description": "",
          "category": "drink",
          "price_minor": 2500,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T03:12:31.641Z",
          "updated_at": "2026-12-23T03:12:31.641Z"
        },
        "inventory_id": "5a7020f0-388b-44cd-8217-b91ef375dd86",
        "unit_price_minor": 2500,
        "currency": "USD",
        "stock_available": 99,
        "in_stock": true
      },
      {
        "product": {
          "id": "eeda0450-f00c-45f9-a66b-fb7717dd7604",
          "sku": "DEMO-FOOD-1",
          "name": "Chicken Banh Mi",
          "description": "",
          "category": "food",
          "price_minor": 4500,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T03:12:31.653Z",
          "updated_at": "2026-12-23T03:12:31.653Z"
        },
        "inventory_id": "e7dcdfd4-2ab8-4f9a-8a78-3ebf34334c7c",
        "unit_price_minor": 4500,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "afa67231-cdcd-4489-a4e5-620226233706",
          "sku": "DEMO-MERCH-1",
          "name": "Event T-Shirt",
          "description": "",
          "category": "merchandise",
          "price_minor": 25000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T03:12:31.669Z",
          "updated_at": "2026-12-23T03:12:31.669Z"
        },
        "inventory_id": "d381c1bc-b369-4f47-92ef-03ab460b7512",
        "unit_price_minor": 25000,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "a3a35d23-cc7b-4e75-b31b-860bfc27e7fd",
          "sku": "DEMO-SNACK-1",
          "name": "Caramel Popcorn",
          "description": "",
          "category": "snack",
          "price_minor": 5000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T03:12:31.663Z",
          "updated_at": "2026-12-23T03:12:31.663Z"
        },
        "inventory_id": "835d7717-9b25-49f9-bae5-323f19d348ff",
        "unit_price_minor": 50
```

</details>

<details>
<summary>order on the confirmed booking: POST /api/v1/product-orders → 201</summary>

```json
{
  "request": {
    "booking_id": "0bf9d819-b67a-4d08-90ed-97650a634345",
    "items": [
      {
        "product_id": "e7f2a221-f664-41e1-be7e-350ec7177aed",
        "quantity": 1
      }
    ]
  },
  "response": {
    "id": "992b4a61-02ca-4041-864c-f85a18410ee1",
    "booking_id": "0bf9d819-b67a-4d08-90ed-97650a634345",
    "ticketed_event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
    "status": "placed",
    "cancel_reason": null,
    "currency": "USD",
    "total_minor": 3000,
    "item_count": 1,
    "items": [
      {
        "product_id": "e7f2a221-f664-41e1-be7e-350ec7177aed",
        "name": "Craft Cola",
        "quantity": 1,
        "unit_price_minor": 3000,
        "line_total_minor": 3000
      }
    ],
    "created_at": "2026-12-23T03:13:01.161Z",
    "updated_at": "2026-12-23T03:13:01.161Z"
  }
}
```

</details>

<details>
<summary>order on an unknown booking reference: POST /api/v1/product-orders → 409</summary>

```json
{
  "request": {
    "booking_id": "00000000-0000-0000-0000-000000000000",
    "items": [
      {
        "product_id": "e7f2a221-f664-41e1-be7e-350ec7177aed",
        "quantity": 1
      }
    ]
  },
  "response": {
    "error": "booking not confirmed"
  }
}
```

</details>

<details>
<summary>own orders: GET /api/v1/product-orders → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "992b4a61-02ca-4041-864c-f85a18410ee1",
        "booking_id": "0bf9d819-b67a-4d08-90ed-97650a634345",
        "ticketed_event_id": "c0e21ed8-f96a-465e-9d02-989f02345eb4",
        "status": "placed",
        "cancel_reason": null,
        "currency": "USD",
        "total_minor": 3000,
        "item_count": 1,
        "items": [
          {
            "product_id": "e7f2a221-f664-41e1-be7e-350ec7177aed",
            "name": "Craft Cola",
            "quantity": 1,
            "unit_price_minor": 3000,
            "line_total_minor": 3000
          }
        ],
        "created_at": "2026-12-23T03:13:01.161Z",
        "updated_at": "2026-12-23T03:13:01.161Z"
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
