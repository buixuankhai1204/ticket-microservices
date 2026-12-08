import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BookingRefsHeld1760300000000 implements MigrationInterface {
  name = 'BookingRefsHeld1760300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE booking_refs ADD COLUMN IF NOT EXISTS hold_expires_at TIMESTAMPTZ`,
    );
    await queryRunner.query(`
      ALTER TABLE booking_refs ADD CONSTRAINT booking_refs_status_check_v2
        CHECK (status IN ('held', 'confirmed', 'cancelled')) NOT VALID
    `);
    await queryRunner.query(
      `ALTER TABLE booking_refs DROP CONSTRAINT booking_refs_status_check`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM booking_refs WHERE status = 'held'`);
    await queryRunner.query(
      `ALTER TABLE booking_refs DROP CONSTRAINT IF EXISTS booking_refs_status_check_v2`,
    );
    await queryRunner.query(`
      ALTER TABLE booking_refs ADD CONSTRAINT booking_refs_status_check
        CHECK (status IN ('confirmed', 'cancelled')) NOT VALID
    `);
    await queryRunner.query(
      `ALTER TABLE booking_refs DROP COLUMN IF EXISTS hold_expires_at`,
    );
  }
}
