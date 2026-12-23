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
    "email": "e2e-8050c430@example.com",
    "password": "<redacted>"
  },
  "response": {
    "id": "9904eb69-ce1c-4056-b49a-b8456a6bb27d",
    "email": "e2e-8050c430@example.com"
  }
}
```

</details>

<details>
<summary>register again: POST /api/v1/auth/register → 400</summary>

```json
{
  "request": {
    "email": "e2e-8050c430@example.com",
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
    "email": "e2e-8050c430@example.com",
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
          "id": "7907f53d-9b87-4ff2-946c-92011b3be6bb",
          "name": "Midnight Premiere",
          "description": "Midnight Premiere at Galaxy Cinema, Hall 1.",
          "venue": "Galaxy Cinema, Hall 1",
          "starts_at": "2027-01-06T19:00:00Z",
          "ends_at": "2027-01-06T22:00:00Z",
          "created_at": "2026-12-23T02:55:13.056709Z",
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
<summary>the seeded on_sale event has five stocked products: GET /api/v1/products/events/7907f53d-9b87-4ff2-946c-92011b3be6bb/menu → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "product": {
          "id": "9ee4e8be-d46b-47b7-ba49-c4ec21407d0f",
          "sku": "DEMO-DRINK-2",
          "name": "Craft Cola",
          "description": "",
          "category": "drink",
          "price_minor": 3000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:55:13.110Z",
          "updated_at": "2026-12-23T02:55:13.110Z"
        },
        "inventory_id": "ca6320c6-56f7-4971-910d-92d3014522cc",
        "unit_price_minor": 3000,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "574172b2-ea33-465a-93fe-c13e4ac621b7",
          "sku": "DEMO-DRINK-1",
          "name": "Iced Lemon Tea",
          "description": "",
          "category": "drink",
          "price_minor": 2500,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:55:13.104Z",
          "updated_at": "2026-12-23T02:55:13.104Z"
        },
        "inventory_id": "f3dfae38-1b2e-4942-8f89-b4a6dddaae85",
        "unit_price_minor": 2500,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "c114e38a-c6ef-4472-8b16-8e1cc58207b1",
          "sku": "DEMO-FOOD-1",
          "name": "Chicken Banh Mi",
          "description": "",
          "category": "food",
          "price_minor": 4500,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:55:13.117Z",
          "updated_at": "2026-12-23T02:55:13.117Z"
        },
        "inventory_id": "7caeb184-6c29-448a-9b13-1d4be088a241",
        "unit_price_minor": 4500,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "8b66df4f-ddd6-4395-b85f-944c420a8008",
          "sku": "DEMO-MERCH-1",
          "name": "Event T-Shirt",
          "description": "",
          "category": "merchandise",
          "price_minor": 25000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:55:13.135Z",
          "updated_at": "2026-12-23T02:55:13.135Z"
        },
        "inventory_id": "b6c447dd-45a6-41f3-98ec-ee7f350d6310",
        "unit_price_minor": 25000,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "527f6b3f-946f-4d09-986c-1c79bdc0c9fc",
          "sku": "DEMO-SNACK-1",
          "name": "Caramel Popcorn",
          "description": "",
          "category": "snack",
          "price_minor": 5000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:55:13.129Z",
          "updated_at": "2026-12-23T02:55:13.129Z"
        },
        "inventory_id": "cc7090bc-5b58-407a-a750-aef49e4e1ea9",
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
          "id": "fffb8876-7eca-4ce5-b30c-47073491bc53",
          "name": "Comedy Gala",
          "description": "Comedy Gala at Laugh Factory.",
          "venue": "Laugh Factory",
          "starts_at": "2027-03-08T19:00:00Z",
          "ends_at": "2027-03-08T22:00:00Z",
          "created_at": "2026-12-23T02:55:13.077958Z",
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
<summary>the seeded paused event has five stocked products: GET /api/v1/products/events/fffb8876-7eca-4ce5-b30c-47073491bc53/menu → 200</summary>

```json
{
  "request": null,
  "response": {
    "data": [
      {
        "product": {
          "id": "9ee4e8be-d46b-47b7-ba49-c4ec21407d0f",
          "sku": "DEMO-DRINK-2",
          "name": "Craft Cola",
          "description": "",
          "category": "drink",
          "price_minor": 3000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:55:13.110Z",
          "updated_at": "2026-12-23T02:55:13.110Z"
        },
        "inventory_id": "1dab5232-e355-47a7-8c14-e7b47d579dfc",
        "unit_price_minor": 3000,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "574172b2-ea33-465a-93fe-c13e4ac621b7",
          "sku": "DEMO-DRINK-1",
          "name": "Iced Lemon Tea",
          "description": "",
          "category": "drink",
          "price_minor": 2500,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:55:13.104Z",
          "updated_at": "2026-12-23T02:55:13.104Z"
        },
        "inventory_id": "4e19751a-47b4-44b3-b566-c220669461cc",
        "unit_price_minor": 2500,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "c114e38a-c6ef-4472-8b16-8e1cc58207b1",
          "sku": "DEMO-FOOD-1",
          "name": "Chicken Banh Mi",
          "description": "",
          "category": "food",
          "price_minor": 4500,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:55:13.117Z",
          "updated_at": "2026-12-23T02:55:13.117Z"
        },
        "inventory_id": "d4665b62-7b23-45ad-b375-9ceb8148f38a",
        "unit_price_minor": 4500,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "8b66df4f-ddd6-4395-b85f-944c420a8008",
          "sku": "DEMO-MERCH-1",
          "name": "Event T-Shirt",
          "description": "",
          "category": "merchandise",
          "price_minor": 25000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:55:13.135Z",
          "updated_at": "2026-12-23T02:55:13.135Z"
        },
        "inventory_id": "cbc0281b-2d9c-475f-a822-062c0ee7ce55",
        "unit_price_minor": 25000,
        "currency": "USD",
        "stock_available": 100,
        "in_stock": true
      },
      {
        "product": {
          "id": "527f6b3f-946f-4d09-986c-1c79bdc0c9fc",
          "sku": "DEMO-SNACK-1",
          "name": "Caramel Popcorn",
          "description": "",
          "category": "snack",
          "price_minor": 5000,
          "currency": "USD",
          "status": "active",
          "created_at": "2026-12-23T02:55:13.129Z",
          "updated_at": "2026-12-23T02:55:13.129Z"
        },
        "inventory_id": "a79dbb6d-e256-4311-ad91-78fb3bc497a1",
        "unit_price_minor": 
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
          "id": "100653b0-a349-4f3b-8f20-49ff6287cb04",
          "name": "Winter Ballet",
          "description": "Winter Ballet at National Theatre.",
          "venue": "National Theatre",
          "starts_at": "2027-04-22T19:00:00Z",
          "ends_at": "2027-04-22T22:00:00Z",
          "created_at": "2026-12-23T02:55:13.091035Z",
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
          "id": "9e170e6f-e18e-49b0-8a31-9b7d2ffb305b",
          "name": "Jazz on the Roof",
          "description": "Jazz on the Roof at Skyline Terrace.",
          "venue": "Skyline Terrace",
          "starts_at": "2027-04-02T19:00:00Z",
          "ends_at": "2027-04-02T22:00:00Z",
          "created_at": "2026-12-23T02:55:13.084813Z",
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
          "id": "fffb8876-7eca-4ce5-b30c-47073491bc53",
          "name": "Comedy Gala",
          "description": "Comedy Gala at Laugh Factory.",
          "venue": "Laugh Factory",
          "starts_at": "2027-03-08T19:00:00Z",
          "ends_at": "2027-03-08T22:00:00Z",
          "created_at": "2026-12-23T02:55:13.077958Z",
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
          "id": "94435b28-974a-4aff-a781-ec51b49aead4",
          "name": "DevConf Saigon",
          "description": "DevConf Saigon at Riverside Convention Center.",
          "venue": "Riverside Convention Center",
          "starts_at": "2027-03-23T19:00:00Z",
          "ends_at": "2027-03-23T22:00:00Z",
          "created_at": "2026-12-23T02:55:13.074092Z",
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
          "id": "a45e824e-a74e-426e-a78f-c1d7f88c5c8a",
          "name": "City Derby Final",
          "description": "City Derby Final at Thong Nhat Arena.",
          "venue": "Thong Nhat Arena",
          "starts_at": "2027-02-21T19:00:00Z",
          "ends_at": "2027-02-21T22:00:00Z",
          "created_at": "2026-12-23T02:55:13.07046Z",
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
    "name": "Evidence pause 8050c430",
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
      "id": "264f7427-10d2-4642-bc8f-c7ac8dd0de4e",
      "name": "Evidence pause 8050c430",
      "description": "",
      "venue": "Evidence Hall",
      "starts_at": "2031-06-01T19:00:00Z",
      "ends_at": "2031-06-01T22:00:00Z",
      "created_at": "2026-12-23T02:55:13.542258878Z",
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
        "id": "11411b2f-c9e5-4215-9c87-f5e54892564c",
        "sku": "DEMO-MERCH-2",
        "name": "Poster Print",
        "description": "",
        "category": "merchandise",
        "price_minor": 12000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:55:13.138Z",
        "updated_at": "2026-12-23T02:55:13.138Z"
      },
      {
        "id": "8b66df4f-ddd6-4395-b85f-944c420a8008",
        "sku": "DEMO-MERCH-1",
        "name": "Event T-Shirt",
        "description": "",
        "category": "merchandise",
        "price_minor": 25000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:55:13.135Z",
        "updated_at": "2026-12-23T02:55:13.135Z"
      },
      {
        "id": "c2bb05ab-9aff-4870-8333-838cde022d4e",
        "sku": "DEMO-SNACK-2",
        "name": "Salted Cashews",
        "description": "",
        "category": "snack",
        "price_minor": 4000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:55:13.132Z",
        "updated_at": "2026-12-23T02:55:13.132Z"
      },
      {
        "id": "527f6b3f-946f-4d09-986c-1c79bdc0c9fc",
        "sku": "DEMO-SNACK-1",
        "name": "Caramel Popcorn",
        "description": "",
        "category": "snack",
        "price_minor": 5000,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:55:13.129Z",
        "updated_at": "2026-12-23T02:55:13.129Z"
      },
      {
        "id": "26d93af4-7022-449c-bd93-a0cf9a349287",
        "sku": "DEMO-FOOD-3",
        "name": "Beef Sliders",
        "description": "",
        "category": "food",
        "price_minor": 9500,
        "currency": "USD",
        "status": "active",
        "created_at": "2026-12-23T02:55:13.124Z",
        "updated_at": "2026-12-23T02:55:13.124Z"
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
    "id": "10cca8a2-242d-4474-a1ed-12580783d985",
    "sku": "EVIDENCE-SKU-1",
    "name": "Evidence drink",
    "description": "",
    "category": "drink",
    "price_minor": 100,
    "currency": "USD",
    "status": "active",
    "created_at": "2026-12-23T02:55:13.555Z",
    "updated_at": "2026-12-23T02:55:13.555Z"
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
<summary>set stock: PUT /api/v1/products/events/264f7427-10d2-4642-bc8f-c7ac8dd0de4e/inventory/10cca8a2-242d-4474-a1ed-12580783d985 → 200</summary>

```json
{
  "request": {
    "stock_total": 100
  },
  "response": {
    "id": "e32bfe35-6c1c-45dd-abc9-f99eb3c9e2ab",
    "ticketed_event_id": "264f7427-10d2-4642-bc8f-c7ac8dd0de4e",
    "product_id": "10cca8a2-242d-4474-a1ed-12580783d985",
    "price_minor": null,
    "stock_total": 100,
    "stock_available": 100,
    "status": "active",
    "created_at": "2026-12-23T02:55:13.578Z",
    "updated_at": "2026-12-23T02:55:13.578Z"
  }
}
```

</details>

<details>
<summary>pause the event: POST /api/v1/admin/events/264f7427-10d2-4642-bc8f-c7ac8dd0de4e/pause → 200</summary>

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
<summary>cancel the event: POST /api/v1/admin/events/264f7427-10d2-4642-bc8f-c7ac8dd0de4e/cancel → 200</summary>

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
