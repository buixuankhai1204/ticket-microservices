# T1: the calls the catalog seed makes

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| register again | `POST /api/v1/auth/register` | anonymous | 400 | 400 | ✅ |
| log in | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| admin lists events | `GET /api/v1/admin/events?limit=100` | admin | 200 | 200 | ✅ |
| non-admin is refused the event list | `GET /api/v1/admin/events` | user | 403 | 403 | ✅ |
| admin reads inventory of the nil event | `GET /api/v1/products/events/00000000-0000-0000-0000-000000000000/inventory` | admin | 200 | 200 | ✅ |
| non-admin is refused the inventory | `GET /api/v1/products/events/00000000-0000-0000-0000-000000000000/inventory` | user | 403 | 403 | ✅ |
| create an event | `POST /api/v1/events` | admin | 201 | 201 | ✅ |
| list products | `GET /api/v1/products?limit=100&offset=0` | anonymous | 200 | 200 | ✅ |
| create a product | `POST /api/v1/products` | admin | 201 | 201 | ✅ |
| the same SKU is refused | `POST /api/v1/products` | admin | 409 | 409 | ✅ |
| set stock | `PUT /api/v1/products/events/{{event}}/inventory/{{product}}` | admin | 200 | 200 | ✅ |
| pause the event | `POST /api/v1/admin/events/{{event}}/pause` | admin | 200 | 200 | ✅ |
| cancel the event | `POST /api/v1/admin/events/{{event}}/cancel` | admin | 200 | 200 | ✅ |

<details>
<summary>register: POST /api/v1/auth/register → 201</summary>

```json
{
  "request": {
    "email": "e2e-02081732@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "668eea6a-8f4f-4a86-b40b-c7152130b864",
    "email": "e2e-02081732@example.com"
  }
}
```

</details>

<details>
<summary>register again: POST /api/v1/auth/register → 400</summary>

```json
{
  "request": {
    "email": "e2e-02081732@example.com",
    "password": "<redacted>"
  },
  "response": {
    "error": "email already registered"
  }
}
```

</details>

<details>
<summary>log in: POST /api/v1/auth/login → 200</summary>

```json
{
  "request": {
    "email": "e2e-02081732@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>admin lists events: GET /api/v1/admin/events?limit=100 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "event": {
          "id": "5d018fda-59b5-4a42-a5da-cf6686e06b0c",
          "name": "Winter Ballet",
          "description": "Winter Ballet at National Theatre.",
          "venue": "National Theatre",
          "starts_at": "2027-04-22T19:00:00Z",
          "ends_at": "2027-04-22T22:00:00Z",
          "created_at": "2026-12-23T02:49:21.230124Z",
          "status": "draft",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 70,
          "available": 70,
          "reserved": 0,
          "booked": 0
        }
      },
      {
        "event": {
          "id": "a0605d09-0aaf-4ba6-863f-6319efa4f111",
          "name": "Jazz on the Roof",
          "description": "Jazz on the Roof at Skyline Terrace.",
          "venue": "Skyline Terrace",
          "starts_at": "2027-04-02T19:00:00Z",
          "ends_at": "2027-04-02T22:00:00Z",
          "created_at": "2026-12-23T02:49:21.223395Z",
          "status": "cancelled",
          "cancel_reason": "The rooftop is closed for repairs"
        },
        "seats": {
          "capacity": 44,
          "available": 44,
          "reserved": 0,
          "booked": 0
        }
      },
      {
        "event": {
          "id": "19771eca-b826-4d8a-8388-6ed583f9e453",
          "name": "Comedy Gala",
          "description": "Comedy Gala at Laugh Factory.",
          "venue": "Laugh Factory",
          "starts_at": "2027-03-08T19:00:00Z",
          "ends_at": "2027-03-08T22:00:00Z",
          "created_at": "2026-12-23T02:49:21.216392Z",
          "status": "paused",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 44,
          "available": 44,
          "reserved": 0,
          "booked": 0
        }
      },
      {
        "event": {
          "id": "8584d8f9-395e-4632-b254-21974cbe866d",
          "name": "DevConf Saigon",
          "description": "DevConf Saigon at Riverside Convention Center.",
          "venue": "Riverside Convention Center",
          "starts_at": "2027-03-23T19:00:00Z",
          "ends_at": "2027-03-23T22:00:00Z",
          "created_at": "2026-12-23T02:49:21.212643Z",
          "status": "on_sale",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 68,
          "available": 68,
          "reserved": 0,
          "booked": 0
        }
      },
      {
        "event": {
          "id": "b8114ed6-319e-4b5b-9dd9-521699a25e86",
          "name": "City Derby Final",
          "description": "City Derby Final at Thong Nhat Arena.",
          "venue": "Thong Nhat Arena",
          "starts_at": "2027-02-21T19:00:00Z",
          "ends_at": "2027-02-21T22:00:00Z",
          "created_at": "2026-12-23T02:49:21.208608Z",
          "status": "on_sale",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 80,
          "available": 80,
          "reserved": 0,
          "booked": 0
        }
      }
 
```

</details>

<details>
<summary>non-admin is refused the event list: GET /api/v1/admin/events → 403</summary>

```json
{
  "request": null,
  "response": {
    "error": "admin access required"
  }
}
```

</details>

<details>
<summary>admin reads inventory of the nil event: GET /api/v1/products/events/00000000-0000-0000-0000-000000000000/inventory → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [],
    "pagination": {
      "limit": 20,
      "offset": 0,
      "total": 0,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>non-admin is refused the inventory: GET /api/v1/products/events/00000000-0000-0000-0000-000000000000/inventory → 403</summary>

```json
{
  "request": null,
  "response": {
    "error": "admin access required"
  }
}
```

</details>

<details>
<summary>create an event: POST /api/v1/events → 201</summary>

```json
{
  "request": {
    "name": "Evidence pause 02081732",
    "venue": "Evidence Hall",
    "starts_at": "2031-06-01T19:00:00Z",
    "ends_at": "2031-06-01T22:00:00Z",
    "status": "on_sale",
    "layout": {
      "sections": [
        {
          "name": "A",
          "rows": 2,
          "seats_per_row": 5,
          "price_minor": 5000
        }
      ]
    }
  },
  "response": {
    "event": {
      "id": "c82a7189-3874-478e-a19e-d08fb4d7857e",
      "name": "Evidence pause 02081732",
      "description": "",
      "venue": "Evidence Hall",
      "starts_at": "2031-06-01T19:00:00Z",
      "ends_at": "2031-06-01T22:00:00Z",
      "created_at": "2026-12-23T02:49:36.336287833Z",
      "status": "on_sale",
      "cancel_reason": null
    },
    "seat_count": 10
  }
}
```

</details>

<details>
<summary>list products: GET /api/v1/products?limit=100&offset=0 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "id": "4eef2284-6f65-4fbd-b61a-9b05c7d25e0e",
        "sku": "DEMO-MERCH-2",
        "name": "Poster Print",
        "description": "",
        "category": "merchandise",
        "price_minor": 12000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:49:21.282Z",
        "updated_at": "2026-12-23T02:49:21.282Z"
      },
      {
        "id": "6d2bc799-e71a-48ec-9116-021559faf74a",
        "sku": "DEMO-MERCH-1",
        "name": "Event T-Shirt",
        "description": "",
        "category": "merchandise",
        "price_minor": 25000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:49:21.279Z",
        "updated_at": "2026-12-23T02:49:21.279Z"
      },
      {
        "id": "39bf240a-3255-446f-8bc8-f15abcbd59c6",
        "sku": "DEMO-SNACK-2",
        "name": "Salted Cashews",
        "description": "",
        "category": "snack",
        "price_minor": 4000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:49:21.274Z",
        "updated_at": "2026-12-23T02:49:21.274Z"
      },
      {
        "id": "e7169894-d534-442a-83c9-5bb0a159b918",
        "sku": "DEMO-SNACK-1",
        "name": "Caramel Popcorn",
        "description": "",
        "category": "snack",
        "price_minor": 5000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:49:21.271Z",
        "updated_at": "2026-12-23T02:49:21.271Z"
      },
      {
        "id": "860bd40e-1889-4d12-bd1f-332eb8d41656",
        "sku": "DEMO-FOOD-3",
        "name": "Beef Sliders",
        "description": "",
        "category": "food",
        "price_minor": 9500,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:49:21.267Z",
        "updated_at": "2026-12-23T02:49:21.267Z"
      }
    ],
    "pagination": {
      "limit": 100,
      "offset": 0,
      "total": 10,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>create a product: POST /api/v1/products → 201</summary>

```json
{
  "request": {
    "sku": "EVIDENCE-SKU-1",
    "name": "Evidence drink",
    "category": "drink",
    "price_minor": 100
  },
  "response": {
    "id": "837b8468-abb8-45fe-b9eb-b2846fc91108",
    "sku": "EVIDENCE-SKU-1",
    "name": "Evidence drink",
    "description": "",
    "category": "drink",
    "price_minor": 100,
    "currency": "USD",
    "status": "active",
    "created_at": "2026-12-23T02:49:36.351Z",
    "updated_at": "2026-12-23T02:49:36.351Z"
  }
}
```

</details>

<details>
<summary>the same SKU is refused: POST /api/v1/products → 409</summary>

```json
{
  "request": {
    "sku": "EVIDENCE-SKU-1",
    "name": "Evidence drink",
    "category": "drink",
    "price_minor": 100
  },
  "response": {
    "error": "sku already exists"
  }
}
```

</details>

<details>
<summary>set stock: PUT /api/v1/products/events/c82a7189-3874-478e-a19e-d08fb4d7857e/inventory/837b8468-abb8-45fe-b9eb-b2846fc91108 → 200</summary>

```json
{
  "request": {
    "stock_total": 100
  },
  "response": {
    "id": "54cf488c-40c1-43f1-a33c-47f1139bae20",
    "ticketed_event_id": "c82a7189-3874-478e-a19e-d08fb4d7857e",
    "product_id": "837b8468-abb8-45fe-b9eb-b2846fc91108",
    "price_minor": null,
    "stock_total": 100,
    "stock_available": 100,
    "status": "active",
    "created_at": "2026-12-23T02:49:36.370Z",
    "updated_at": "2026-12-23T02:49:36.370Z"
  }
}
```

</details>

<details>
<summary>pause the event: POST /api/v1/admin/events/c82a7189-3874-478e-a19e-d08fb4d7857e/pause → 200</summary>

```json
{
  "request": null,
  "response": {
    "status": "paused"
  }
}
```

</details>

<details>
<summary>cancel the event: POST /api/v1/admin/events/c82a7189-3874-478e-a19e-d08fb4d7857e/cancel → 200</summary>

```json
{
  "request": {
    "reason": "Evidence run"
  },
  "response": {
    "status": "cancelled"
  }
}
```

</details>
