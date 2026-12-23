# T1: the calls the catalog seed makes

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| register | `POST /api/v1/auth/register` | anonymous | 201 | 201 | ✅ |
| register again | `POST /api/v1/auth/register` | anonymous | 400 | 400 | ✅ |
| log in | `POST /api/v1/auth/login` | anonymous | 200 | 200 | ✅ |
| find the seeded on_sale event | `GET /api/v1/admin/events?status=on_sale&q=Midnight%20Premiere` | admin | 200 | 200 | ✅ |
| the seeded on_sale event has five stocked products | `GET /api/v1/products/events/{{sale}}/menu` | anonymous | 200 | 200 | ✅ |
| find the seeded paused event | `GET /api/v1/admin/events?status=paused&q=Comedy%20Gala` | admin | 200 | 200 | ✅ |
| the seeded paused event has five stocked products | `GET /api/v1/products/events/{{paused}}/menu` | anonymous | 200 | 200 | ✅ |
| admin lists all 8 seeded events with their statuses | `GET /api/v1/admin/events?limit=100` | admin | 200 | 200 | ✅ |
| seeded on_sale events | `GET /api/v1/admin/events?status=on_sale&limit=100` | admin | 200 | 200 | ✅ |
| seeded draft events | `GET /api/v1/admin/events?status=draft&limit=100` | admin | 200 | 200 | ✅ |
| seeded paused events | `GET /api/v1/admin/events?status=paused&limit=100` | admin | 200 | 200 | ✅ |
| seeded cancelled events | `GET /api/v1/admin/events?status=cancelled&limit=100` | admin | 200 | 200 | ✅ |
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
    "email": "e2e-9f8877b9@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "c71efb06-3efd-430c-a41d-32aa6e803dd3",
    "email": "e2e-9f8877b9@example.com"
  }
}
```

</details>

<details>
<summary>register again: POST /api/v1/auth/register → 400</summary>

```json
{
  "request": {
    "email": "e2e-9f8877b9@example.com",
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
    "email": "e2e-9f8877b9@example.com",
    "password": "<redacted>"
  },
  "response": {
    "token": "<redacted>"
  }
}
```

</details>

<details>
<summary>find the seeded on_sale event: GET /api/v1/admin/events?status=on_sale&q=Midnight%20Premiere → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "event": {
          "id": "0a6fa5f4-3449-4549-8755-5d4ef17e5110",
          "name": "Midnight Premiere",
          "description": "Midnight Premiere at Galaxy Cinema, Hall 1.",
          "venue": "Galaxy Cinema, Hall 1",
          "starts_at": "2027-01-06T19:00:00Z",
          "ends_at": "2027-01-06T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.490082Z",
          "status": "on_sale",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 64,
          "available": 64,
          "reserved": 0,
          "booked": 0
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
<summary>the seeded on_sale event has five stocked products: GET /api/v1/products/events/0a6fa5f4-3449-4549-8755-5d4ef17e5110/menu → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "product": {
          "id": "bb9ec723-1cf8-43e4-8af8-9ad49d6f8897",
          "sku": "DEMO-DRINK-2",
          "name": "Craft Cola",
          "description": "",
          "category": "drink",
          "price_minor": 3000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:58:16.538Z",
          "updated_at": "2026-12-23T02:58:16.538Z"
        },
        "inventory_id": "1a57a4c2-2c33-46ab-bcff-ef32f7e44c53",
        "unit_price_minor": 3000,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "e87b5f8c-78f9-4bce-904e-1ba9443543bc",
          "sku": "DEMO-DRINK-1",
          "name": "Iced Lemon Tea",
          "description": "",
          "category": "drink",
          "price_minor": 2500,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:58:16.533Z",
          "updated_at": "2026-12-23T02:58:16.533Z"
        },
        "inventory_id": "bb734930-9672-4d5f-8a0b-9c7894abb27d",
        "unit_price_minor": 2500,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "32a141a5-1654-4272-8e34-196fca279107",
          "sku": "DEMO-FOOD-1",
          "name": "Chicken Banh Mi",
          "description": "",
          "category": "food",
          "price_minor": 4500,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:58:16.546Z",
          "updated_at": "2026-12-23T02:58:16.546Z"
        },
        "inventory_id": "3216adff-f73d-49fd-83a9-c88bb4feedf4",
        "unit_price_minor": 4500,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "85be9bb4-bca6-4d38-8ee7-276c2001749a",
          "sku": "DEMO-MERCH-1",
          "name": "Event T-Shirt",
          "description": "",
          "category": "merchandise",
          "price_minor": 25000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:58:16.567Z",
          "updated_at": "2026-12-23T02:58:16.567Z"
        },
        "inventory_id": "fa27ccc8-aef9-4c2f-8054-44f9e484136a",
        "unit_price_minor": 25000,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "bba63297-68d4-4d90-95e3-41a1a93a4899",
          "sku": "DEMO-SNACK-1",
          "name": "Caramel Popcorn",
          "description": "",
          "category": "snack",
          "price_minor": 5000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:58:16.558Z",
          "updated_at": "2026-12-23T02:58:16.558Z"
        },
        "inventory_id": "31e050ae-7fdb-4123-a940-5dfcbc4d5ce4",
        "unit_price_minor": 
```

</details>

<details>
<summary>find the seeded paused event: GET /api/v1/admin/events?status=paused&q=Comedy%20Gala → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "event": {
          "id": "665ac1f3-73a3-41af-8152-7bc457aa9225",
          "name": "Comedy Gala",
          "description": "Comedy Gala at Laugh Factory.",
          "venue": "Laugh Factory",
          "starts_at": "2027-03-08T19:00:00Z",
          "ends_at": "2027-03-08T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.510858Z",
          "status": "paused",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 44,
          "available": 44,
          "reserved": 0,
          "booked": 0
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
<summary>the seeded paused event has five stocked products: GET /api/v1/products/events/665ac1f3-73a3-41af-8152-7bc457aa9225/menu → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "product": {
          "id": "bb9ec723-1cf8-43e4-8af8-9ad49d6f8897",
          "sku": "DEMO-DRINK-2",
          "name": "Craft Cola",
          "description": "",
          "category": "drink",
          "price_minor": 3000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:58:16.538Z",
          "updated_at": "2026-12-23T02:58:16.538Z"
        },
        "inventory_id": "9d6b978b-f154-42fd-bad1-7446d3a72be8",
        "unit_price_minor": 3000,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "e87b5f8c-78f9-4bce-904e-1ba9443543bc",
          "sku": "DEMO-DRINK-1",
          "name": "Iced Lemon Tea",
          "description": "",
          "category": "drink",
          "price_minor": 2500,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:58:16.533Z",
          "updated_at": "2026-12-23T02:58:16.533Z"
        },
        "inventory_id": "4094ac45-8c82-4cd6-8beb-1df3521f643d",
        "unit_price_minor": 2500,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "32a141a5-1654-4272-8e34-196fca279107",
          "sku": "DEMO-FOOD-1",
          "name": "Chicken Banh Mi",
          "description": "",
          "category": "food",
          "price_minor": 4500,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:58:16.546Z",
          "updated_at": "2026-12-23T02:58:16.546Z"
        },
        "inventory_id": "d028a954-02cc-49cd-b897-876c088671de",
        "unit_price_minor": 4500,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "85be9bb4-bca6-4d38-8ee7-276c2001749a",
          "sku": "DEMO-MERCH-1",
          "name": "Event T-Shirt",
          "description": "",
          "category": "merchandise",
          "price_minor": 25000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:58:16.567Z",
          "updated_at": "2026-12-23T02:58:16.567Z"
        },
        "inventory_id": "8fa301f3-7142-45ce-a88f-b56deb7f853b",
        "unit_price_minor": 25000,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "bba63297-68d4-4d90-95e3-41a1a93a4899",
          "sku": "DEMO-SNACK-1",
          "name": "Caramel Popcorn",
          "description": "",
          "category": "snack",
          "price_minor": 5000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:58:16.558Z",
          "updated_at": "2026-12-23T02:58:16.558Z"
        },
        "inventory_id": "ca39182c-294c-40ed-b24d-3b650f57d87f",
        "unit_price_minor": 
```

</details>

<details>
<summary>admin lists all 8 seeded events with their statuses: GET /api/v1/admin/events?limit=100 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "event": {
          "id": "a4563cc2-d24b-4da8-b7c2-a10713012b66",
          "name": "Winter Ballet",
          "description": "Winter Ballet at National Theatre.",
          "venue": "National Theatre",
          "starts_at": "2027-04-22T19:00:00Z",
          "ends_at": "2027-04-22T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.519841Z",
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
          "id": "f45d9dc6-8fe8-40bc-b19e-1ca967a80d54",
          "name": "Jazz on the Roof",
          "description": "Jazz on the Roof at Skyline Terrace.",
          "venue": "Skyline Terrace",
          "starts_at": "2027-04-02T19:00:00Z",
          "ends_at": "2027-04-02T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.515502Z",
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
          "id": "665ac1f3-73a3-41af-8152-7bc457aa9225",
          "name": "Comedy Gala",
          "description": "Comedy Gala at Laugh Factory.",
          "venue": "Laugh Factory",
          "starts_at": "2027-03-08T19:00:00Z",
          "ends_at": "2027-03-08T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.510858Z",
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
          "id": "3332e349-8cc9-4da1-ac35-2cca4d560de0",
          "name": "DevConf Saigon",
          "description": "DevConf Saigon at Riverside Convention Center.",
          "venue": "Riverside Convention Center",
          "starts_at": "2027-03-23T19:00:00Z",
          "ends_at": "2027-03-23T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.507882Z",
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
          "id": "f5c157ce-fd7f-49d4-bd18-65805d268683",
          "name": "City Derby Final",
          "description": "City Derby Final at Thong Nhat Arena.",
          "venue": "Thong Nhat Arena",
          "starts_at": "2027-02-21T19:00:00Z",
          "ends_at": "2027-02-21T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.5027Z",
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
<summary>seeded on_sale events: GET /api/v1/admin/events?status=on_sale&limit=100 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "event": {
          "id": "3332e349-8cc9-4da1-ac35-2cca4d560de0",
          "name": "DevConf Saigon",
          "description": "DevConf Saigon at Riverside Convention Center.",
          "venue": "Riverside Convention Center",
          "starts_at": "2027-03-23T19:00:00Z",
          "ends_at": "2027-03-23T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.507882Z",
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
          "id": "f5c157ce-fd7f-49d4-bd18-65805d268683",
          "name": "City Derby Final",
          "description": "City Derby Final at Thong Nhat Arena.",
          "venue": "Thong Nhat Arena",
          "starts_at": "2027-02-21T19:00:00Z",
          "ends_at": "2027-02-21T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.5027Z",
          "status": "on_sale",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 80,
          "available": 80,
          "reserved": 0,
          "booked": 0
        }
      },
      {
        "event": {
          "id": "129c2b4f-ef99-4695-845f-8b3c9cc2563a",
          "name": "Indie Night Live",
          "description": "Indie Night Live at The Warehouse.",
          "venue": "The Warehouse",
          "starts_at": "2027-02-06T19:00:00Z",
          "ends_at": "2027-02-06T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.499875Z",
          "status": "on_sale",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 56,
          "available": 56,
          "reserved": 0,
          "booked": 0
        }
      },
      {
        "event": {
          "id": "bad56553-fd38-4322-a044-04196085f05e",
          "name": "Symphony Under Stars",
          "description": "Symphony Under Stars at City Opera Lawn.",
          "venue": "City Opera Lawn",
          "starts_at": "2027-01-22T19:00:00Z",
          "ends_at": "2027-01-22T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.495766Z",
          "status": "on_sale",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 80,
          "available": 80,
          "reserved": 0,
          "booked": 0
        }
      },
      {
        "event": {
          "id": "0a6fa5f4-3449-4549-8755-5d4ef17e5110",
          "name": "Midnight Premiere",
          "description": "Midnight Premiere at Galaxy Cinema, Hall 1.",
          "venue": "Galaxy Cinema, Hall 1",
          "starts_at": "2027-01-06T19:00:00Z",
          "ends_at": "2027-01-06T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.490082Z",
          "status": "on_sale",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 64,
          "available": 64,
          "reserved": 0,
          "booked": 0
        }
     
```

</details>

<details>
<summary>seeded draft events: GET /api/v1/admin/events?status=draft&limit=100 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "event": {
          "id": "a4563cc2-d24b-4da8-b7c2-a10713012b66",
          "name": "Winter Ballet",
          "description": "Winter Ballet at National Theatre.",
          "venue": "National Theatre",
          "starts_at": "2027-04-22T19:00:00Z",
          "ends_at": "2027-04-22T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.519841Z",
          "status": "draft",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 70,
          "available": 70,
          "reserved": 0,
          "booked": 0
        }
      }
    ],
    "pagination": {
      "limit": 100,
      "offset": 0,
      "total": 1,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>seeded paused events: GET /api/v1/admin/events?status=paused&limit=100 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "event": {
          "id": "665ac1f3-73a3-41af-8152-7bc457aa9225",
          "name": "Comedy Gala",
          "description": "Comedy Gala at Laugh Factory.",
          "venue": "Laugh Factory",
          "starts_at": "2027-03-08T19:00:00Z",
          "ends_at": "2027-03-08T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.510858Z",
          "status": "paused",
          "cancel_reason": null
        },
        "seats": {
          "capacity": 44,
          "available": 44,
          "reserved": 0,
          "booked": 0
        }
      }
    ],
    "pagination": {
      "limit": 100,
      "offset": 0,
      "total": 1,
      "has_more": false
    }
  }
}
```

</details>

<details>
<summary>seeded cancelled events: GET /api/v1/admin/events?status=cancelled&limit=100 → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "event": {
          "id": "f45d9dc6-8fe8-40bc-b19e-1ca967a80d54",
          "name": "Jazz on the Roof",
          "description": "Jazz on the Roof at Skyline Terrace.",
          "venue": "Skyline Terrace",
          "starts_at": "2027-04-02T19:00:00Z",
          "ends_at": "2027-04-02T22:00:00Z",
          "created_at": "2026-12-23T02:58:16.515502Z",
          "status": "cancelled",
          "cancel_reason": "The rooftop is closed for repairs"
        },
        "seats": {
          "capacity": 44,
          "available": 44,
          "reserved": 0,
          "booked": 0
        }
      }
    ],
    "pagination": {
      "limit": 100,
      "offset": 0,
      "total": 1,
      "has_more": false
    }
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
    "name": "Evidence pause 9f8877b9",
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
      "id": "a67334e5-c773-48e4-ab9e-c02c89cdb0ca",
      "name": "Evidence pause 9f8877b9",
      "description": "",
      "venue": "Evidence Hall",
      "starts_at": "2031-06-01T19:00:00Z",
      "ends_at": "2031-06-01T22:00:00Z",
      "created_at": "2026-12-23T02:58:16.969010338Z",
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
        "id": "027507d2-e0c9-43f3-8dcf-981dd287da8d",
        "sku": "DEMO-MERCH-2",
        "name": "Poster Print",
        "description": "",
        "category": "merchandise",
        "price_minor": 12000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:58:16.570Z",
        "updated_at": "2026-12-23T02:58:16.570Z"
      },
      {
        "id": "85be9bb4-bca6-4d38-8ee7-276c2001749a",
        "sku": "DEMO-MERCH-1",
        "name": "Event T-Shirt",
        "description": "",
        "category": "merchandise",
        "price_minor": 25000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:58:16.567Z",
        "updated_at": "2026-12-23T02:58:16.567Z"
      },
      {
        "id": "639ac81f-4eea-4618-a91c-d8fe3f156ed0",
        "sku": "DEMO-SNACK-2",
        "name": "Salted Cashews",
        "description": "",
        "category": "snack",
        "price_minor": 4000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:58:16.563Z",
        "updated_at": "2026-12-23T02:58:16.563Z"
      },
      {
        "id": "bba63297-68d4-4d90-95e3-41a1a93a4899",
        "sku": "DEMO-SNACK-1",
        "name": "Caramel Popcorn",
        "description": "",
        "category": "snack",
        "price_minor": 5000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:58:16.558Z",
        "updated_at": "2026-12-23T02:58:16.558Z"
      },
      {
        "id": "7ea7b759-2275-4367-a558-6540fd1e536a",
        "sku": "DEMO-FOOD-3",
        "name": "Beef Sliders",
        "description": "",
        "category": "food",
        "price_minor": 9500,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:58:16.554Z",
        "updated_at": "2026-12-23T02:58:16.554Z"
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
    "id": "d1f04af0-76c5-474c-9204-3eb1e81b7af3",
    "sku": "EVIDENCE-SKU-1",
    "name": "Evidence drink",
    "description": "",
    "category": "drink",
    "price_minor": 100,
    "currency": "USD",
    "status": "active",
    "created_at": "2026-12-23T02:58:16.982Z",
    "updated_at": "2026-12-23T02:58:16.982Z"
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
<summary>set stock: PUT /api/v1/products/events/a67334e5-c773-48e4-ab9e-c02c89cdb0ca/inventory/d1f04af0-76c5-474c-9204-3eb1e81b7af3 → 200</summary>

```json
{
  "request": {
    "stock_total": 100
  },
  "response": {
    "id": "53485598-00be-40f4-85dd-7baff73c51ea",
    "ticketed_event_id": "a67334e5-c773-48e4-ab9e-c02c89cdb0ca",
    "product_id": "d1f04af0-76c5-474c-9204-3eb1e81b7af3",
    "price_minor": null,
    "stock_total": 100,
    "stock_available": 100,
    "status": "active",
    "created_at": "2026-12-23T02:58:17.002Z",
    "updated_at": "2026-12-23T02:58:17.002Z"
  }
}
```

</details>

<details>
<summary>pause the event: POST /api/v1/admin/events/a67334e5-c773-48e4-ab9e-c02c89cdb0ca/pause → 200</summary>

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
<summary>cancel the event: POST /api/v1/admin/events/a67334e5-c773-48e4-ab9e-c02c89cdb0ca/cancel → 200</summary>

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
