import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PostgresBookingRefRepository } from '../src/adapter/repository/postgres/postgres-booking-ref.repository.js';
import { PostgresProcessedEventRepository } from '../src/adapter/repository/postgres/postgres-processed-event.repository.js';
import { TypeOrmTransactor } from '../src/adapter/repository/postgres/typeorm.transactor.js';
import {
  BookingRef,
  type BookingRefStatus,
} from '../src/domain/booking-ref.js';
import { ValidationError } from '../src/domain/errors.js';
import { CreateCatalog1760100000000 } from '../src/migrations/1760100000000-create-catalog.js';
import { CreateOrdersAndOutbox1760200000000 } from '../src/migrations/1760200000000-create-orders-and-outbox.js';
import { BookingRefsHeld1760300000000 } from '../src/migrations/1760300000000-booking-refs-held.js';
import { ValidateBookingRefsStatus1760400000000 } from '../src/migrations/1760400000000-validate-booking-refs-status.js';
import { IndexOrdersByBooking1760500000000 } from '../src/migrations/1760500000000-index-orders-by-booking.js';
import { RecordBookingHeldUseCase } from '../src/usecase/record-booking-held.usecase.js';
import { createTestDatabase, type TestDatabase } from './common/postgres.js';

let database: TestDatabase;
let dataSource: DataSource;
let transactor: TypeOrmTransactor;
const bookingRefs = new PostgresBookingRefRepository();

beforeAll(async () => {
  database = await createTestDatabase();
  dataSource = new DataSource({
    type: 'postgres',
    url: database.url,
    migrations: [
      CreateCatalog1760100000000,
      CreateOrdersAndOutbox1760200000000,
      BookingRefsHeld1760300000000,
      ValidateBookingRefsStatus1760400000000,
      IndexOrdersByBooking1760500000000,
    ],
  });
  await dataSource.initialize();
  await dataSource.runMigrations({ transaction: 'each' });
  transactor = new TypeOrmTransactor(dataSource);
});

afterAll(async () => {
  await dataSource?.destroy();
  await database?.drop();
});

function identity() {
  return {
    bookingId: randomUUID(),
    userId: randomUUID(),
    ticketedEventId: randomUUID(),
  };
}

function find(bookingId: string) {
  return transactor.run((tx) => bookingRefs.findForShare(tx, bookingId));
}

const HOLD_EXPIRES_AT = new Date('2026-12-08T10:10:00.123Z');

const arrive: Record<
  BookingRefStatus,
  (id: ReturnType<typeof identity>) => Promise<void>
> = {
  held: (id) =>
    transactor.run((tx) =>
      bookingRefs.insertHeldIfAbsent(
        tx,
        BookingRef.held(id, HOLD_EXPIRES_AT, new Date()),
      ),
    ),
  confirmed: (id) =>
    transactor.run((tx) =>
      bookingRefs.upsertConfirmed(tx, BookingRef.confirmed(id, new Date())),
    ),
  cancelled: (id) =>
    transactor.run((tx) =>
      bookingRefs.upsertCancelled(tx, BookingRef.cancelled(id, new Date())),
    ),
};

const RANK: BookingRefStatus[] = ['held', 'confirmed', 'cancelled'];

describe('booking ref projection', () => {
  it.each<BookingRefStatus[]>([
    ['held', 'confirmed', 'cancelled'],
    ['held', 'cancelled', 'confirmed'],
    ['confirmed', 'held', 'cancelled'],
    ['confirmed', 'cancelled', 'held'],
    ['cancelled', 'held', 'confirmed'],
    ['cancelled', 'confirmed', 'held'],
  ])('never moves down in rank when %s, %s, %s arrive', async (...order) => {
    const id = identity();
    let highest = 0;
    for (const status of order) {
      await arrive[status](id);
      highest = Math.max(highest, RANK.indexOf(status));
      expect(await find(id.bookingId)).toMatchObject({
        ...id,
        status: RANK[highest],
      });
    }
  });

  it('stores a hold with its expiry and event id together, once', async () => {
    const processed = new PostgresProcessedEventRepository();
    const useCase = new RecordBookingHeldUseCase(
      transactor,
      processed,
      bookingRefs,
    );
    const id = identity();
    const input = {
      ...id,
      eventId: randomUUID(),
      holdExpiresAt: HOLD_EXPIRES_AT,
    };

    await expect(
      useCase.execute({ ...input, userId: 'not-a-uuid' }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await useCase.execute(input)).toEqual({ duplicate: false });
    expect(await useCase.execute(input)).toEqual({ duplicate: true });

    const ref = await find(id.bookingId);
    expect(ref).toMatchObject({
      ...id,
      status: 'held',
      holdExpiresAt: HOLD_EXPIRES_AT,
    });
    expect(() => ref?.assertOrderableBy(id.userId)).toThrow(
      'booking not confirmed',
    );
  });
});
