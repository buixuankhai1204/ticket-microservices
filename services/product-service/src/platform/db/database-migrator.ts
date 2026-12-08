import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { DataSource, type QueryRunner } from 'typeorm';

const MIGRATION_LOCK_KEY = 7431000001;
const MIGRATION_LOCK_POLL_MS = 200;
const MIGRATION_LOCK_DEADLINE_MS = 5 * 60 * 1000;

@Injectable()
export class DatabaseMigrator implements OnModuleInit {
  private readonly logger = new Logger(DatabaseMigrator.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    const lockRunner = this.dataSource.createQueryRunner();
    await lockRunner.connect();
    try {
      await this.acquireMigrationLock(lockRunner);
      const applied = await this.dataSource.runMigrations({
        transaction: 'each',
      });
      this.logger.log(`migrations applied: ${applied.length}`);
    } finally {
      await lockRunner
        .query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY])
        .catch(() => undefined);
      await lockRunner.release();
    }
  }

  private async acquireMigrationLock(lockRunner: QueryRunner): Promise<void> {
    const deadline = Date.now() + MIGRATION_LOCK_DEADLINE_MS;
    for (;;) {
      const [attempt] = await lockRunner.query(
        'SELECT pg_try_advisory_lock($1) AS locked',
        [MIGRATION_LOCK_KEY],
      );
      if (attempt.locked) {
        return;
      }
      if (Date.now() >= deadline) {
        throw new Error('timed out waiting for the migration lock');
      }
      await sleep(MIGRATION_LOCK_POLL_MS);
    }
  }
}
