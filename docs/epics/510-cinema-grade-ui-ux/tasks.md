# Tasks: Cinema-grade UI/UX for the client site and the admin console

Epic: [epic.md](epic.md) · Design: [design.md](design.md)

## Plan

| ID | Title | Service | Kind | Depends on | Wave | Size | Reviewers | Issue |
|---|---|---|---|---|---|---|---|---|
| T1 | Add design tokens and move shared primitives onto them | web | web | — | 1 | S | — | #512 |
| T2 | Rebuild the site shell and the tickets wallet | web | web | T1 | 2 | M | — | #513 |
| T3 | Build the home page: hero, quick-booking bar, poster tabs | web | web | T1, T4 | 3 | M | — | #514 |
| T4 | Rebuild the event page: poster header, status, sticky Book bar | web | web | T1 | 2 | M | — | #515 |
| T5 | Build the stepper shell, the Seats step and resume from the URL | web | web | T4 | 3 | L | — | #516 |
| T6 | Build the Food and drinks, Review and Ticket steps with the hold countdown | web | web | T5 | 4 | M | — | #517 |
| T7 | Build the admin shell: top bar, collapsible sidebar, command palette | web | web | T1 | 2 | M | — | #518 |
| T8 | Extend the admin dashboard: KPIs, check-ins, attention list, top events | web | web | T7 | 3 | M | — | #519 |
| T9 | Build the DataTable primitive and move the events and bookings tables onto it | web | web | T7 | 3 | L | security-reviewer | #520 |
| T10 | Turn the create-event form into a wizard | web | web | T7 | 3 | M | — | #521 |
| T11 | Move every remaining screen onto the tokens and drop the aliases | web | web | T2, T3, T4, T5, T6, T7, T8, T9, T10 | 5 | M | — | #522 |
| T12 | Run the accessibility and bundle pass and update the docs | web | web | T11 | 6 | M | — | #523 |

Kinds: `web`. Every task also gets the `verifier` and `code-reviewer`, and the `diagram-conformance-reviewer` when it cites diagram steps. A `—` in Reviewers means only those: no task adds a route, a consumer, a migration or a read-then-write on shared state.

```mermaid
flowchart LR
    T1 --> T2
    T1 --> T3
    T4 --> T3
    T1 --> T4
    T4 --> T5
    T5 --> T6
    T1 --> T7
    T7 --> T8
    T7 --> T9
    T7 --> T10
    T2 --> T11
    T3 --> T11
    T4 --> T11
    T5 --> T11
    T6 --> T11
    T7 --> T11
    T8 --> T11
    T9 --> T11
    T10 --> T11
    T11 --> T12
```

**Every task keeps the build green.** The static set, run in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run check:bundle`. A task that changes a screen the Playwright specs use updates `web/e2e/` in the same PR and also runs `scripts/run-web-e2e.sh`, so no task leaves the end-to-end flow broken for a later one. Each task adds its own tests next to its code. The admin specs are split by area (`admin-shell`, `admin-dashboard`, `admin-tables`, `admin-wizard`), and a task moves the steps it changes out of `admin.spec.ts` into its own file, so tasks in the same wave do not conflict.

## T1 — Add design tokens and move shared primitives onto them

- **Goal:** one token set drives the shared primitives, with the cinema palette.
- **Requirements:** R1, R2
- **Diagram steps:** D1.4
- **Skill:** none
- **Files:** `web/src/styles.css`, `web/src/shared/ui/*`, `web/scripts/check-tokens.mjs`, `web/package.json`
- **Done when:**
  - [ ] `@theme` defines colour roles, radius, shadow, type scale and motion; the primary role is crimson over a near-black chrome
  - [ ] Existing `shared/ui` components (Button, Badge, Notice, Tabs, Table, StatCard, StickyBar, PosterArt) use roles only
  - [ ] `check-tokens.mjs` runs inside `npm run lint` and fails on a raw palette class in `shared/ui`
  - [ ] The old `brand-*` classes stay as aliases so unmigrated screens still build
  - [ ] A reduced-motion media rule turns off transitions and animations
  - [ ] A unit test checks that every text and background token pair meets 4.5:1
- **Verify:** the static set
- **Environment:** none
- **Out of scope:** Screens outside `shared/ui` (T2 to T11).

## T2 — Rebuild the site shell and the tickets wallet

- **Goal:** the client frame and the ticket list look like a cinema site.
- **Requirements:** R16, R17, R30
- **Diagram steps:** D4.1–D4.10, D5.13–D5.14
- **Skill:** none
- **Files:** `web/src/app/layout/**`, `web/src/app/pages/BookingsPage.tsx`, `web/src/app/pages/bookings/**`, `web/src/features/bookings/components/**`, `web/e2e/**`
- **Done when:**
  - [ ] Restyled `SiteHeader` and `SiteFooter` with My tickets in place of My bookings, and a bottom tab bar below 768 px
  - [ ] `BookingGroups` and `TicketCard` become the wallet: upcoming stubs first, past and cancelled muted, paginated; the ticket view keeps its Print action
  - [ ] The no-access and retry states render inside the new layout
  - [ ] Admin link rule and routes unchanged
- **Verify:** the static set and `scripts/run-web-e2e.sh`
- **Environment:** services: user, event, booking, product, web
- **Out of scope:** The stepper (T5, T6).

## T3 — Build the home page: hero, quick-booking bar, poster tabs

- **Goal:** the home page is a poster wall with a hero and a quick-booking bar.
- **Requirements:** R2, R3, R4, R5, R6
- **Diagram steps:** D1.1–D1.10
- **Skill:** none
- **Files:** `web/src/features/events/**`, `web/src/app/pages/EventsPage.tsx`, `web/e2e/**`
- **Done when:**
  - [ ] The hero (extending `FeaturedEvent`) shows the five soonest on-sale events and does not autoplay under reduced motion
  - [ ] Tabs Now showing, This week and Coming soon hold events by the exclusive windows of R4; an empty tab links to the next non-empty one
  - [ ] The quick bar picks an event and opens `/events/{id}/book`
  - [ ] Portrait poster cards replace the landscape cards
- **Verify:** the static set and `scripts/run-web-e2e.sh`
- **Environment:** services: user, event, booking, product, web
- **Out of scope:** A server-side genre or image field (A1).

## T4 — Rebuild the event page: poster header, status, sticky Book bar

- **Goal:** the event page leads with the poster and one clear action.
- **Requirements:** R7, R8
- **Diagram steps:** D1.7–D1.8
- **Skill:** none
- **Files:** `web/src/app/routes.tsx`, `web/src/app/pages/EventPage.tsx`, `web/src/features/events/components/EventBanner.tsx`, `web/e2e/**`
- **Done when:**
  - [ ] Poster, title, date, venue and Book tickets above the fold; the existing `StickyBar` carries the action below 768 px only
  - [ ] Cancelled, paused and ended events show the notice and reason and no book action
  - [ ] About and Food and drinks are tabs kept in the URL; the current seats section stays on the page until T5
  - [ ] The route `/events/{id}/book` exists and renders the current seat selection until T5 replaces it
- **Verify:** the static set and `scripts/run-web-e2e.sh`
- **Environment:** services: user, event, booking, product, web
- **Out of scope:** The booking steps (T5, T6).

## T5 — Build the stepper shell, the Seats step and resume from the URL

- **Goal:** seats are chosen in a stepper that survives a reload.
- **Requirements:** R9, R10, R11, R15, R31, R32
- **Diagram steps:** D2.1–D2.6, D3.1–D3.10, D3.23–D3.31, D8.1–D8.4
- **Skill:** none
- **Files:** `web/src/app/pages/booking/**`, `web/src/app/pages/BookingPage.tsx`, `web/src/features/seats/**`, `web/src/features/bookings/**`, `web/e2e/booking.spec.ts`
- **Done when:**
  - [ ] A four-step indicator marks the current step; Seats at `/events/{id}/book`, the rest at `/bookings/{id}`
  - [ ] The seat map keeps `SeatLegend` and adds a screen marker; states use the API words available, reserved and booked plus selected, each by shape or label
  - [ ] The summary lists seats and total beside the map and in the sticky bar on a phone
  - [ ] `/bookings/{id}` resumes by status (pending, held, confirmed); the current progress, discount, add-on and cancel controls remain
  - [ ] A timeout, network error or 502, 503 or 504 on create reads the booking list and resumes only a pending or held booking created since the request began; the 10-seat cap, a cancelled event and a seat taken after create show their own reasons
- **Verify:** the static set and `scripts/run-web-e2e.sh`
- **Environment:** services: user, event, booking, product, web
- **Out of scope:** Food, Review and Ticket polish (T6).

## T6 — Build the Food and drinks, Review and Ticket steps with the hold countdown

- **Goal:** finish the purchase with a visible hold.
- **Requirements:** R9, R12, R13, R14, R15, R16, R17, R31, R32
- **Diagram steps:** D2.7–D2.18, D3.11–D3.22, D3.32–D3.36, D8.5–D8.10, D4.7–D4.10
- **Skill:** none
- **Files:** `web/src/app/pages/booking/**`, `web/src/features/addons/**`, `web/src/features/bookings/**`, `web/e2e/booking.spec.ts`
- **Done when:**
  - [ ] The existing countdown (`HeldBooking`, `useCountdown`) shows on every step after the hold; at zero Confirm is disabled and Start again shows
  - [ ] Food and drinks can be skipped, and an out-of-stock item is named while the rest of the cart stays
  - [ ] Review keeps `StarDiscount` and `CancelBooking`; Confirm sends once with progress, and a timeout on confirm reads the booking before any Retry
  - [ ] The Ticket step shows the reference and seats and keeps the Print action; this task owns that page and T2 only restyles the stub
  - [ ] Change seats on a held booking cancels the hold and returns to Seats with the previous selection; a failed cancel keeps the hold
- **Verify:** the static set and `scripts/run-web-e2e.sh`
- **Environment:** services: user, event, booking, product, web
- **Out of scope:** Changing booking, hold or order APIs.

## T7 — Build the admin shell: top bar, collapsible sidebar, command palette

- **Goal:** the admin frame works like an organiser console.
- **Requirements:** R18, R19, R20, R30
- **Diagram steps:** D5.8–D5.14
- **Skill:** none
- **Files:** `web/src/app/pages/admin/AdminLayout.tsx`, `web/src/app/layout/admin/**`, `web/src/shared/ui/CommandPalette.tsx`, `web/e2e/admin-shell.spec.ts`
- **Done when:**
  - [ ] A top bar with global search, View site and the account; a sidebar that collapses to icons and remembers it
  - [ ] Ctrl or Cmd+K opens a palette of sections and events matching the text; Enter opens the choice; Escape closes it and returns focus
  - [ ] A skip link, a visible focus and a tab order through the sidebar
  - [ ] The no-access and retry states render inside the shell
- **Verify:** the static set and `scripts/run-web-e2e.sh`
- **Environment:** services: user, event, booking, product, web
- **Out of scope:** Per-role navigation (epic #425, A1).

## T8 — Extend the admin dashboard: KPIs, check-ins, attention list, top events

- **Goal:** the first admin screen shows sales, check-ins and what needs attention.
- **Requirements:** R21, R30
- **Diagram steps:** D5.1–D5.7, D5.13–D5.14
- **Skill:** none
- **Files:** `web/src/app/pages/admin/OverviewPage.tsx`, `web/src/features/event-admin/**`, `web/src/features/booking-admin/api/**`, `web/e2e/admin-dashboard.spec.ts`
- **Done when:**
  - [ ] `StatCard`s for events on sale, seats sold, sell-through and check-ins (summed over the five events with the most seats sold)
  - [ ] The needs-attention list covers paused events and on-sale events starting within seven days with no sales; top events as hand-built bars
  - [ ] More than 100 events show a notice that the figures cover the first 100
  - [ ] A refused summary read affects only the check-ins card
- **Verify:** the static set and `scripts/run-web-e2e.sh`
- **Environment:** services: user, event, booking, product, web
- **Out of scope:** A sales-over-time series (A4).

## T9 — Build the DataTable primitive and move the events and bookings tables onto it

- **Goal:** the two busiest admin tables sort, filter, select and export.
- **Requirements:** R22, R23, R24, R25
- **Diagram steps:** D6.1–D6.10
- **Skill:** none
- **Files:** `web/src/shared/ui/DataTable.tsx`, `web/src/shared/ui/FilterChips.tsx`, `web/src/shared/lib/csv.ts`, `web/src/features/event-admin/components/EventsTable.tsx`, `web/src/features/booking-admin/components/BookingsTable.tsx`, `web/e2e/admin-tables.spec.ts`
- **Done when:**
  - [ ] Activating a header, by click or Enter or Space, sorts the loaded page, shows the sort and "Sorted within this page", and writes `sort` to the URL with filters and page
  - [ ] Filters show as removable chips with a result count
  - [ ] Selection count and Export CSV of the selected loaded rows; text cells starting with `=`, `+`, `-` or `@` are quoted, numeric cells are not
  - [ ] Skeleton rows keep the header; empty and error states render
- **Verify:** the static set and `scripts/run-web-e2e.sh`
- **Environment:** services: user, event, booking, product, web
- **Out of scope:** Bulk mutations (A5), users and products tables (A8), a server sort (A9).

## T10 — Turn the create-event form into a wizard

- **Goal:** creating an event is a guided flow that saves a draft.
- **Requirements:** R26, R27
- **Diagram steps:** D7.1–D7.12
- **Skill:** none
- **Files:** `web/src/app/pages/admin/CreateEventPage.tsx`, `web/src/features/admin/components/CreateEventForm.tsx`, `web/e2e/admin-wizard.spec.ts`
- **Done when:**
  - [ ] Basics, Schedule, Seating and Review steps, each validated on Next, with the entries kept on Back
  - [ ] Save creates a draft and opens the event, where Publish stays a separate confirmed action
  - [ ] A `400` returns to the step that holds the field
- **Verify:** the static set and `scripts/run-web-e2e.sh`
- **Environment:** services: user, event, booking, product, web
- **Out of scope:** Event images (A1).

## T11 — Move every remaining screen onto the tokens and drop the aliases

- **Goal:** the whole app changes look in one file.
- **Requirements:** R1
- **Diagram steps:** —
- **Skill:** none
- **Files:** `web/src/**`, `web/src/styles.css`, `web/scripts/check-tokens.mjs`, `web/e2e/**`
- **Done when:**
  - [ ] Login, register, profile, orders, and the admin products, stock, users, analytics and check-in screens use the tokens
  - [ ] `check-tokens.mjs` scans all of `web/src` and the old `brand-*` aliases are removed
  - [ ] No behaviour change
- **Verify:** the static set and `scripts/run-web-e2e.sh`
- **Environment:** services: user, event, booking, product, web
- **Out of scope:** New features.

## T12 — Run the accessibility and bundle pass and update the docs

- **Goal:** the new screens are accessible and inside the bundle budget.
- **Requirements:** R28, R29
- **Diagram steps:** —
- **Skill:** none
- **Files:** `web/e2e/a11y.spec.ts`, `web/package.json`, `web/package-lock.json`, `docs/web-ui-roadmap.md`, `docs/running-locally.md`
- **Done when:**
  - [ ] `@axe-core/playwright` reports no serious or critical violation, contrast included, on the home, event, booking, wallet, dashboard and events table pages
  - [ ] `npm run check:bundle` passes under 180 kB gzip
  - [ ] `docs/web-ui-roadmap.md` records this round and what waits for an API epic
  - [ ] `scripts/run-web-e2e.sh` passes
- **Verify:** the static set and `scripts/run-web-e2e.sh`
- **Environment:** services: user, event, booking, product, web
- **Out of scope:** New features.

## Change log

Planned: T9 is sized L; if it exceeds about 400 changed lines the implementer splits the table migrations into a follow-up fix task and records it here.

Changes after approval. Splitting a task or adding a fix task is recorded here; a change to a
requirement or a diagram needs a new approval through `/epic` and `/epic-run`.

- T13-fix (#545): merge main into the epic branch to resolve the web dependency conflict. No requirement or diagram change.
