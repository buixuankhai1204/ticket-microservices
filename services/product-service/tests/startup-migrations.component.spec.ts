import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN_ID, JWT_ISSUER, JWT_PUBLIC_KEY_FILE } from './common/auth.js';
import { createTestDatabase, type TestDatabase } from './common/postgres.js';

let database: TestDatabase;
const instances: INestApplication[] = [];

beforeAll(async () => {
  database = await createTestDatabase();
  process.env.DATABASE_URL = database.url;
  process.env.JWT_PUBLIC_KEY_FILE = JWT_PUBLIC_KEY_FILE;
  process.env.JWT_ISSUER = JWT_ISSUER;
  process.env.PRODUCT_ADMIN_USER_IDS = ADMIN_ID;
  process.env.LOG_LEVEL = 'silent';
  process.env.KAFKA_CONSUMER_ENABLED = 'false';
});

afterAll(async () => {
  await Promise.allSettled(instances.map((instance) => instance.close()));
  await database?.drop();
});

describe('startup migrations', () => {
  it('lets two instances that start together on one database both come up', async () => {
    const { AppModule } = await import('../src/app.module.js');
    for (let i = 0; i < 2; i++) {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      instances.push(moduleRef.createNestApplication());
    }

    const started = await Promise.allSettled(
      instances.map((instance) => instance.init()),
    );

    expect(started.filter((result) => result.status === 'rejected')).toEqual(
      [],
    );
    const db = await database.connect();
    const index = await db.query(
      `SELECT indisvalid FROM pg_index WHERE indexrelid = to_regclass('idx_product_orders_booking')`,
    );
    await db.end();
    expect(index.rows).toEqual([{ indisvalid: true }]);
  });
});
