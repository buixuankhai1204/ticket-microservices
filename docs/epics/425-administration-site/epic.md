---
id: 425-administration-site
title: Administration site
issue: 425
status: in-review
merge_policy: auto
services: [event-service, booking-service, web]
approved_by:
approved_at:
approved_spec_sha:
---

# Administration site

## Problem

The admin area at `/admin` is a row of tabs over six unrelated forms: create an event, edit products,
adjust stock, look up a user, read one event's analytics. It has no workflow an operator of a ticket
platform relies on. An event goes live the moment it is created and can never be edited, paused or
cancelled. An admin cannot see who booked an event, cannot cancel a booking for a customer, and
cannot check anyone in at the door. There is no sales overview and no record of who changed what.
Epic issue: #425.

## Research: how ticket platforms run their admin

| Platform practice | Source | Applied here |
|---|---|---|
| An event moves through statuses: draft, live, sales paused or ended, cancelled. Unpublishing returns it to draft. | [Eventbrite: change your event status](https://support.eventbrite.com/hc/it/articles/34824733542802-Change-your-event-status), [Eventbrite permissions](https://www.eventbrite.co.uk/help/en-gb/articles/362073/permissions-definitions/) | R1–R6, R12–R16 |
| Cancelling an event means setting it cancelled, then cancelling and refunding every order. | [Eventbrite refunds and cancellation tools](https://www.eventbrite.com/features/refunds/) | R15–R20, R33 |
| A rescheduled event keeps its tickets valid for the new date; a cancelled one is refunded automatically. | [Ticketmaster: event status, refunds and options](https://blog.ticketmaster.com/refund-credit-canceled-postponed-rescheduled-events/), [Ticketmaster: rescheduled or moved](https://help.ticketmaster.com/hc/en-us/articles/9784889055889-What-happens-if-my-event-is-rescheduled-or-moved) | R12 (an edit of the dates keeps bookings), R15 |
| Organizers manage orders per event: find an order, cancel or refund it. | [Eventbrite refunds](https://www.eventbrite.com/features/refunds/) | R21–R24, R35 |
| Door staff check attendees in by scanning or by looking them up, and see check-in totals as people arrive. | [Ticket Tailor features](https://www.tickettailor.com/features), [Ticket Tailor box office](https://www.tickettailor.com/box-office-software) | R25–R27, R36 |
| The core dashboard numbers are sell-through (sold ÷ capacity), revenue and check-in rate. | [Eventbrite KPIs](https://www.eventbrite.com/blog/key-performance-indicators-event-management-ds0c/), [Tickera ticket sales metrics](https://blog.tickera.com/ticket-sales-metrics/) | R7, R9, R23, R30, R32 |
| Admin users live in tables: search, filters and pagination that are easy to find, confirmation before destructive or bulk actions, and an audit trail of named, timestamped changes. | [Backpack: admin panel best practices](https://backpackforlaravel.com/articles/basics/admin-panel-best-practices), [AdminLTE: admin dashboard design](https://adminlte.io/blog/admin-dashboard-design/), [UX Collective: data tables](https://uxdesign.cc/designing-efficient-data-tables-for-saas-platforms-9137835475b3) | R10, R29–R36 |
| Teams get roles (admin, event manager, order manager, check-in only). | [Eventbrite permissions](https://www.eventbrite.co.uk/help/en-gb/articles/362073/permissions-definitions/), [Ticket Tailor features](https://www.tickettailor.com/features) | Out of scope: a follow-up epic (A1) |

## Outcome

An admin opens a sidebar console with a sales overview. They create an event as a draft, check it,
publish it, pause and resume its sales, edit its details, and cancel it with a reason. Every
booking for a cancelled event is then cancelled on its own, with seats released, stars and add-on
orders returned by the flows that already handle `BookingCancelled`. They see each event's sold
seats, sell-through, ticket value, discounts and check-ins; find any booking and cancel it for the
customer; and check people in at the door from a phone. Every lifecycle change is in the event's
history with who made it and why. Buyers see cancelled and paused events for what they are.

## Scope

- **In:** event statuses and their transitions, editing event details, the event history, admin
  event reads with seat counts; cancelling every booking of a cancelled event; admin booking reads,
  per-event booking summary, cancelling a booking for a customer, door check-in; the new admin shell,
  overview, events, event detail, bookings and check-in screens; event status on the public site.
- **Out:**
  - Roles and permissions per team member (tokens carry no role; changing that touches the JWT and
    every service: its own epic).
  - Emails to buyers about a cancellation or a new date (no buyer notification channel exists yet).
  - Money refunds (bookings are not paid: there is no payment provider for tickets).
  - Changing seats, sections or prices after creation; deleting events; duplicating events.
  - Sales-over-time charts and CSV exports (no time-series read model; analytics is unchanged).
  - Undoing a check-in or a cancellation.
  - Reworking the existing product, stock, user and analytics screens beyond moving them into the
    new shell.

## Rules

| From | Action | To | Allowed when |
|---|---|---|---|
| — | create with `status: draft` | `draft` | always |
| — | create without `status` | `on_sale` | always (today's behaviour) |
| `draft` | publish | `on_sale` | the event has not ended |
| `on_sale` | pause | `paused` | the event has not ended |
| `paused` | resume | `on_sale` | the event has not ended |
| `on_sale`, `paused` | cancel (reason required) | `cancelled` | the event has not ended |
| `draft`, `on_sale`, `paused` | edit details | same | the event has not ended |

An event has ended when `ends_at <= now`; that is derived, never stored. Every other combination is
refused with `409` and changes nothing.

## Requirements

| ID | Requirement | Proven by |
|---|---|---|
| R1 | THE event-service SHALL store one status per event, one of `draft`, `on_sale`, `paused`, `cancelled`, with every event created before this epic `on_sale`. | integration (repository): a row inserted without a status reads back `on_sale`; a bad value is refused by the constraint |
| R2 | WHEN an admin sends `POST /api/v1/events` with `status: draft` THE event-service SHALL create the event as a draft, and without `status` SHALL create it `on_sale`, recording a `created` history entry with the admin's id in the same transaction. | component (in-process): both statuses and the history row |
| R3 | WHILE an event is a draft THE event-service SHALL answer `404` to `GET /api/v1/events/{eventID}`, `/seats` and `/sections` and leave it out of `GET /api/v1/events`. | component (in-process): a draft is invisible on all four |
| R4 | THE event-service SHALL return `status` and, for a cancelled event, `cancel_reason` on public event reads, and list only `on_sale` and `paused` events in `GET /api/v1/events`, while a cancelled event stays readable by its id. | component (in-process): list and get for each status |
| R5 | IF an event is a draft, paused or cancelled when event-service handles `BookingRequested` THEN THE event-service SHALL reserve nothing and publish `SeatReservationFailed` with reason `event_not_found`, `sales_paused` or `event_cancelled`. | unit: `ReserveSeatUseCase`, one case per status |
| R6 | WHEN a pause or cancellation of an event commits THE event-service SHALL reserve no further seats for that event, because the reservation reads the event `FOR KEY SHARE` and the status change locks it `FOR UPDATE` first. | integration (repository): a transaction holding the key-share lock makes `LockEvent` wait, and a reservation read after the cancel commits sees `cancelled` |
| R7 | WHEN an admin requests `GET /api/v1/admin/events` THE event-service SHALL return events of every status newest first in the paginated envelope, filtered by `status`, `q` (name contains, any case) and `when` (`upcoming` or `past`), each with its capacity and its available, reserved and booked seat counts. | component (in-process): filters, counts and the envelope |
| R8 | WHEN an admin requests `GET /api/v1/admin/events/{eventID}` THE event-service SHALL return the event in any status with its status, cancel reason and the time of its last status change. | component (in-process): a draft and a cancelled event |
| R9 | WHEN an admin requests `GET /api/v1/admin/events/{eventID}/summary` THE event-service SHALL return, per section and in total, the seat counts by status and the face value of booked seats. | unit: totals across sections; component: one event with two sections |
| R10 | WHEN an admin requests `GET /api/v1/admin/events/{eventID}/history` THE event-service SHALL return that event's changes (action, admin id, from and to status, reason, changed fields, time) newest first in the paginated envelope. | component (in-process): create, publish, edit, pause, then the four entries in order |
| R11 | IF a caller of an `/api/v1/admin/events` route or of a lifecycle action has no valid token or is not in `EVENT_ADMIN_USER_IDS` THEN THE event-service SHALL answer `401` or `403` and change nothing. | component (in-process): no token, a buyer's token |
| R12 | WHEN an admin sends `PUT /api/v1/admin/events/{eventID}` with name, description, venue, starts_at and ends_at, with `ends_at` after now, THE event-service SHALL validate them with the create rules, save them and record an `updated` entry naming the changed fields, in one transaction, leaving bookings and seats untouched. | unit: changed-field detection; component: the edit and its history entry |
| R13 | IF an edited event is cancelled or has ended, or the new values break a create rule or put `ends_at` at or before now, THEN THE event-service SHALL answer `409` or `400` and change nothing. | unit: domain method, each refusal |
| R14 | WHEN an admin sends `POST /api/v1/admin/events/{eventID}/publish`, `/pause` or `/resume` THE event-service SHALL apply the transition in Rules and record it in one transaction, and IF the transition is not allowed THEN SHALL answer `409` and change nothing. | unit: the transition table, every status and action; component: publish then pause then resume |
| R15 | WHEN an admin sends `POST /api/v1/admin/events/{eventID}/cancel` with a reason for an on-sale or paused event that has not ended THE event-service SHALL set it `cancelled`, store the reason, record the change and write `EventCancelled` in the same transaction. | component (in-process): status, history and the event in `outbox_tap` |
| R16 | IF the cancelled event is a draft, already cancelled or has ended, or the reason is empty or longer than 500 characters THEN THE event-service SHALL answer `409` or `400` and write nothing. | unit: domain method, each refusal |
| R17 | WHEN booking-service consumes `EventCancelled` THE booking-service SHALL record the event as closed once, a redelivery changing nothing. | unit: use case with a processed event; component: consume twice, one closure row |
| R18 | WHILE an event is closed and has a pending, held or confirmed booking THE booking-service reaper SHALL cancel those bookings one per transaction, each writing `BookingCancelled` with reason `event_cancelled`, until none is left. | unit: reaper tick order and cap; component (in-process): three bookings in three states all end cancelled with three events in `outbox_tap` |
| R19 | IF a buyer creates or confirms a booking for a closed event THEN THE booking-service SHALL answer `409 event cancelled` and change nothing. | component (in-process): create and confirm after a closure |
| R20 | WHEN a booking ends cancelled with reason `event_cancelled` THE event-service SHALL release its seats, while the existing user-service, product-service and analytics-service consumers return and revoke its stars, cancel its add-on orders and record the outcome as for any `BookingCancelled`, since none of them reads the reason. | Playwright (`web/e2e/`, `BOOKING_REAPER_INTERVAL=2`, `expect.poll` up to 90 s): confirm a booking, cancel its event, the buyer's booking ends cancelled and the admin event summary counts the seat as available again; stars and add-on orders by those services' existing component suites, unchanged |
| R21 | WHEN an admin requests `GET /api/v1/admin/bookings` THE booking-service SHALL return every user's bookings newest first in the paginated envelope, filtered by `event_id`, `user_id`, `status` and `checked_in`. | component (in-process): two users, each filter |
| R22 | WHEN an admin requests `GET /api/v1/admin/bookings/{id}` THE booking-service SHALL return any user's booking with its prices, discount, cancel details and check-in details. | component (in-process): another user's booking |
| R23 | WHEN an admin requests `GET /api/v1/admin/bookings/summary?event_id=` THE booking-service SHALL return the event's booking counts by status, confirmed seats, ticket value (sum of confirmed subtotals), applied discounts, net value, and checked-in bookings and seats. | unit: the arithmetic with null subtotals and rejected discounts; component: one event |
| R24 | WHEN an admin sends `POST /api/v1/admin/bookings/{id}/cancel` with a note for a booking that is not cancelled THE booking-service SHALL cancel it, store the admin id and note, and write `BookingCancelled` with reason `admin_cancelled` in one transaction, and IF it is already cancelled THEN SHALL answer `409`. | unit: domain method; component: the event in `outbox_tap` and a second call `409` |
| R25 | WHEN an admin sends `POST /api/v1/admin/bookings/{id}/check-in` with the event id for a confirmed booking of that event THE booking-service SHALL store the check-in time and the admin id and return the booking. | component (in-process): check-in then read |
| R26 | IF the booking is not confirmed, belongs to another event or is already checked in THEN THE booking-service SHALL answer `409` with a reason code (`not_confirmed`, `wrong_event`, `already_checked_in` with the earlier time) and change nothing. | unit: domain method, each refusal |
| R27 | THE booking-service SHALL let exactly one of two concurrent check-ins of one booking succeed. | component (in-process): two concurrent check-ins of one booking answer one `200` and one `409 already_checked_in` |
| R28 | IF a caller of an `/api/v1/admin/bookings` route has no valid token or is not in `BOOKING_ADMIN_USER_IDS` THEN THE booking-service SHALL answer `401` or `403` and change nothing. | component (in-process): no token, a buyer's token |
| R29 | THE web app SHALL show admins a console with a sidebar grouping Overview, Events, Bookings, Check-in, Products, Stock, Users and Analytics, a breadcrumb trail and a link back to the site, collapsing to a menu below 768 px. | vitest: the sidebar links and the active item; the menu at a narrow width |
| R30 | WHEN an admin opens the overview THE web app SHALL show the number of events per status, the next seven days' events with their sell-through, and the drafts and paused events as needing attention. | vitest: overview with a fake admin events API |
| R31 | WHEN an admin opens Events THE web app SHALL list events with status tabs, a search box, a sold-of-capacity bar per row and pagination, all kept in the URL. | vitest: changing a tab and the search updates the URL and the request |
| R32 | WHEN an admin opens an event THE web app SHALL show its figures (sold of capacity, sell-through, ticket value, discounts, net value, checked in), its sections, its bookings, its details form and its history, and offer only the actions its status allows. | vitest: actions shown for each status |
| R33 | WHEN an admin cancels an event THE web app SHALL show how many bookings will be cancelled, require a reason and the event name typed back before enabling the action, and then show the open bookings left until there are none. | vitest: the button stays disabled until both are given; the progress notice |
| R34 | THE web app SHALL create events from the admin form as drafts and publish them as a separate, confirmed step. | vitest: the create request carries `status: draft`; publish asks first |
| R35 | WHEN an admin looks a booking up by id or filters bookings THE web app SHALL show the results and a booking panel with the customer's email, the booking's timeline, and Cancel and Check in actions where allowed. | vitest: lookup, panel and a cancel with a note |
| R36 | WHEN door staff enter or scan a booking id on the check-in screen of an event THE web app SHALL show an accepted or refused result with its reason, update the checked-in count, and return focus to the input for the next scan. | vitest: accepted, already checked in, wrong event |
| R37 | THE web app SHALL show cancelled and paused events with a badge and without a booking action on the public site, and explain the reasons `event_cancelled`, `sales_paused` and `admin_cancelled` on a buyer's booking. | vitest: event page per status, booking messages |
| R38 | THE web app SHALL show the no-access state on every new admin screen when a service answers `403`. | vitest: one screen per new API with a `403` |
| R39 | WHEN event-service consumes `BookingCancelled` with reason `event_cancelled` or `admin_cancelled` for a finalized reservation THE event-service SHALL release its seats, as it does for `user_cancelled`. | unit: `SeatReservation.Release` per reason; component (in-process): a finalized reservation released by each reason |

EARS forms: `THE <system> SHALL …` (always), `WHEN <event> THE … SHALL …`, `WHILE <state> THE … SHALL …`,
`IF <unwanted condition> THEN THE … SHALL …`, `WHERE <feature is present> THE … SHALL …`.

## Constraints

- Two new Kong routes with `limit_by: ip` and the `jwt` plugin (`exp` verified):
  `/api/v1/admin/events` → event-service, 300 req/min, and `/api/v1/admin/bookings` →
  booking-service, 600 req/min (several door scanners behind one venue address). Event creation
  stays on `POST /api/v1/events` (`event-admin-routes`).
- Kong's CORS plugin allows `GET, POST, PUT, DELETE, OPTIONS`, so edits use `PUT`, not `PATCH`.
- Admin rights stay per service: `EVENT_ADMIN_USER_IDS` for event-service, a new
  `BOOKING_ADMIN_USER_IDS` for booking-service, `WEB_ADMIN_USER_IDS` for showing `/admin`. Each
  service checks the token signature and the list itself.
- `EventCancelled` goes through the transactional outbox on event-service's existing Debezium
  connector to the new topic `event.events` (`aggregate_type = "event"`), with `event.events.dlq`
  created in `kafka-init`. booking-service consumes it idempotently through `processed_events`
  and dead-letters per CLAUDE.md.
- Cancelling bookings reuses `BookingCancelled` unchanged. event-service must release a finalized
  reservation for the two new reasons (today only `user_cancelled` does, any other is dead-lettered:
  `docs/sagas/seat-reservation.md`); user-service, product-service and analytics-service do not
  look at the reason and need no change.
- Migrations are expand-only: a new column has a constant default or is nullable, a new constraint is
  added `NOT VALID` and validated in a later file. Indexes on `bookings` are built `CONCURRENTLY`,
  one per sqlx `-- no-transaction` file; event-service adds no index on `seats` (its runner has no
  non-transactional mode and `seats` is the hottest table).
- Lists are paginated with the shared `Pagination` type; reads run in a read-only transaction,
  writes in one read-write transaction opened by the use case.
- The web app keeps its import rule, keeps API data in the query cache, adds no runtime dependency,
  and keeps first-load JavaScript under 180 kB gzip (admin screens are lazy routes).

## Assumptions

Defaults taken without asking. The reviewer can overturn any of them.

- A1: One admin level per service, as today. Team roles (event manager, box office, check-in only,
  finance) are a follow-up epic because tokens carry no role.
- A2: `POST /api/v1/events` without `status` keeps creating `on_sale` events, so seed scripts,
  stress tests and e2e suites keep working; the admin web form always sends `status: draft`.
- A3: Pausing stops new reservations only. Held bookings can still be confirmed, and confirmed ones
  stay valid.
- A4: Editing the dates of an on-sale event is a reschedule: bookings stay valid and nobody is told
  (no buyer notifications yet).
- A5: "Ticket value" is the face value of confirmed bookings, not money received: tickets are not
  paid for. The screens say "ticket value", never "revenue".
- A6: A cancelled event stays readable by its id so buyers holding a link see it is cancelled; it
  leaves the public list.
- A7: Bookings of a cancelled event are cancelled by booking-service's existing reaper, one per
  transaction, not all at once in the consumer. The reaper's cap of 100 per 30 s tick is shared with
  stale pending bookings and expired holds, so it drains about 200 bookings a minute: 3,000 in about
  15 minutes, 12,000 in an hour.
- A8: Check-in is per booking (every seat of the booking at once) and does not check the event's
  date: the door decides when to open.
- A9: The admin bookings list shows the customer as a user id; the booking panel loads the email
  from `GET /api/v1/users/{id}`, so an admin who also needs emails must be in `USER_ADMIN_USER_IDS`.
  Door staff need `WEB_ADMIN_USER_IDS` and `BOOKING_ADMIN_USER_IDS` only: the check-in screen picks
  the event from the public `GET /api/v1/events?upcoming=true`.
- A10: No icon or chart library is added; icons are inline SVG and bars are plain elements. The
  existing `shared/ui` `Table`, `Badge`, `Pagination`, `ConfirmDialog`, `ChipGroup`, `EmptyState`,
  `ErrorState` and `NoAccess` are extended rather than replaced.
- A11: The plan has 17 tasks, over the usual cap of 12, so that every task stays near 400 lines.
  One epic keeps the console and the APIs it needs under one approval, as with epic 373. The
  alternative is two epics, the APIs first and the console second; say so on the PR to split it.

## Open questions

Only questions whose answer changes the design. `/epic-run` refuses to start while one is unanswered.

- none
