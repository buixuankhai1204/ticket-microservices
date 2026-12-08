import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ValidateBookingRefsStatus1760400000000 implements MigrationInterface {
  name = 'ValidateBookingRefsStatus1760400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE booking_refs VALIDATE CONSTRAINT booking_refs_status_check_v2`,
    );
  }

  async down(): Promise<void> {}
}
