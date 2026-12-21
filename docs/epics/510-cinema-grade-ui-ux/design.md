# Design: Cinema-grade UI/UX for the client site and the admin console

Epic: [epic.md](epic.md) · Tasks: [tasks.md](tasks.md)

## Overview

Web only. No service, route, topic or migration changes: every arrow below is a call the web app
already makes through Kong. The work is a design system and the screens built on it.

- **Design system.** `styles.css` holds tokens (colour roles, radius, shadow, type scale, spacing,
  motion) in a Tailwind `@theme` block. The `shared/ui` primitives use only roles
  (`bg-primary`, `text-muted`, …), never a raw palette class, so a re-skin is one file.
- **Client.** A shell with a dark header, a mobile bottom bar and a footer. The home page is a hero
  carousel, a quick-booking bar and tabbed portrait poster cards. The event page is a poster header
  plus tabs. The purchase is one route that renders a four-step stepper over the existing booking
  flow. The wallet replaces the bookings list.
- **Admin.** A top bar with global search and a command palette, a collapsible sidebar, a KPI
  dashboard, one `DataTable` primitive that keeps sort, filters and page in the URL, and an event
  wizard.

Layering is unchanged: only primitives with a client and an admin user (`DataTable`, `FilterChips`,
`CommandPalette`) go to `shared/ui`; single-user pieces stay in their feature; pages that combine
features, such as the stepper, stay in `app/`. Existing components are extended, not duplicated.

## Sequence diagrams

Conventions: the `sequence-diagrams` skill. The web app reaches every service through Kong, which is
left out of the diagrams.

### D1 — A visitor browses the home page and starts a booking from the quick bar

```mermaid
sequenceDiagram
    autonumber
    actor V as Visitor
    participant W as web
    participant ES as event-service

    V->>W: Open the home page
    loop while pagination.total has more pages and fewer than 500 events are read
        W->>ES: GET /api/v1/events?limit=100&offset=0&upcoming=true
        ES-->>W: 200 {data: events, pagination}
    end
    W->>W: keep on-sale events, sort by starts_at, fill the hero (five soonest) and the exclusive tabs Now showing, This week, Coming soon
    V->>W: Choose an event in the quick-booking bar, press Book
    W->>W: navigate to /events/{id}/book
    W->>ES: GET /api/v1/events/{eventID}
    ES-->>W: 200 event
    W->>ES: GET /api/v1/events/{eventID}/sections
    ES-->>W: 200 sections with seats left and price
```

### D2 — The booking stepper: seats, hold, food and drinks, review, ticket

```mermaid
sequenceDiagram
    autonumber
    actor V as Visitor
    participant W as web
    participant ES as event-service
    participant BS as booking-service
    participant PS as product-service

    V->>W: Open the Seats step
    W->>ES: GET /api/v1/events/{eventID}/seats
    ES-->>W: 200 seats with state and price
    Note over W,ES: opened after Change seats: repeat this read about every 1 s, for up to 10 s, while the released seats read reserved
    V->>W: Select seats, the summary shows the total, press Continue
    W->>BS: POST /api/v1/bookings {event_id, seat_ids}
    BS-->>W: 201 {id, status: pending}
    loop until held, failed or the visitor leaves
        W->>BS: GET /api/v1/bookings/{id}
        BS-->>W: 200 {status, hold_seconds_remaining}
    end
    Note over W,BS: after 3 minutes still pending the page stops following and offers Check again
    Note over W,BS: while held the same read repeats every 5 to 30 s until the hold expires, and every 1.5 s while a discount is pending
    Note over W: held: the countdown from hold_seconds_remaining stays in view on every later step
    V->>W: Food and drinks step
    W->>PS: GET /api/v1/products/events/{eventID}/menu
    PS-->>W: 200 menu with stock
    Note over W,PS: the step also reads GET /api/v1/product-orders?booking_id={id}, and after a booking with a placed order is cancelled it repeats that read every 3 s for up to 60 s until the order is released
    V->>W: Add items, press Continue (or Skip)
    W->>PS: POST /api/v1/product-orders {booking_id, items: [{product_id, quantity}]}
    PS-->>W: 201 order
    V->>W: Review step, press Confirm
    W->>BS: POST /api/v1/bookings/{id}/confirm
    BS-->>W: 200 {status: confirmed}
    W->>W: Ticket step with the reference, seats and a print action
```

### D3 — Failure and expiry inside the stepper

```mermaid
sequenceDiagram
    autonumber
    actor V as Visitor
    participant W as web
    participant BS as booking-service
    participant PS as product-service

    V->>W: Press Continue on the Seats step
    W->>BS: POST /api/v1/bookings {event_id, seat_ids}
    BS-->>W: 500
    W->>W: stay on Seats, keep the selection, show the error with Retry (R15)
    V->>W: Retry
    W->>BS: POST /api/v1/bookings {event_id, seat_ids}
    BS-->>W: 201 {id, status: pending}
    W->>BS: GET /api/v1/bookings/{id}
    BS-->>W: 200 {status: cancelled}
    W->>W: show that the seats were taken, offer to choose again with the same event
    V->>W: Hold runs out on the Review step
    W->>W: countdown reaches 0, Confirm is disabled, show Hold expired and Start again
    V->>W: Press Confirm just before expiry
    W->>BS: POST /api/v1/bookings/{id}/confirm
    BS-->>W: 409
    W->>BS: GET /api/v1/bookings/{id}
    BS-->>W: 200 {status: cancelled}
    W->>W: show Hold expired and Start again
    V->>W: Add food with the menu out of stock
    W->>PS: POST /api/v1/product-orders {booking_id, lines}
    PS-->>W: 409
    W->>W: stay on Food and drinks, name the unavailable item, keep the rest of the cart
    V->>W: Press Continue on the Seats step and the request times out
    W-xBS: POST /api/v1/bookings {event_id, seat_ids}
    W->>BS: GET /api/v1/bookings?limit=20&offset=0
    BS-->>W: 200 {data: bookings}
    W->>W: a pending or held booking for this event created since the request began exists: open it, none: offer Retry (R32)
    Note over W,BS: when the first list read finds none, it is read once more after 2 s before Retry is offered
    V->>W: Press Continue with an eleventh seat for the event
    W->>BS: POST /api/v1/bookings {event_id, seat_ids}
    BS-->>W: 409 {error}
    W->>W: stay on Seats, keep the selection, say at most 10 seats per event, or that the event is cancelled when the error says so
    V->>W: Press Confirm and the request times out
    W-xBS: POST /api/v1/bookings/{id}/confirm
    W->>BS: GET /api/v1/bookings/{id}
    BS-->>W: 200 {status}
    W->>W: show the step that matches the status, no blind Retry
```

### D4 — The wallet and a ticket

```mermaid
sequenceDiagram
    autonumber
    actor V as Visitor
    participant W as web
    participant BS as booking-service
    participant ES as event-service

    V->>W: Open My tickets
    W->>BS: GET /api/v1/bookings?limit=20&offset=0
    BS-->>W: 200 {data: bookings, pagination}
    loop each distinct event_id on the page
        W->>ES: GET /api/v1/events/{eventID}
        ES-->>W: 200 event
    end
    W->>W: group upcoming first as stubs, past and cancelled muted below, within the loaded page only
    Note over W,BS: while a listed booking is pending or held the list is read again every 5 s
    V->>W: Open a ticket
    W->>BS: GET /api/v1/bookings/{id}
    BS-->>W: 200 booking
    W->>W: show event, date, seats, reference and Print
```

### D5 — The admin dashboard and the command palette

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin
    participant W as web
    participant ES as event-service
    participant BS as booking-service

    A->>W: Open /admin
    W->>ES: GET /api/v1/admin/events?limit=100&offset=0
    ES-->>W: 200 {data: events with seat counts, pagination}
    Note over W,ES: a 403 on this events read shows the no-access state for the whole dashboard, since every card depends on it
    W->>W: events on sale, seats sold and sell-through from the seat counts, needs-attention list, top events, a notice when total exceeds 100
    loop the five events with the most seats sold
        W->>BS: GET /api/v1/admin/bookings/summary?event_id={eventID}
        BS-->>W: 200 {confirmed_seats, checked_in_seats, open_bookings, by_status}
    end
    W->>W: check-ins card is the sum of checked_in_seats
    A->>W: Press Ctrl+K, type jazz
    W->>ES: GET /api/v1/admin/events?q=jazz&limit=8&offset=0
    ES-->>W: 200 {data: matching events}
    A->>W: Enter on a result
    W->>W: navigate to /admin/events/{id}
    A->>W: A summary read answers 403
    W->>W: show the no-access state in the check-ins card only, keep the others (R30)
```

### D6 — An admin table keeps its state in the URL

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin
    participant W as web
    participant BS as booking-service

    A->>W: Open /admin/bookings
    W->>BS: GET /api/v1/admin/bookings?limit=20&offset=0
    BS-->>W: 200 {data, pagination}
    A->>W: Activate the Seats header, add the chip Confirmed
    W->>W: write ?sort=seats&status=confirmed into the URL
    W->>BS: GET /api/v1/admin/bookings?status=confirmed&limit=20&offset=0
    BS-->>W: 200 {data, pagination}
    W->>W: sort the loaded page by seats (the service takes no sort), label it Sorted within this page, show the chip and the result count
    A->>W: Select rows, press Export CSV
    W->>W: build the CSV from the selected loaded rows, quote cells that start with = + - @
```

### D7 — The event wizard creates a draft, then publishes

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin
    participant W as web
    participant ES as event-service

    A->>W: Basics, then Schedule, then Seating, validated on each Next
    A->>W: Review, press Save as draft
    W->>ES: POST /api/v1/events {name, description, venue, starts_at, ends_at, layout, status: draft}
    ES-->>W: 201 {event: {id, name}, seat_count}
    Note over W,ES: if the save times out the form says the outcome is unknown, refreshes the events list and leaves Save enabled, so the admin checks the list before saving again
    W->>W: open /admin/events/{id} with a Publish action
    A->>W: Publish, confirmed in a dialog
    W->>ES: POST /api/v1/admin/events/{eventID}/publish
    ES-->>W: 200 {status: on_sale}
    A->>W: Save with a field the service rejects
    W->>ES: POST /api/v1/events {name, description, venue, starts_at, ends_at, layout, status: draft}
    ES-->>W: 400 {error}
    W->>W: return to the step with the field error, keep every entry
```

### D8 — A booking is resumed from its URL, and Change seats

```mermaid
sequenceDiagram
    autonumber
    actor V as Visitor
    participant W as web
    participant BS as booking-service

    V->>W: Reload /bookings/{id}
    W->>BS: GET /api/v1/bookings/{id}
    BS-->>W: 200 {status, hold_seconds_remaining}
    W->>W: pending shows waiting, held shows Food and drinks, confirmed shows Ticket, the discount, add-on and cancel controls are on Review, and on pending and confirmed bookings the page shows discount and cancel, with add-ons once it is no longer pending
    V->>W: Press Change seats on a held booking
    W->>BS: POST /api/v1/bookings/{id}/cancel
    alt cancelled
        BS-->>W: 200 {status: cancelled}
        W->>W: open /events/{id}/book with the previous seats selected
    else the cancel fails
        BS-->>W: 500
        Note over W,BS: the same applies to any non-2xx answer
        W->>W: stay put, show the error, the hold keeps running
    end
```

## Changes by service

### web

| Area | Change |
|---|---|
| `styles.css` | `@theme` tokens: colour roles (primary, surface, chrome, muted, success, warning, danger), radius, shadow, type scale, motion; reduced-motion rule |
| `shared/ui` | Existing Button, Badge, Notice, Tabs, Table, StatCard, StickyBar, SidePanel and PosterArt move to roles. New here only where client and admin both use them: `DataTable`, `FilterChips`, `CommandPalette` |
| features | Single-user pieces stay in their feature: `Carousel`, `PosterCard`, `QuickBook` in `features/events`; the countdown and ticket pieces reuse `useCountdown`, `HeldBooking`, `TicketStub` in `features/bookings`; `BarList` in `features/event-admin`; the `Stepper` is composed in `app/pages/booking` |
| `app/layout` | Restyle `SiteHeader` and `SiteFooter`, add `MobileTabBar`; add `AdminTopBar`, collapsible `AdminSidebar` |
| `features/events` | `PosterCard`, `Hero` (extends `FeaturedEvent`/`EventShowcase`), `QuickBook`, `EventTabs` built from `starts_at` windows |
| `features/bookings`, `features/seats`, `features/addons` | Stepper steps: Seats at `/events/{id}/book`, Food, Review (keeps `StarDiscount`, `CancelBooking`, `BookingAddOns`) and Ticket at `/bookings/{id}`; `StickyBar` summary; wallet extends `BookingGroups` and `TicketCard` |
| `features/event-admin`, `features/booking-admin`, `features/admin` | Dashboard extends the existing `OverviewPage` cards; events and bookings tables on `DataTable`; `CreateEventForm` becomes a wizard |
| `web/e2e` | Playwright flows follow the new screens |

No change in any service, `kong/kong.yml`, `docker-compose.yml`, `debezium/` or a migration.

## API

No new route. Calls used: `GET /api/v1/events`, `GET /api/v1/events/{eventID}`,
`GET /api/v1/events/{eventID}/seats`, `GET /api/v1/events/{eventID}/sections`,
`POST /api/v1/bookings`, `GET /api/v1/bookings`, `GET /api/v1/bookings/{id}`,
`POST /api/v1/bookings/{id}/confirm`, `POST /api/v1/bookings/{id}/cancel`, `GET /api/v1/products/events/{eventID}/menu`,
`POST /api/v1/product-orders`, `GET /api/v1/admin/events`, `GET /api/v1/admin/bookings`,
`GET /api/v1/admin/bookings/summary`, `POST /api/v1/events`,
`POST /api/v1/admin/events/{eventID}/publish`.

## Events

None. No Kafka event is added or changed, and no saga document changes.

## Data

None.

## Failure handling

| Failure | Detected by | Response | Diagram |
|---|---|---|---|
| Booking request fails with an answer | non-2xx on `POST /api/v1/bookings` | stay on Seats, keep selection, Retry | D3 |
| Seats taken, booking cancelled while pending | `status: cancelled` on the follow | explain, choose again | D3 |
| Request times out or the network fails | no answer | read the booking list or the booking, resume or offer Retry only if none exists | D3 |
| Seat cap | `409` | name the 10-seat limit | D3 |
| Change seats fails | non-2xx on cancel | stay, show the error | D8 |
| Hold expires | countdown at 0 or `409` on confirm | disable Confirm, Start again | D3 |
| Item out of stock | `409` on the order | name the item, keep the cart | D3 |
| A dashboard summary read is refused or fails | `403` or network error | that card shows no-access or retry, others render | D5 |
| The dashboard events read is refused | `403` | the whole dashboard shows no-access | D5 |
| The dashboard events read fails | network error | the event cards show retry | D5 |
| Wizard save rejected | `400` | back to the step with the field error | D7 |
| Wizard save times out | no answer | say the outcome is unknown, refresh the events list, Save stays enabled | D7 |

## Security

- Every admin-entered or buyer-entered string renders as text; no `dangerouslySetInnerHTML`.
- CSV export quotes cells that start with `=`, `+`, `-` or `@` (formula injection), and uses a Blob
  object URL, not a data URL.
- The quick bar and the palette put no token or personal data in a URL; filters in the URL are
  event and booking filters the server already accepts.
- The Content-Security-Policy stays as it is: same-origin scripts, styles and images only; the
  carousel and palette use no inline script and no remote asset.
- The admin shell still hides links by `WEB_ADMIN_USER_IDS` and every admin screen still handles 403;
  the services stay the authority.

## Observability

None added. Existing request ids and access logs apply to the same routes.

## Rollout

Web image only. Tasks merge into `epic/510-cinema-grade-ui-ux` in waves; each leaves the app working
because the old `brand-*` classes stay as aliases until T11 has moved every remaining screen to the tokens and removes them. Rollback is the previous
web image.

## Decisions

| Decision | Why | Alternatives considered |
|---|---|---|
| Tokens as semantic roles in `@theme` | One place to re-skin; the CGV-like look is a token change | Raw palette classes everywhere (current state) |
| One stepper route over the existing flow | The server flow (pending, held, confirm) is unchanged and tested | Separate pages per step with a store (more global state) |
| Sorting on the loaded page | The services take no `sort`; the UI says so | A sort parameter (API epic) |
| Hand-built carousel, palette, charts | Bundle budget of 180 kB; Radix Dialog already present | A carousel or chart library |
| Table state in the URL | Shareable, back button works, no client store | Component state |
| Posters stay generated | Real posters need an event-service field | Upload field (separate API epic) |

## Traceability

| Requirement | Diagram steps | Tasks |
|---|---|---|
| R1 | — | T1, T11 |
| R2 | D1.4 | T1, T3 |
| R3, R4, R5 | D1.1–D1.4 | T3 |
| R6 | D1.5–D1.10 | T3 |
| R7, R8 | D1.7–D1.8 | T4 |
| R9 | D2.1–D2.6, D8.5–D8.10 | T5, T6 |
| R10, R11 | D2.1–D2.6 | T5 |
| R12 | D2.7–D2.8, D3.11–D3.18 | T6 |
| R13, R14 | D2.9–D2.18 | T6 |
| R15 | D3.1–D3.10, D3.19–D3.22 | T5, T6 |
| R16, R17 | D4.1–D4.10 | T2, T6 |
| R18, R19, R20 | D5.8–D5.12 | T7 |
| R21 | D5.1–D5.7 | T8 |
| R22, R23, R24, R25 | D6.1–D6.10 | T9 |
| R26 | D7.1–D7.2, D7.9–D7.12 | T10 |
| R27 | D7.2–D7.8 | T10 |
| R28, R29 | — | T12 |
| R30 | D5.13–D5.14 | T2, T7, T8 |
| R31 | D8.1–D8.4 | T5, T6 |
| R32 | D3.23–D3.36 | T5, T6 |
