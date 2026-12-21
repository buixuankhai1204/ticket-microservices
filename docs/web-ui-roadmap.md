# Web UI/UX roadmap

Tracked in [#282](https://github.com/buixuankhai1204/ticket-microservices/issues/282).

## Reference

Ticketmaster ranks first in Similarweb's tickets category for September 2026. Its home, search,
concert and event pages were looked at on 2026-11-30. Only interface patterns are adopted: no
names, logos, artwork or text from another site.

| Pattern seen | Where it lands here |
|---|---|
| Branded header with search on every page | #275 |
| Featured event, image-led cards, date first, "today" badges | #276 |
| Result list with a date block, result count and date filters | #277 |
| Event banner with date, venue and secondary actions; breadcrumbs | #278 |
| Venue map with a stage, coloured sections and zoom | #279 |
| Quantity picker, price filter, ticket panel beside the map | #280 |
| Ticket cards and a ticket view | #281 |

## Cinema-grade site and console

Epic [#510](https://github.com/buixuankhai1204/ticket-microservices/issues/510), spec in
[docs/epics/510-cinema-grade-ui-ux](epics/510-cinema-grade-ui-ux/epic.md). Web only: no service,
gateway, topic or migration changed. The patterns are the common ones of cinema booking sites and
organiser consoles; no site was fetched for this round.

| Area | What landed |
|---|---|
| Design system | colours, radii, shadows and type sizes are tokens in `web/src/styles.css`, checked by `npm run lint` |
| Home | hero carousel, quick-booking bar, portrait posters in Now showing, This week and Coming soon tabs |
| Event page | poster header, status notice, sticky Book bar on a phone |
| Booking | four steps (seats, food and drinks, review, ticket) with an order summary, a hold countdown from the server and resume from the URL |
| My tickets | a wallet with upcoming ticket stubs first, past and cancelled ones below |
| Admin shell | top bar with search, collapsible sidebar, command palette, keyboard use |
| Admin screens | dashboard with sell-through, check-ins and a needs-attention list, tables with sort, filter chips, selection and CSV export, a wizard for new events |

`web/e2e/a11y.spec.ts` fails on any serious or critical accessibility violation, contrast
included, on the home, event, booking, wallet, dashboard and events table pages. Where axe cannot
decide a contrast (text over poster art, symbols on the booking steps), the spec measures the text
colour against every pixel behind it, with each poster forced to its brightest possible background.
That found the home hero scrim too weak (2.00:1 for its smallest text on a phone). It now darkens
the whole poster by at least 55%, as the event banner does. Dialogs, the command palette and hover
or focus states are not scanned.
`npm run check:bundle` keeps the first-load JavaScript under 180 kB gzip.

## Waiting for an API epic

These need API changes: event images, categories, genres, ratings and trailers, cinemas, screens
and show-times, search by city, resale and transfer, waiting room and waitlist, payment,
scannable entry codes, reviews, favourites that follow the account, dashboard figures over time,
and roles per team member. Posters are art generated from the event id, and Now showing, This week
and Coming soon are derived from `starts_at` in the browser.

The app never shows a countdown, a barcode or a scarcity message that the services cannot back.

## Follow-ups

- After Change seats, the seats step re-reads the seat map for the full 10 seconds. It should stop
  once the released seats are free (`web/src/app/pages/booking/SeatsStep.tsx`).
- event-service should answer a refused create with a stable error code, so the create-event
  wizard no longer matches on the message text to pick the step to return to
  (`web/src/features/admin/model/eventWizard.ts`).
- The retry of a product order while product-service catches up with a booking
  (`web/src/features/addons/api/orders.ts`) is not drawn in any design diagram.
