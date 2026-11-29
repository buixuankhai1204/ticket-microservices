import { createPublicKey, type KeyObject } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerAs } from '@nestjs/config';
import { z } from 'zod';

const MIN_RSA_KEY_BITS = 2048;

function readRsaPublicKey(path: string): KeyObject | undefined {
  try {
    const pem = readFileSync(path, 'utf8');
    if (!pem.includes('BEGIN PUBLIC KEY')) {
      return undefined;
    }
    const key = createPublicKey(pem);
    const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
    return key.asymmetricKeyType === 'rsa' && bits >= MIN_RSA_KEY_BITS
      ? key
      : undefined;
  } catch {
    return undefined;
  }
}

const rsaPublicKeyFile = z
  .string()
  .min(1)
  .transform((path, context) => {
    const key = readRsaPublicKey(path);
    if (!key) {
      context.addIssue({
        code: 'custom',
        message: `must name a PEM RSA public key of at least ${MIN_RSA_KEY_BITS} bits`,
      });
      return z.NEVER;
    }
    return key;
  });

const uuidList = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  )
  .pipe(z.array(z.uuid()));

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(8086),
    DATABASE_URL: z.string().min(1),
    DB_MAX_CONNS: z.coerce.number().int().min(2).max(200).default(20),
    DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).default(10000),
    DB_LOCK_TIMEOUT_MS: z.coerce.number().int().min(100).default(5000),
    JWT_PUBLIC_KEY_FILE: rsaPublicKeyFile,
    JWT_ISSUER: z.string().min(1).default('user-service'),
    PRODUCT_ADMIN_USER_IDS: uuidList,
    DEFAULT_CURRENCY: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .default('USD'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    ORDER_MAX_LINES: z.coerce.number().int().min(1).max(100).default(20),
    ORDER_MAX_QUANTITY_PER_LINE: z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .default(10),
    KAFKA_CONSUMER_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    KAFKA_BROKERS: z.string().default(''),
    KAFKA_CONSUMER_MAX_ATTEMPTS: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20),
    KAFKA_GROUP_SUFFIX: z
      .string()
      .regex(/^[A-Za-z0-9._-]*$/)
      .default(''),
  })
  .superRefine((values, context) => {
    if (values.KAFKA_CONSUMER_ENABLED && values.KAFKA_BROKERS.trim() === '') {
      context.addIssue({
        code: 'custom',
        path: ['KAFKA_BROKERS'],
        message: 'is required when KAFKA_CONSUMER_ENABLED is true',
      });
    }
  });

export function loadConfig(env: NodeJS.ProcessEnv) {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`invalid configuration: ${issues}`);
  }
  const values = parsed.data;
  return {
    nodeEnv: values.NODE_ENV,
    port: values.PORT,
    databaseUrl: values.DATABASE_URL,
    dbMaxConns: values.DB_MAX_CONNS,
    dbStatementTimeoutMs: values.DB_STATEMENT_TIMEOUT_MS,
    dbLockTimeoutMs: values.DB_LOCK_TIMEOUT_MS,
    jwtPublicKey: values.JWT_PUBLIC_KEY_FILE,
    jwtIssuer: values.JWT_ISSUER,
    adminUserIds: new Set<string>(values.PRODUCT_ADMIN_USER_IDS),
    defaultCurrency: values.DEFAULT_CURRENCY,
    logLevel: values.LOG_LEVEL,
    orderMaxLines: values.ORDER_MAX_LINES,
    orderMaxQuantityPerLine: values.ORDER_MAX_QUANTITY_PER_LINE,
    kafka: {
      enabled: values.KAFKA_CONSUMER_ENABLED,
      brokers: values.KAFKA_BROKERS.split(',')
        .map((broker) => broker.trim())
        .filter((broker) => broker.length > 0),
      maxAttempts: values.KAFKA_CONSUMER_MAX_ATTEMPTS,
      groupSuffix: values.KAFKA_GROUP_SUFFIX,
    },
  };
}

export type AppConfig = ReturnType<typeof loadConfig>;

export const appConfig = registerAs('app', (): AppConfig =>
  loadConfig(process.env),
);
