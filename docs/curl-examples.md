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

## event-service

### List events

`event-routes`: 1000 req/min, no token needed. Expected status: `200`, `400` on an invalid `limit`/`offset`, `429`. Lists `on_sale` and `paused` events only; each carries `status` and `cancel_reason`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/events?upcoming=true&limit=20&offset=0"
```

### Create an event

`event-admin-routes`: 60 req/min, JWT required, caller listed in `EVENT_ADMIN_USER_IDS`. Expected status: `201` with `event` and `seat_count`, `400` on an invalid body, status or layout, `401`, `403`, `413` over 1 MiB, `429`. `status` is `draft` or `on_sale` (default).

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/events" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Summer Festival",
    "description": "Open-air concert",
    "venue": "City Stadium",
    "starts_at": "2027-07-01T18:00:00Z",
    "ends_at": "2027-07-01T23:00:00Z",
    "status": "draft",
    "layout": {
      "sections": [
        {
          "name": "A",
          "rows": 10,
          "seats_per_row": 20,
          "price_minor": 5000
        }
      ],
      "exceptions": [
        {
          "section": "A",
          "row": "1",
          "number": "1",
          "remove": true
        }
      ]
    }
  }'
```

### Get one event

`event-routes`: 1000 req/min, no token needed. Expected status: `200` (a cancelled event includes `cancel_reason`), `400` for a non-UUID id, `404` if unknown or a draft, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/events/00000000-0000-0000-0000-000000000000"
```

### List an event's seats

`event-routes`: 1000 req/min, no token needed. Expected status: `200`, `400` on an invalid id, `section`, `ids`, `limit` or `offset`, `404` if unknown or a draft, `429`. `ids` takes up to 100 comma-separated seat ids.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/events/00000000-0000-0000-0000-000000000000/seats?section=A&limit=20&offset=0"
```

### List an event's sections

`event-routes`: 1000 req/min, no token needed. Expected status: `200`, `400`, `404` if unknown or a draft, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/events/00000000-0000-0000-0000-000000000000/sections?limit=20&offset=0"
```

### List events (admin)

`event-admin-console-routes`: 300 req/min, JWT required, caller listed in `EVENT_ADMIN_USER_IDS`. Expected status: `200` with seat counts, `400` for an unknown `status` or `when`, `q` over 100 characters or bad pagination, `401`, `403`, `429`. `status` can be repeated; `when` is `upcoming` or `past`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/admin/events?status=draft&status=on_sale&q=festival&when=upcoming&limit=20&offset=0" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Get one event (admin)

`event-admin-console-routes`: 300 req/min, JWT required, caller listed in `EVENT_ADMIN_USER_IDS`. Expected status: `200`, `400`, `401`, `403`, `404`, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/admin/events/00000000-0000-0000-0000-000000000000" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Summarise an event's seats (admin)

`event-admin-console-routes`: 300 req/min, JWT required, caller listed in `EVENT_ADMIN_USER_IDS`. Expected status: `200`, `400`, `401`, `403`, `404`, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/admin/events/00000000-0000-0000-0000-000000000000/summary" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### List an event's history (admin)

`event-admin-console-routes`: 300 req/min, JWT required, caller listed in `EVENT_ADMIN_USER_IDS`. Expected status: `200`, `400`, `401`, `403`, `404`, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/admin/events/00000000-0000-0000-0000-000000000000/history?limit=20&offset=0" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Edit an event (admin)

`event-admin-console-routes`: 300 req/min, JWT required, caller listed in `EVENT_ADMIN_USER_IDS`. Expected status: `200`, `400` on invalid details or `ends_at` not after now, `401`, `403`, `404`, `409` if cancelled or ended, `429`. All fields are replaced.

```bash
curl -i -X PUT "$GATEWAY_URL/api/v1/admin/events/00000000-0000-0000-0000-000000000000" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Summer Festival",
    "description": "Open-air concert, new time",
    "venue": "City Stadium",
    "starts_at": "2027-07-01T19:00:00Z",
    "ends_at": "2027-07-02T00:00:00Z"
  }'
```

### Publish a draft (admin)

`event-admin-console-routes`: 300 req/min, JWT required, caller listed in `EVENT_ADMIN_USER_IDS`. Expected status: `200`, `400`, `401`, `403`, `404`, `409` if not a draft or ended, `429`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/admin/events/00000000-0000-0000-0000-000000000000/publish" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Pause sales (admin)

`event-admin-console-routes`: 300 req/min, JWT required, caller listed in `EVENT_ADMIN_USER_IDS`. Expected status: `200`, `400`, `401`, `403`, `404`, `409` if not on sale or ended, `429`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/admin/events/00000000-0000-0000-0000-000000000000/pause" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Resume sales (admin)

`event-admin-console-routes`: 300 req/min, JWT required, caller listed in `EVENT_ADMIN_USER_IDS`. Expected status: `200`, `400`, `401`, `403`, `404`, `409` if not paused or ended, `429`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/admin/events/00000000-0000-0000-0000-000000000000/resume" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Cancel an event (admin)

`event-admin-console-routes`: 300 req/min, JWT required, caller listed in `EVENT_ADMIN_USER_IDS`. Expected status: `200`, `400` for a reason that is not 1 to 500 characters, `401`, `403`, `404`, `409` if a draft, already cancelled or ended, `429`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/admin/events/00000000-0000-0000-0000-000000000000/cancel" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"reason": "The venue is closed."}'
```

## booking-service

### List my bookings

`booking-routes`: 300 req/min, JWT required. Expected status: `200`, `400` on an invalid `limit`/`offset`, `401`, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/bookings?limit=20&offset=0" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Request seats

`booking-routes`: 300 req/min, JWT required. Expected status: `202` with a `pending` booking, `400` for no, repeated or more than 10 seats, `401`, `409` over the per-event seat limit or `event cancelled`, `415`/`422` for a wrong content type or body shape, `429`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/bookings" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "00000000-0000-0000-0000-000000000000",
    "seat_ids": [
      "00000000-0000-0000-0000-000000000001"
    ]
  }'
```

### Get one of my bookings

`booking-routes`: 300 req/min, JWT required. Expected status: `200`, `400`, `401`, `404`, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/bookings/00000000-0000-0000-0000-000000000000" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Start paying for a held booking

`booking-routes`: 300 req/min, JWT required. Freezes the amount and hands the booking to
`payment-service`; then create a payment. A repeat answers `202` again and publishes nothing more.
Expected status: `202`, `400`, `401`, `404`, `409` when the booking is not held, the hold expired, a
discount is pending, there is no amount above zero, or `event cancelled`, `429`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/bookings/00000000-0000-0000-0000-000000000000/checkout" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Confirm a held booking

`booking-routes`: 300 req/min, JWT required. A booking whose seats are reserved is `held` for
10 minutes (`hold_expires_at`, `hold_seconds_remaining`). Expected status: `200` (also when already
confirmed), `401`, `404`, `409` while `pending`, after the hold expired, while a discount is pending, when cancelled,
when the event is cancelled (`event cancelled`), or `payment_required` when `PAYMENTS_ENABLED` is on
and the booking has an amount above zero.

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
booking is not held, has no price, already has a pending or applied discount, or checkout already
started.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/bookings/00000000-0000-0000-0000-000000000000/discount" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"stars": 100}'
```

### Remove the discount of a held booking

`booking-routes`: 300 req/min, JWT required. Clears the discount and releases any spent stars;
repeating the call changes nothing. Expected status: `200` with `discount` null, `401`, `404` for
someone else's booking, `409` when the booking is not held, or when checkout started and a pending
or applied discount would be removed.

```bash
curl -i -X DELETE "$GATEWAY_URL/api/v1/bookings/00000000-0000-0000-0000-000000000000/discount" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Cancel my booking

`booking-routes`: 300 req/min, JWT required. Expected status: `200` (also when already cancelled), `400`, `401`, `404`, `429`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/bookings/00000000-0000-0000-0000-000000000000/cancel" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### List bookings (admin)

`booking-admin-routes`: 600 req/min, JWT required, caller listed in `BOOKING_ADMIN_USER_IDS`. Expected status: `200`, `400` on an invalid filter or pagination, `401`, `403`, `429`. Filters: `event_id`, `user_id`, `status`, `checked_in`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/admin/bookings?event_id=00000000-0000-0000-0000-000000000000&status=confirmed&checked_in=false&limit=20&offset=0" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Summarise an event's bookings (admin)

`booking-admin-routes`: 600 req/min, JWT required, caller listed in `BOOKING_ADMIN_USER_IDS`. Expected status: `200` (zeros for an event with no bookings), `400` without a valid `event_id`, `401`, `403`, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/admin/bookings/summary?event_id=00000000-0000-0000-0000-000000000000" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Get any booking (admin)

`booking-admin-routes`: 600 req/min, JWT required, caller listed in `BOOKING_ADMIN_USER_IDS`. Expected status: `200`, `400`, `401`, `403`, `404`, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/admin/bookings/00000000-0000-0000-0000-000000000000" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Cancel a booking (admin)

`booking-admin-routes`: 600 req/min, JWT required, caller listed in `BOOKING_ADMIN_USER_IDS`. Expected status: `200`, `400` for a note that is not 1 to 500 characters, `401`, `403`, `404`, `409` if already cancelled, `429`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/admin/bookings/00000000-0000-0000-0000-000000000000/cancel" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"note": "Refunded at the customer'\''s request."}'
```

### Check a booking in (admin)

`booking-admin-routes`: 600 req/min, JWT required, caller listed in `BOOKING_ADMIN_USER_IDS`. Expected status: `200`, `400`, `401`, `403`, `404`, `409` with `code` `not_confirmed`, `wrong_event` or `already_checked_in` (with `checked_in_at`), `429`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/admin/bookings/00000000-0000-0000-0000-000000000000/check-in" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"event_id": "00000000-0000-0000-0000-000000000000"}'
```

## payment-service

`/api/v1/payments` (`payment-routes`) needs a JWT; `/api/v1/payment-webhooks`
(`payment-webhook-routes`) does not and is authenticated by the provider's signature. Both allow
300 req/min per client IP. With `PAYMENT_PROVIDER_MODE=stub` (the compose default) the stub
provider serves both methods; the service starts in that mode only when `PAYMENT_ENV` is
`development` (the compose default) or `test`.

### Create a payment

`payment-routes`: 300 req/min, JWT required. Check the booking out first. Expected status: `201`
with `redirect_url`, `400` for a bad body, `booking_id` or method (`vnpay` or `card`), `401`, `404`
when there is no attempt yet or it is another user's, `409` when already paid, cancelled, hold
expired or changed during the call, `413`, `429`, `502` when the provider call fails.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/payments" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"booking_id": "00000000-0000-0000-0000-000000000000", "method": "card"}'
```

### List my payments

`payment-routes`: 300 req/min, JWT required. `booking_id` is optional. Expected status: `200`, `400`
on an invalid `booking_id`, `limit` or `offset`, `401`, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/payments?booking_id=00000000-0000-0000-0000-000000000000&limit=20&offset=0" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### Get one of my payments

`payment-routes`: 300 req/min, JWT required. Expected status: `200`, `400`, `401`, `404`, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/payments/00000000-0000-0000-0000-000000000000" \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### VNPay notification

`payment-webhook-routes`: 300 req/min, no JWT. Sent by VNPay; the placeholder hash is rejected.
Expected status: `200` with `RspCode` `00`, `02` (already handled), `01`, `04`, `97` or `99`; `429`;
`500` or `503` with `RspCode` `99`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/payment-webhooks/vnpay?vnp_TxnRef=00000000-0000-0000-0000-000000000000&vnp_Amount=10000000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TransactionNo=14000000&vnp_SecureHash=<hash>"
```

### Stripe notification

`payment-webhook-routes`: 300 req/min, no JWT. Sent by Stripe; the placeholder signature is
rejected. Expected status: `200`, `400` `invalid webhook`, `413`, `429`, `500`, `503`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/payment-webhooks/stripe" \
  -H "Content-Type: application/json" \
  -H "Stripe-Signature: t=<timestamp>,v1=<signature>" \
  -d '{"id": "evt_1", "type": "checkout.session.completed", "data": {"object": {"id": "cs_1", "client_reference_id": "00000000-0000-0000-0000-000000000000", "payment_status": "paid", "amount_total": 100000, "currency": "vnd"}}}'
```

### Stub payment page

`payment-webhook-routes`: 300 req/min, no JWT, stub mode only. The `redirect_url` of a stub payment.
Expected status: `200` (HTML), `404`, `429`.

```bash
curl -i -X GET "$GATEWAY_URL/api/v1/payment-webhooks/stub/00000000-0000-0000-0000-000000000000"
```

### Settle a stub payment

`payment-webhook-routes`: 300 req/min, no JWT, stub mode only. Copy `signature` from the form on the
stub page for the same payment and outcome (`succeed`, `fail` or `expire`). Expected status: `303`
to `PAYMENT_RETURN_URL`, `400`, `404`, `413`, `429`, `500`, `503`.

```bash
curl -i -X POST "$GATEWAY_URL/api/v1/payment-webhooks/stub" \
  -H "Content-Type: application/json" \
  -d '{"payment_id": "00000000-0000-0000-0000-000000000000", "outcome": "succeed", "signature": "<signature>"}'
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
