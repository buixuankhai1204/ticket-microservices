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

## Not copied

These need API changes: event images and categories, search by city, server-side search, resale
and transfer, waiting room and waitlist, seat holds with a countdown, payment, scannable entry
codes, favourites that follow the account.

The app never shows a countdown, a barcode or a scarcity message that the services cannot back.
