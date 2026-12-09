# curl examples

Examples target the Kong API Gateway, not services directly. Set `$GATEWAY_URL` (default
`http://localhost:8000` for local docker-compose) before running these, and `$JWT_TOKEN` for
routes that require a bearer token (obtained from the `login` endpoint below).

## user-service

### Register a new user

Rate limit: 60 req/min (`auth-routes` Kong route, local policy). No JWT required.
Expected status: `201` on success, `400` if the email is already registered or invalid, `429`
if the rate limit is exceeded.

```bash
curl -i -X POST "http://localhost:8000/api/v1/auth/register" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "jane1.doe@example.com",
    "password": "correct-horse-battery-staple"
  }'
```

### Log in

Rate limit: 60 req/min (`auth-routes` Kong route, local policy). No JWT required to call;
returns one on success.
Expected status: `200` with a JWT in the response body on success, `401` on invalid
credentials, `429` if the rate limit is exceeded.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "jane.doe@example.com",
    "password": "correct-horse-battery-staple"
  }'
```

### Get a user's profile by ID

Rate limit: 100 req/min (`user-profile-routes` Kong route, local policy). Requires
`Authorization: Bearer $JWT_TOKEN` (Kong's `jwt` plugin verifies the `exp` claim).
Expected status: `200` on success, `401` if the token is missing/invalid, `404` if the user
does not exist, `429` if the rate limit is exceeded.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/users/00000000-0000-0000-0000-000000000000" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Get your membership

Rate limit: 100 req/min (`membership-routes` Kong route, local policy). Requires
`Authorization: Bearer $JWT_TOKEN`; the member is the token's `sub`.
Expected status: `200` with `tier`, `balance`, `qualifying_stars`, `next_tier`,
`max_discount_percent` and `redeem_step` (bronze with zero stars for a user with no history),
`401` if the token is missing/invalid, `429` if the rate limit is exceeded.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/membership" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### List your star history

Rate limit: 100 req/min (`membership-routes` Kong route, local policy). Requires
`Authorization: Bearer $JWT_TOKEN`. Newest first, `limit` defaults to 20 and is clamped to 100.
Expected status: `200` with `data` and `pagination`, `400` for a non-integer or negative
`limit`/`offset` or `limit=0`, `401` if the token is missing/invalid, `429` if the rate limit is
exceeded.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/membership/transactions?limit=20&offset=0" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

## product-service

Catalog reads are public (`product-catalog-routes`, 600 req/min). Writes go through
`product-admin-routes` (60 req/min): Kong verifies the JWT `exp`, and the service additionally
requires the token's `sub` to be listed in `PRODUCT_ADMIN_USER_IDS`. Errors use
`{ "error": "<message>" }`; lists use `{ "data": [...], "pagination": { "limit", "offset", "total", "has_more" } }`
(default `limit=20`, clamped to 100).

### List products

Optional query: `category` (`food|drink|snack|merchandise`), `status` (`active|inactive`),
`limit`, `offset`. Expected status: `200`, `400` on an invalid query value, `429` over the limit.

```bash
curl -i "$GATEWAY_URL/api/v1/products?category=snack&limit=20&offset=0"
```

### Get one product

Expected status: `200`, `400` if the id is not a UUID, `404` if it does not exist.

```bash
curl -i "$GATEWAY_URL/api/v1/products/00000000-0000-0000-0000-000000000000"
```

### Event menu (products with the event's price and availability)

Expected status: `200` (an empty `data` array when the event has no inventory).

```bash
curl -i "$GATEWAY_URL/api/v1/products/events/00000000-0000-0000-0000-000000000000/menu"
```

### Create a product (admin)

`price_minor` is an integer in minor units; `currency` defaults to the service's
`DEFAULT_CURRENCY`. Expected status: `201`, `400` on invalid input, `401` without a valid token,
`403` if the caller is not an admin, `409` if the `sku` already exists.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/products" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sku": "POPCORN-L", "name": "Large Popcorn", "category": "snack", "price_minor": 650}'
```

### Update a product (admin)

Any subset of `name`, `description`, `category`, `price_minor`, `status`. Expected status: `200`,
`400`, `401`, `403`, `404`.

```bash
curl -i -X PUT "$GATEWAY_URL/api/v1/products/00000000-0000-0000-0000-000000000000" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"price_minor": 700}'
```

### Set an event's stock and price override (admin)

Upsert; omit `price_minor` to use the product's base price. `stock_total` cannot drop below the
units already sold (`409`). Expected status: `200`, `400`, `401`, `403`, `404` if the product does
not exist, `409`.

```bash
curl -i -X PUT "$GATEWAY_URL/api/v1/products/events/00000000-0000-0000-0000-000000000000/inventory/00000000-0000-0000-0000-000000000001" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"stock_total": 100, "price_minor": 600}'
```

### Adjust stock (admin)

`delta` is a non-zero integer (negative removes stock); the adjustment is atomic and never takes
available stock below zero. Expected status: `200`, `400`, `401`, `403`, `404` if there is no
inventory for that event and product, `409` if the removal exceeds available stock.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/products/events/00000000-0000-0000-0000-000000000000/inventory/00000000-0000-0000-0000-000000000001/stock-adjustments" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"delta": -4, "reason": "damaged"}'
```

### Confirm a held booking

`booking-routes`: 300 req/min, JWT required. A booking whose seats are reserved is `held` for
10 minutes (`hold_expires_at`, `hold_seconds_remaining`). Expected status: `200` (also when already
confirmed), `401`, `404`, `409` while `pending`, after the hold expired, while a discount is pending, or when cancelled.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/bookings/00000000-0000-0000-0000-000000000000/confirm" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Spend stars on a held booking

`booking-routes`: 300 req/min, JWT required. The booking must be `held`, unexpired and have a
`subtotal_minor` above zero. The discount starts `pending`; user-service then spends the stars and
the booking reads `applied` (with `percent`, `discount_minor` and a lower `total_minor`) or `rejected`
(with a `reason`). While it is pending, confirming answers `409 discount pending`. Expected status:
`202`, `400` for stars outside 1 to 1000, `401`, `404` for someone else's booking, `409` when the
booking is not held, has no price, or already has a pending or applied discount.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/bookings/00000000-0000-0000-0000-000000000000/discount" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"stars": 100}'
```

### Remove the discount of a held booking

`booking-routes`: 300 req/min, JWT required. Clears the discount and releases any spent stars;
repeating the call changes nothing. Expected status: `200` with `discount` null, `401`, `404` for
someone else's booking, `409` when the booking is not held.

```bash
curl -i -X DELETE "$GATEWAY_URL/api/v1/bookings/00000000-0000-0000-0000-000000000000/discount" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Place a product order (requires a held or confirmed booking)

`product-order-routes`: 300 req/min, JWT required. `booking_id` must be one of the caller's
bookings that is `confirmed`, or `held` and still before its `hold_expires_at`
(`GET /api/v1/bookings/{id}` shows both), so add-ons can be ordered before
`POST /api/v1/bookings/{id}/confirm`. An order does not extend the hold. It stays `placed` when the
booking is confirmed; if the booking is cancelled or the hold expires, it is then cancelled with
`cancel_reason` `booking_cancelled` and its stock is returned.
product-service learns about bookings from `BookingHeld` and `BookingConfirmed`, so ordering a split
second after the seats are held can answer `409 booking not confirmed`; retry. Likewise, after a
confirmation near the end of the hold it can answer `409 booking hold expired` until
`BookingConfirmed` arrives; retry if the booking reads `confirmed`. Prices and names come from the event
menu, never from the request. At most 20 distinct items, quantity 1 to 10 each (configurable).
Expected status: `201`, `400` on invalid input (duplicate product, bad quantity, mixed currencies),
`401`, `404` for someone else's booking, `409` for `booking not confirmed`, `booking hold expired`,
`booking cancelled`, `product not available`, `insufficient stock` or `order already exists for booking`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/product-orders" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "booking_id": "00000000-0000-0000-0000-000000000000",
    "items": [
      {"product_id": "00000000-0000-0000-0000-000000000001", "quantity": 2},
      {"product_id": "00000000-0000-0000-0000-000000000002", "quantity": 1}
    ]
  }'
```

### List and read your product orders

Owner-scoped and paginated (`limit` default 20, clamped to 100). Another user's order answers `404`.
`product-order-routes`: 300 req/min, JWT required. The list takes an optional `booking_id` (UUID)
that keeps only your orders for that booking, whatever their status; another user's booking id
answers `200` with an empty `data` array.
Expected status: `200`, `400` on an invalid `booking_id`, `limit`, `offset` or order id, `401`,
`404` when reading an order that is not yours.

```bash
curl -i "$GATEWAY_URL/api/v1/product-orders?limit=20&offset=0" -H "Authorization: Bearer $JWT_TOKEN"
curl -i "$GATEWAY_URL/api/v1/product-orders?booking_id=00000000-0000-0000-0000-000000000000&limit=20&offset=0" -H "Authorization: Bearer $JWT_TOKEN"
curl -i "$GATEWAY_URL/api/v1/product-orders/00000000-0000-0000-0000-000000000000" -H "Authorization: Bearer $JWT_TOKEN"
```

### Cancel a product order

Idempotent: cancelling an already cancelled order answers `200` again and changes nothing. Restores the
stock and publishes `ProductOrderCancelled`. Expected status: `200` with the cancelled order, `401`,
`404` if the order is not the caller's.

```bash
curl -i -X DELETE "$GATEWAY_URL/api/v1/product-orders/00000000-0000-0000-0000-000000000000" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### List an event's inventory (admin)

Every product on the event, on sale or not, with `stock_total` and `stock_available`. Paginated
with `limit`/`offset`. Expected status: `200`, `400`, `401`, `403`.

```bash
curl -i "$GATEWAY_URL/api/v1/products/events/00000000-0000-0000-0000-000000000000/inventory?limit=20&offset=0" \
  -H "Authorization: Bearer $JWT_TOKEN"
```
