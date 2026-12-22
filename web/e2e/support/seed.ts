import { createSign, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  expect,
  type APIRequestContext,
  type APIResponse,
} from '@playwright/test';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`set ${name}, or run scripts/run-web-e2e.sh`);
  }
  return value;
}

export function adminToken(): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: 'user-service',
    sub: required('E2E_ADMIN_USER_ID'),
    email: 'e2e-admin@example.com',
    exp: Math.floor(Date.now() / 1000) + 600,
  })}`;
  const signature = createSign('RSA-SHA256')
    .update(unsigned)
    .sign(
      readFileSync(required('E2E_JWT_PRIVATE_KEY_FILE'), 'utf8'),
      'base64url',
    );
  return `${unsigned}.${signature}`;
}

async function body<T>(response: APIResponse): Promise<T> {
  expect(response.ok(), `${response.url()} ${await response.text()}`).toBe(
    true,
  );
  return (await response.json()) as T;
}

export async function seedEventWithAddOn(
  request: APIRequestContext,
  priceMinor = 2500,
) {
  const headers = { Authorization: `Bearer ${adminToken()}` };
  const run = randomUUID().slice(0, 8);
  const eventName = `End-to-end show ${run}`;
  const productName = `End-to-end cola ${run}`;
  const day = 24 * 60 * 60 * 1000;

  const { event } = await body<{ event: { id: string } }>(
    await request.post('/api/v1/events', {
      headers,
      data: {
        name: eventName,
        description: 'Seeded by the web end-to-end test.',
        venue: 'Test hall',
        starts_at: new Date(Date.now() + 30 * day).toISOString(),
        ends_at: new Date(Date.now() + 31 * day).toISOString(),
        layout: {
          sections: [
            {
              name: 'Floor',
              rows: 2,
              seats_per_row: 5,
              price_minor: priceMinor,
            },
          ],
          exceptions: [],
        },
      },
    }),
  );
  const product = await body<{ id: string }>(
    await request.post('/api/v1/products', {
      headers,
      data: {
        sku: `E2E-${run.toUpperCase()}`,
        name: productName,
        category: 'drink',
        price_minor: 400,
        currency: 'USD',
      },
    }),
  );
  await body(
    await request.put(
      `/api/v1/products/events/${event.id}/inventory/${product.id}`,
      { headers, data: { stock_total: 20 } },
    ),
  );

  return { eventId: event.id, eventName, productName };
}
