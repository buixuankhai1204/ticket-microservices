# product-service

`product-service` (NestJS 12 / TypeORM 1.1 / Postgres, `services/product-service`) is the first Node service: the food/drink/add-on catalog, per-event menu and stock, and product orders placed against a confirmed booking (`docs/sagas/product-order.md`). It consumes `BookingConfirmed` / `BookingCancelled` into a local `booking_refs` projection (one Nest Kafka consumer group, `product-service-booking-events`, with manual commit, capped retry and a `booking.events.dlq`), and publishes `ProductOrderPlaced` / `ProductOrderCancelled` through the outbox to `product_order.events`, which analytics-service projects into `product_order_outcomes`. Build/lint per service with `npm run build`, `npm run lint` (oxlint), `npm run format:check` (prettier) and `npm run typecheck`; tests via `scripts/run-tests.sh [unit|integration|component] product`.

## Layers in NestJS + TypeORM

Same layers and the same dependency rule, expressed for NestJS + TypeORM (ESM, so relative
imports end in `.js`):

- Ports in `src/platform/port/` are **abstract classes**, which double as Nest DI tokens
  (`{ provide: ProductRepository, useClass: PostgresProductRepository }` in a module). The
  transaction handle is `TxContext = EntityManager` (type-only import from `typeorm`), and the
  usecase opens the transaction through the `Transactor` port (`run(fn, { readOnly })`) rather than
  holding a pool; repositories take `(tx, …)` and never begin their own.
- `usecase/` may use `@Injectable()` from `@nestjs/common` for DI metadata and nothing else
  framework-, driver- or HTTP-shaped. `domain/` imports no `@nestjs/*`, `typeorm`, `pg`,
  `class-validator`, etc. Modules under `src/modules/` plus `main.ts`/`app.module.ts` are the
  composition root and are exempt from the layer check.
- TypeORM entity classes live in `adapter/repository/postgres/entities/` and are mapped
  explicitly to domain entities; specialised statements (atomic stock `UPDATE`, upserts) are raw
  SQL on the transaction's `EntityManager`.
- Migrations are TypeORM migration classes (`src/migrations/<timestamp>-<name>.ts`, SQL inside
  `up()`/`down()`), registered explicitly in the `DataSource`, applied at startup under a
  `pg_advisory_lock`, recorded in `schema_migrations`; the expand/contract rules above apply
  unchanged and `migration-safety-check.sh` scans these files (ignoring `down()`).
- Driver errors are translated once, in the `Transactor` adapter, into domain errors
  (`23505` ⇒ conflict, `23503` ⇒ not found, …); a consumer classifies transient vs permanent from
  `QueryFailedError.driverError.code` exactly as the SQLSTATE rule above says.
- Cross-cutting providers are registered through `APP_PIPE` / `APP_FILTER`; one global exception
  filter returns `{ "error": "<string>" }`, request metrics are a middleware (so guard/pipe
  rejections are counted), and access logs come from `nestjs-pino`.
