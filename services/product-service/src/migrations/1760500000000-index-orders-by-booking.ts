import type { MigrationInterface, QueryRunner } from 'typeorm';

const INDEX_NAME = 'idx_product_orders_booking';

export class IndexOrdersByBooking1760500000000 implements MigrationInterface {
  name = 'IndexOrdersByBooking1760500000000';
  transaction = false;

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`SET statement_timeout = 0`);
    try {
      const invalid: unknown[] = await queryRunner.query(
        `SELECT 1 FROM pg_index WHERE indexrelid = to_regclass($1) AND NOT indisvalid`,
        [INDEX_NAME],
      );
      if (invalid.length > 0) {
        await queryRunner.query(
          `DROP INDEX CONCURRENTLY IF EXISTS ${INDEX_NAME}`,
        );
      }
      await queryRunner.query(
        `CREATE INDEX CONCURRENTLY IF NOT EXISTS ${INDEX_NAME} ON product_orders (booking_id, created_at DESC, id)`,
      );
    } finally {
      await queryRunner.query(`RESET statement_timeout`);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS ${INDEX_NAME}`);
  }
}
