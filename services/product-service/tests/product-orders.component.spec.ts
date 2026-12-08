import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseBookingEvent } from '../src/adapter/messaging/kafka/booking-events.js';
import { HandleBookingCancelledUseCase } from '../src/usecase/handle-booking-cancelled.usecase.js';
import { RecordBookingConfirmedUseCase } from '../src/usecase/record-booking-confirmed.usecase.js';
import { RecordBookingHeldUseCase } from '../src/usecase/record-booking-held.usecase.js';
import { startTestApp, type TestApp } from './common/app.js';
import { USER_ID, signToken } from './common/auth.js';
import * as seed from './common/seed.js';

let ctx: TestApp;
let app: NestExpressApplication;
let recordHeld: RecordBookingHeldUseCase;
let recordConfirmed: RecordBookingConfirmedUseCase;
let handleCancelled: HandleBookingCancelledUseCase;

const OTHER_USER_ID = randomUUID();

function uniqueSuffix(): string {
  return randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase();
}

beforeAll(async () => {
  ctx = await startTestApp();
  app = ctx.app;
  recordHeld = app.get(RecordBookingHeldUseCase);
  recordConfirmed = app.get(RecordBookingConfirmedUseCase);
  handleCancelled = app.get(HandleBookingCancelledUseCase);
});

afterAll(async () => {
  await ctx?.stop();
});

interface Menu {
  eventId: string;
  coffee: string;
  sandwich: string;
}

async function seedMenu(stock = 10): Promise<Menu> {
  const eventId = randomUUID();
  const coffee = await seed.createProduct(app, `COF-${uniqueSuffix()}`, 500);
  const sandwich = await seed.createProduct(app, `SAN-${uniqueSuffix()}`, 300);
  await seed.putInventory(app, eventId, coffee, {
    stock_total: stock,
    price_minor: 450,
  });
  await seed.putInventory(app, eventId, sandwich, { stock_total: stock });
  return { eventId, coffee, sandwich };
}

async function confirmBooking(
  eventId: string,
  userId = USER_ID,
): Promise<string> {
  const bookingId = randomUUID();
  await recordConfirmed.execute({
    eventId: randomUUID(),
    bookingId,
    userId,
    ticketedEventId: eventId,
  });
  return bookingId;
}

async function consume(
  eventType: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const event = parseBookingEvent({
    topic: 'booking.events',
    partition: 0,
    offset: '0',
    key: String(payload.booking_id),
    value: Buffer.from(JSON.stringify({ event_id: randomUUID(), ...payload })),
    headers: { event_type: eventType },
  });
  switch (event.kind) {
    case 'held':
      await recordHeld.execute(event.input);
      return;
    case 'confirmed':
      await recordConfirmed.execute(event.input);
      return;
    case 'cancelled':
      await handleCancelled.execute(event.input);
      return;
    case 'skip':
      throw new Error(`${eventType} was skipped`);
  }
}

async function holdBooking(eventId: string, holdsForMs = 10 * 60_000) {
  const booking = {
    booking_id: randomUUID(),
    user_id: USER_ID,
    ticketed_event_id: eventId,
  };
  await consume('BookingHeld', {
    ...booking,
    hold_expires_at: new Date(Date.now() + holdsForMs).toISOString(),
  });
  return booking;
}

async function refStatus(bookingId: string): Promise<string> {
  const rows = await ctx.db.query(
    `SELECT status FROM booking_refs WHERE booking_id = $1`,
    [bookingId],
  );
  return rows.rows[0].status;
}

async function getOrder(orderId: string) {
  return request(app.getHttpServer())
    .get(`/api/v1/product-orders/${orderId}`)
    .set('Authorization', `Bearer ${await signToken(USER_ID)}`);
}

async function placeOrder(
  bookingId: string,
  items: Array<{ product_id: string; quantity: number }>,
  userId = USER_ID,
) {
  return request(app.getHttpServer())
    .post('/api/v1/product-orders')
    .set('Authorization', `Bearer ${await signToken(userId)}`)
    .send({ booking_id: bookingId, items });
}

async function listOrders(query: string, userId = USER_ID) {
  return request(app.getHttpServer())
    .get(`/api/v1/product-orders${query}`)
    .set('Authorization', `Bearer ${await signToken(userId)}`);
}

async function cancelOrder(orderId: string, userId = USER_ID) {
  return request(app.getHttpServer())
    .delete(`/api/v1/product-orders/${orderId}`)
    .set('Authorization', `Bearer ${await signToken(userId)}`);
}

async function stock(menu: Menu, productId: string): Promise<number> {
  const response = await request(app.getHttpServer())
    .get(`/api/v1/products/events/${menu.eventId}/menu`)
    .expect(200);
  const line = response.body.data.find(
    (entry: { product: { id: string } }) => entry.product.id === productId,
  );
  return line.stock_available;
}

async function publishedFor(bookingId: string) {
  const rows = await ctx.db.query(
    `SELECT event_type, payload FROM outbox_tap WHERE aggregate_id = $1 ORDER BY created_at, id`,
    [bookingId],
  );
  return rows.rows as Array<{
    event_type: string;
    payload: Record<string, any>;
  }>;
}

describe('placing an order', () => {
  it('prices from the event menu, takes the stock and publishes ProductOrderPlaced', async () => {
    const menu = await seedMenu();
    const bookingId = await confirmBooking(menu.eventId);

    const response = await placeOrder(bookingId, [
      { product_id: menu.coffee, quantity: 2 },
      { product_id: menu.sandwich, quantity: 1 },
    ]).then((r) => {
      expect(r.status).toBe(201);
      return r;
    });

    expect(response.body).toMatchObject({
      booking_id: bookingId,
      ticketed_event_id: menu.eventId,
      status: 'placed',
      currency: 'USD',
      total_minor: 2 * 450 + 300,
      item_count: 3,
    });
    expect(response.body.items).toHaveLength(2);
    expect(await stock(menu, menu.coffee)).toBe(8);
    expect(await stock(menu, menu.sandwich)).toBe(9);

    const events = await publishedFor(bookingId);
    expect(events.map((e) => e.event_type)).toEqual(['ProductOrderPlaced']);
    expect(events[0].payload).toMatchObject({
      order_id: response.body.id,
      booking_id: bookingId,
      user_id: USER_ID,
      ticketed_event_id: menu.eventId,
      total_minor: 1200,
      item_count: 3,
    });
    expect(events[0].payload.items).toHaveLength(2);

    const fetched = await request(app.getHttpServer())
      .get(`/api/v1/product-orders/${response.body.id}`)
      .set('Authorization', `Bearer ${await signToken(USER_ID)}`)
      .expect(200);
    expect(fetched.body.id).toBe(response.body.id);
    await request(app.getHttpServer())
      .get(`/api/v1/product-orders/${response.body.id}`)
      .set('Authorization', `Bearer ${await signToken(OTHER_USER_ID)}`)
      .expect(404);

    const list = await request(app.getHttpServer())
      .get('/api/v1/product-orders?limit=100')
      .set('Authorization', `Bearer ${await signToken(USER_ID)}`)
      .expect(200);
    expect(
      list.body.data.some((o: { id: string }) => o.id === response.body.id),
    ).toBe(true);
    expect(list.body.pagination.limit).toBe(100);
  });

  it('rejects what it cannot place without touching stock or publishing', async () => {
    const menu = await seedMenu();
    const item = (productId: string, quantity = 1) => ({
      product_id: productId,
      quantity,
    });

    const unconfirmed = await placeOrder(randomUUID(), [item(menu.coffee)]);
    expect(unconfirmed.status).toBe(409);
    expect(unconfirmed.body).toEqual({ error: 'booking not confirmed' });

    const foreign = await confirmBooking(menu.eventId, OTHER_USER_ID);
    expect((await placeOrder(foreign, [item(menu.coffee)])).status).toBe(404);

    const bookingId = await confirmBooking(menu.eventId);
    expect((await placeOrder(bookingId, [item(menu.coffee, 0)])).status).toBe(
      400,
    );
    expect(
      (await placeOrder(bookingId, [item(menu.coffee), item(menu.coffee)]))
        .status,
    ).toBe(400);

    const notOnMenu = await placeOrder(bookingId, [item(randomUUID())]);
    expect(notOnMenu.status).toBe(409);
    expect(notOnMenu.body.error).toContain('product not available');

    const euro = await seed.createProduct(
      app,
      `EUR-${uniqueSuffix()}`,
      100,
      'EUR',
    );
    await seed.putInventory(app, menu.eventId, euro, { stock_total: 5 });
    expect(
      (await placeOrder(bookingId, [item(menu.coffee), item(euro)])).status,
    ).toBe(400);

    const tooMany = await placeOrder(bookingId, [item(menu.coffee, 11)]);
    expect(tooMany.status).toBe(400);

    await seed.adjustStock(app, menu.eventId, menu.sandwich, -9);
    const short = await placeOrder(bookingId, [
      item(menu.coffee, 2),
      item(menu.sandwich, 2),
    ]);
    expect(short.status).toBe(409);
    expect(short.body).toEqual({ error: 'insufficient stock' });
    expect(await stock(menu, menu.coffee)).toBe(10);
    expect(await stock(menu, menu.sandwich)).toBe(1);
    expect(await publishedFor(bookingId)).toEqual([]);

    expect((await placeOrder(bookingId, [item(menu.coffee)])).status).toBe(201);
    const second = await placeOrder(bookingId, [item(menu.coffee)]);
    expect(second.status).toBe(409);
    expect(second.body).toEqual({ error: 'order already exists for booking' });
  });

  it('never oversells under concurrent orders', async () => {
    const menu = await seedMenu(3);
    const bookings = await Promise.all(
      Array.from({ length: 10 }, () => confirmBooking(menu.eventId)),
    );
    const results = await Promise.all(
      bookings.map((bookingId) =>
        placeOrder(bookingId, [{ product_id: menu.coffee, quantity: 1 }]),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(3);
    expect(statuses.filter((s) => s === 409)).toHaveLength(7);
    expect(await stock(menu, menu.coffee)).toBe(0);
  });
});

describe('cancelling an order', () => {
  it('restocks and publishes once, is owner-only and idempotent, and allows ordering again', async () => {
    const menu = await seedMenu();
    const bookingId = await confirmBooking(menu.eventId);
    const placed = await placeOrder(bookingId, [
      { product_id: menu.coffee, quantity: 3 },
    ]);
    expect(placed.status).toBe(201);
    expect(await stock(menu, menu.coffee)).toBe(7);

    expect((await cancelOrder(placed.body.id, OTHER_USER_ID)).status).toBe(404);

    const cancelled = await cancelOrder(placed.body.id);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'customer_cancelled',
    });
    expect(await stock(menu, menu.coffee)).toBe(10);

    const again = await cancelOrder(placed.body.id);
    expect(again.status).toBe(200);
    expect(await stock(menu, menu.coffee)).toBe(10);

    const events = await publishedFor(bookingId);
    expect(events.map((e) => e.event_type)).toEqual([
      'ProductOrderPlaced',
      'ProductOrderCancelled',
    ]);
    expect(events[1].payload).toMatchObject({
      order_id: placed.body.id,
      reason: 'customer_cancelled',
      total_minor: 3 * 450,
    });

    const replaced = await placeOrder(bookingId, [
      { product_id: menu.coffee, quantity: 1 },
    ]);
    expect(replaced.status).toBe(201);
  });
});

describe('listing orders by booking', () => {
  it("returns only the caller's orders for that booking and refuses an id that is not a UUID", async () => {
    const menu = await seedMenu();
    const items = [{ product_id: menu.coffee, quantity: 1 }];
    const bookingId = await confirmBooking(menu.eventId);
    const first = await placeOrder(bookingId, items);
    expect(first.status).toBe(201);
    expect((await cancelOrder(first.body.id)).status).toBe(200);
    const second = await placeOrder(bookingId, items);
    expect(second.status).toBe(201);
    const otherBooking = await confirmBooking(menu.eventId);
    const elsewhere = await placeOrder(otherBooking, items);
    expect(elsewhere.status).toBe(201);
    const foreignBooking = await confirmBooking(menu.eventId, OTHER_USER_ID);
    const foreign = await placeOrder(foreignBooking, items, OTHER_USER_ID);
    expect(foreign.status).toBe(201);

    const ids = (response: { body: { data: Array<{ id: string }> } }) =>
      response.body.data.map((order) => order.id);

    const filtered = await listOrders(`?booking_id=${bookingId}`);
    expect(filtered.status).toBe(200);
    expect(ids(filtered)).toEqual([second.body.id, first.body.id]);
    expect(filtered.body.pagination).toEqual({
      limit: 20,
      offset: 0,
      total: 2,
      has_more: false,
    });

    const paged = await listOrders(`?booking_id=${bookingId}&limit=1&offset=1`);
    expect(ids(paged)).toEqual([first.body.id]);
    expect(paged.body.pagination).toEqual({
      limit: 1,
      offset: 1,
      total: 2,
      has_more: false,
    });

    const unfiltered = ids(await listOrders('?limit=100'));
    expect(unfiltered).toEqual(
      expect.arrayContaining([
        first.body.id,
        second.body.id,
        elsewhere.body.id,
      ]),
    );
    expect(unfiltered).not.toContain(foreign.body.id);

    const guessed = await listOrders(`?booking_id=${foreignBooking}`);
    expect(guessed.status).toBe(200);
    expect(guessed.body).toEqual({
      data: [],
      pagination: { limit: 20, offset: 0, total: 0, has_more: false },
    });
    expect(
      ids(await listOrders(`?booking_id=${foreignBooking}`, OTHER_USER_ID)),
    ).toEqual([foreign.body.id]);

    for (const invalid of [
      'not-a-uuid',
      '',
      `${bookingId}&booking_id=${bookingId}`,
    ]) {
      expect((await listOrders(`?booking_id=${invalid}`)).status).toBe(400);
    }
  });
});

describe('booking events', () => {
  it('cancels placed orders when the booking is cancelled, once, and never resurrects it', async () => {
    const menu = await seedMenu();
    const bookingId = await confirmBooking(menu.eventId);
    const placed = await placeOrder(bookingId, [
      { product_id: menu.coffee, quantity: 4 },
    ]);
    expect(placed.status).toBe(201);
    expect(await stock(menu, menu.coffee)).toBe(6);

    const cancelEvent = {
      eventId: randomUUID(),
      bookingId,
      userId: USER_ID,
      ticketedEventId: menu.eventId,
    };
    expect(await handleCancelled.execute(cancelEvent)).toEqual({
      duplicate: false,
      cancelledOrders: 1,
    });
    expect(await stock(menu, menu.coffee)).toBe(10);
    expect(await handleCancelled.execute(cancelEvent)).toEqual({
      duplicate: true,
      cancelledOrders: 0,
    });
    expect(await stock(menu, menu.coffee)).toBe(10);

    const events = await publishedFor(bookingId);
    expect(events.map((e) => e.event_type)).toEqual([
      'ProductOrderPlaced',
      'ProductOrderCancelled',
    ]);
    expect(events[1].payload.reason).toBe('booking_cancelled');

    const fetched = await request(app.getHttpServer())
      .get(`/api/v1/product-orders/${placed.body.id}`)
      .set('Authorization', `Bearer ${await signToken(USER_ID)}`)
      .expect(200);
    expect(fetched.body.status).toBe('cancelled');

    await recordConfirmed.execute({
      eventId: randomUUID(),
      bookingId,
      userId: USER_ID,
      ticketedEventId: menu.eventId,
    });
    const blocked = await placeOrder(bookingId, [
      { product_id: menu.coffee, quantity: 1 },
    ]);
    expect(blocked.status).toBe(409);
    expect(blocked.body).toEqual({ error: 'booking cancelled' });
  });
});

describe('ordering during a seat hold', () => {
  it('takes the order and keeps it when the booking is confirmed', async () => {
    const menu = await seedMenu();
    const booking = await holdBooking(menu.eventId);

    const placed = await placeOrder(booking.booking_id, [
      { product_id: menu.coffee, quantity: 2 },
    ]);
    expect(placed.status).toBe(201);
    expect(placed.body).toMatchObject({ status: 'placed', total_minor: 900 });
    expect(await stock(menu, menu.coffee)).toBe(8);

    await consume('BookingConfirmed', booking);

    expect(await refStatus(booking.booking_id)).toBe('confirmed');
    expect((await getOrder(placed.body.id)).body.status).toBe('placed');
    expect(await stock(menu, menu.coffee)).toBe(8);
    expect(
      (await publishedFor(booking.booking_id)).map((e) => e.event_type),
    ).toEqual(['ProductOrderPlaced']);
  });

  it('refuses an expired hold without touching stock, until a confirmation arrives', async () => {
    const menu = await seedMenu();
    const booking = await holdBooking(menu.eventId, -1000);
    const items = [{ product_id: menu.coffee, quantity: 2 }];

    const late = await placeOrder(booking.booking_id, items);
    expect(late.status).toBe(409);
    expect(late.body).toEqual({ error: 'booking hold expired' });
    expect(await stock(menu, menu.coffee)).toBe(10);
    expect(await publishedFor(booking.booking_id)).toEqual([]);

    await consume('BookingConfirmed', booking);
    expect((await placeOrder(booking.booking_id, items)).status).toBe(201);
  });

  it('releases the order and its stock when the hold ends in a cancellation', async () => {
    const menu = await seedMenu();
    const booking = await holdBooking(menu.eventId);
    const placed = await placeOrder(booking.booking_id, [
      { product_id: menu.coffee, quantity: 3 },
    ]);
    expect(placed.status).toBe(201);
    expect(await stock(menu, menu.coffee)).toBe(7);

    await consume('BookingCancelled', { ...booking, reason: 'hold_expired' });

    expect(await refStatus(booking.booking_id)).toBe('cancelled');
    expect((await getOrder(placed.body.id)).body).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'booking_cancelled',
    });
    expect(await stock(menu, menu.coffee)).toBe(10);
    const events = await publishedFor(booking.booking_id);
    expect(events.map((e) => e.event_type)).toEqual([
      'ProductOrderPlaced',
      'ProductOrderCancelled',
    ]);
    expect(events[1].payload.reason).toBe('booking_cancelled');
  });
});
