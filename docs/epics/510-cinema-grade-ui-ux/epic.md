---
id: 510-cinema-grade-ui-ux
title: Cinema-grade UI/UX for the client site and the admin console
issue: 510
status: integrating
merge_policy: auto
services: [web]
approved_by: buixuankhai1204
approved_at: 2026-12-21T06:59:14Z
approved_spec_sha: 47c7fdb0c96536724376a8570d93209e8c37e56a
---

# Cinema-grade UI/UX for the client site and the admin console

## Problem

The client site already has a header, a featured event, an event page with a seat map, a hold countdown
and a ticket stub, but it looks like a generic event list: landscape cards, one long event page where
seats, food and about text stack, and a booking page that is one scroll of seats, add-ons and a
confirm button. A
cinema chain such as CGV, where most people buy a ticket on a phone in under a minute, shows posters
first, splits the purchase into short steps with a running order summary, and keeps a hold countdown
in view. The admin console has a sidebar, stat cards and tables but not the habits of the large ticket
platforms' consoles: no global search or command palette, a dashboard without check-ins or sell-through,
tables that cannot be sorted from the URL or exported, and a single long create form. Epic issue: #510.

## Research: patterns the big platforms share

No site was fetched for this epic; the patterns below are the common, long-established conventions of
cinema booking sites (CGV and similar chains) and of organiser consoles (Eventbrite, Ticketmaster,
Stripe-style dashboards). Only interface patterns are adopted: no names, logos, artwork or text from
another site. `docs/web-ui-roadmap.md` records the earlier round and what the services cannot back.

| Pattern | Applied here |
|---|---|
| Poster-first portrait cards, tabs for "Now showing" and "Coming soon", a hero carousel of featured titles | R1–R5 |
| A quick-booking bar on the home page: pick an event, a date, go to its seats | R6 |
| The purchase is a stepper (seats, food and drinks, review, ticket) with a sticky order summary and a hold countdown | R9–R15 |
| The seat map shows a screen or stage marker, a legend, a clear selected state and the running total | R10–R11 |
| A ticket wallet: upcoming tickets as ticket stubs, past ones muted | R16–R17 |
| Light touch on motion, large tap targets, one primary action per screen | R2, R10 |
| An organiser console has a top bar with global search and a command palette, a collapsible sidebar, and keyboard shortcuts | R18–R20 |
| The first screen is KPIs with the thing that needs attention first | R21 |
| Data tables: sortable columns, filter chips kept in the URL, row selection, CSV export, density, sticky header, empty and loading states | R22–R25 |
| Creating an event is a guided wizard with a review step and saving as draft | R26–R27 |

## Outcome

A visitor lands on a poster wall with a hero carousel and a quick-booking bar, opens an event, and
books through four named steps on a phone or a desktop with a running summary and a visible hold
countdown. Their tickets live in a wallet. An admin works in a console with a top bar, a command
palette, a KPI dashboard, tables that behave like the big platforms' tables, and a wizard for new
events. Both sites share one design system with tokens, so the look changes in one place.

## Scope

- **In:** the web app only (`web/`): design tokens, the site shell and wallet, home page, event page,
  the booking stepper, the admin shell, dashboard, events and bookings tables, the event wizard,
  moving every remaining screen onto the tokens, an accessibility and bundle pass, and the
  Playwright flows. Existing components (`StatCard`, `StickyBar`, `TicketStub`, `SeatLegend`,
  `HeldBooking`, `StarDiscount`, `BookingAddOns`, `CancelBooking`, `Table`, `Tabs`) are extended or
  restyled, not duplicated.
- **Out:**
  - New API fields. Event images, categories, genres, ratings, trailers, cinemas, screens and
    show-times need event-service changes (the earlier roadmap lists them). The poster is generated
    art from the event id; a "Coming soon" and "Now showing" split is derived from `starts_at`.
  - Scannable ticket codes, payment, reviews, wish lists that follow the account.
  - Dark mode, translations, and a chart library (charts are hand-built SVG to hold the bundle budget).
  - New time series for the dashboard: it shows what the existing admin reads return.
  - Roles per team member (the admin lists stay per service, as in epic #425).

## Requirements

| ID | Requirement | Proven by |
|---|---|---|
| R1 | THE web app SHALL draw every colour, radius, shadow and type size from the token set in `styles.css`, with no raw palette class (`indigo-*`, `slate-*`, `red-*` and the like) left in `web/src` outside `styles.css`. | web test: a script test scans `web/src` for raw palette classes and finds none |
| R2 | WHILE the visitor prefers reduced motion THE web app SHALL turn off the carousel autoplay and every transition. | web test: with `prefers-reduced-motion` the carousel does not advance after its interval |
| R3 | WHEN the visitor opens the home page THE web app SHALL show a hero carousel of the five soonest on-sale events that have not ended, each with its poster, date, venue and a Book now link. | web test: seven events render the five soonest; each link goes to `/events/{id}` |
| R4 | THE web app SHALL list on-sale events that have not ended as portrait poster cards in three mutually exclusive tabs: Now showing (started, or starting today), This week (starting on each of the next six days) and Coming soon (starting later). | web test: events across the windows land in exactly one tab each; a past, paused or cancelled event in none |
| R5 | IF no event falls in a tab THEN THE web app SHALL show an empty state that names the tab and links to the next non-empty one. | web test: an empty tab shows the message and the link |
| R6 | WHEN the visitor picks an event in the quick-booking bar and presses Book THE web app SHALL open that event's seats step at `/events/{id}/book`. | web test: choosing an event and pressing Book navigates there |
| R7 | WHEN the event page loads THE web app SHALL show the poster, title, date, venue and a primary Book tickets action above the fold, and keep the action in view with a sticky bar on a phone. | web test: the sticky bar is present at 375 px and absent at 1280 px |
| R8 | WHERE an event is cancelled, paused or ended THE web app SHALL replace the Book tickets action with a status notice and the reason. | web test: each status renders its notice and no book action |
| R9 | THE web app SHALL show the four steps Seats, Food and drinks, Review and Ticket and mark the current one; Seats lives at `/events/{id}/book` and the other three at `/bookings/{id}`; the selection is kept while the visitor edits on Seats, and WHEN the visitor presses Change seats on a held booking THE web app SHALL cancel the booking and return to Seats with the previous selection. | web test: Change seats cancels and restores the selection; the later steps render at `/bookings/{id}` |
| R10 | THE web app SHALL draw the seat step with a screen or stage marker and a legend of available, selected, reserved and booked seats, and distinguish the four states by shape or label as well as colour. | web test: each state exposes an accessible name and the legend lists four entries |
| R11 | WHILE seats are selected THE web app SHALL show an order summary with each seat, its price and the total, beside the map on a desktop and in a sticky bar on a phone. | web test: selecting two seats shows two lines and their sum |
| R12 | WHEN the booking is held THE web app SHALL show a countdown from `hold_seconds_remaining` in the stepper, and WHEN it reaches zero SHALL show that the hold expired and offer to start again. | web test: with fake timers the countdown reaches zero and the expired state appears |
| R13 | THE web app SHALL let the visitor skip the Food and drinks step without an order. | web test: the Skip action reaches Review with no product order |
| R14 | WHEN the visitor confirms on the Review step THE web app SHALL send the confirm once, show progress, and open the Ticket step with the booking reference. | web test: a double click sends one confirm request |
| R15 | IF a step's request is answered with a 400, 409 or 500 THEN THE web app SHALL keep the visitor on that step, show the reason and a Retry, and keep the selection; IF the booking is cancelled while pending because a seat was taken THEN it SHALL say so and offer to choose seats again. | web test: a 500 on create shows Retry and the next response succeeds; a cancelled-while-pending booking shows the reason and Choose seats again |
| R16 | THE web app SHALL show a visitor's bookings as a ticket wallet: upcoming tickets first as ticket stubs, past and cancelled ones muted below, replacing the plain list. | web test: a mixed list renders in that order |
| R17 | WHEN the visitor opens a ticket THE web app SHALL show its event, date, seats and reference, and a print action. | web test: the page shows the four fields and the print action |
| R18 | THE admin console SHALL have a top bar with a global search, a link to the site and the account menu, and a sidebar that collapses to icons and remembers its state. | web test: collapsing persists across a reload |
| R19 | WHEN the admin presses the shortcut for the command palette THE admin console SHALL open a palette listing every section and the events matching the typed text, and SHALL open the chosen one. | web test: Ctrl/Cmd+K opens it, typing filters, Enter navigates |
| R20 | THE admin console SHALL be usable with the keyboard alone: a visible focus, a skip link to the main region, a tab order through the sidebar, Escape closing the palette with focus returned, and Enter or Space activating a sortable header. | web test: the skip link moves focus to main; Escape returns focus to the opener; Space on a header sorts |
| R21 | WHEN the admin opens the dashboard THE admin console SHALL show cards for events on sale, seats sold and sell-through (from the seat counts on the admin events list), check-ins (summed over the five events with the most seats sold), a needs-attention list of paused events and on-sale events starting within seven days with no sales, and a top-events bar list; IF more than 100 events exist THEN it SHALL say the figures cover the first 100. | web test: seeded reads render each card and list; 101 events show the notice; a refused summary read affects only the check-ins card |
| R22 | THE admin events and bookings tables SHALL sort the loaded page by a column when its header is activated, show the sort and the label "Sorted within this page", and keep sort, filters and page in the URL. | web test: activating a header orders the rows, shows the label and writes `sort` to the URL |
| R23 | THE admin tables SHALL show active filters as removable chips and a count of results. | web test: removing a chip clears its parameter and refetches |
| R24 | WHEN the admin selects rows THE admin tables SHALL show the selection count and an Export CSV action for the selected loaded rows, and SHALL quote every text cell that starts with `=`, `+`, `-` or `@` while leaving numeric columns as they are. | web test: the CSV quotes a text cell beginning with `=`; a negative number stays unquoted |
| R25 | WHILE a table loads THE admin tables SHALL show skeleton rows with the header in place, and IF it is empty THEN SHALL show an empty state with the next action. | web test: loading, empty and error states each render |
| R26 | THE admin console SHALL create an event through a wizard of Basics, Schedule, Seating and Review, validate each step before moving on, and keep the entries when the admin goes back. | web test: an invalid step blocks Next; back keeps values |
| R27 | WHEN the admin saves on the Review step THE admin console SHALL create the event as a draft (the form already does) and open it with Publish as a separate, confirmed action. | e2e: the wizard creates a draft, then publishes it |
| R28 | THE web app SHALL pass an automated accessibility check, colour contrast included, with no serious or critical violation on the home, event, booking, wallet, dashboard and events table pages. | e2e: `@axe-core/playwright` on each page |
| R29 | THE web app SHALL keep the first-load JavaScript under 180 kB gzip. | `npm run check:bundle` passes |
| R31 | WHEN the visitor opens `/bookings/{id}` THE web app SHALL resume at the step that matches the booking's status, and the star discount and Cancel booking SHALL stay available on the Review step and the unknown-outcome add-on redirect on the Food and drinks step; a reload on Review resumes at Food and drinks. | web test: pending, held and confirmed bookings open on their step; the discount and cancel controls render |
| R32 | IF a create or confirm request times out, the network fails, or the gateway answers 502, 503 or 504 THEN THE web app SHALL NOT offer a blind Retry, SHALL read the booking list or the booking, and SHALL resume a pending or held booking for that event created since the request began if one exists; IF a 409 on create carries the cancelled-event message THEN it SHALL say the event is cancelled, otherwise the 10-seat limit. | web test: a 504 on create with a pending booking opens it; an older cancelled booking with the same seats is not resumed; the cap and the cancelled event show their own messages |
| R30 | WHEN a service answers 403 or the network fails THE web app SHALL show the existing no-access or retry state in the new layouts. | web test: each state renders in the new shells |

## Constraints

- Web only. No change to `kong/kong.yml`, a service, a topic or a migration. The web app reaches every
  service through Kong (`/api/v1/...`) with the routes that exist today.
- `web/` layering: `app` imports anything, `features` import `shared` and themselves, `shared` imports
  only `shared`; no barrel files; `npm run lint` enforces it. Data from an API stays in the query cache.
- First-load JavaScript stays under 180 kB gzip (`npm run check:bundle`): no new UI or chart library;
  route code is lazy.
- The Content-Security-Policy in `web/nginx.conf.template` blocks other origins and inline scripts: no
  web fonts or images from another origin, no inline script.
- The app never shows a countdown, scarcity message or code that a service cannot back (R12 uses the
  server's `hold_seconds_remaining`).
- Tests are few and high value (the `testing` skill); the domain-test rule does not apply to web, but
  the same restraint does. No comments in code.
- Per-ticket environments (the `ticket-env` skill) for Playwright runs; destroy each after its PR merges.

## Assumptions

- A1: Web-only. Event images, genres and show-times are a later API epic; posters stay generated art.
  "Now showing / This week / Coming soon" is computed from `starts_at` on the client.
- A2: Brand colour moves from indigo to a deep crimson accent over a near-black chrome, set in tokens so
  it can change later. No name, logo or artwork of CGV or any platform is used.
- A3: The stepper keeps the current server flow: Seats ends with `POST /api/v1/bookings`, the booking is
  held (10 minutes), add-ons are ordered against the held or confirmed booking (epic #347,
  `docs/sagas/product-order.md`), and Review confirms. The hold countdown therefore starts after the
  Seats step.
- A4: Admin dashboard figures come from the existing admin reads (events list, per-event summary,
  bookings summary); there is no sales-over-time series, so the chart is per event, not per day.
- A5: Bulk actions are selection plus CSV export of the loaded rows only; no bulk mutation.
- A6: Command palette and shortcuts are hand-built on Radix Dialog (already a dependency).
- A7: `merge_policy: auto`.
- A8: The users and products admin tables keep the current `Table`; only the events and bookings tables, whose servers filter and page, move to `DataTable`.
- A10: Public events are read up to 500 at a time (`MAX_EVENTS_SEARCHED`); with more upcoming events than that the hero and tabs cover the first 500 read.
- A11: The wallet groups upcoming before past within the loaded page only, as R22's sort is page-only.
- A9: Sorting is on the loaded page because the services take no `sort` parameter; adding one is an API change for a later epic.

## Open questions

- none
