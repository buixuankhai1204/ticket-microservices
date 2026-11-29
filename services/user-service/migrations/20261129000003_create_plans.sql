CREATE TABLE IF NOT EXISTS plans (
    id               UUID   PRIMARY KEY DEFAULT gen_random_uuid(),
    code             TEXT   NOT NULL,
    billing_interval TEXT   NOT NULL CHECK (billing_interval IN ('month', 'year')),
    price_minor      BIGINT NOT NULL CHECK (price_minor > 0),
    currency         TEXT   NOT NULL CHECK (char_length(currency) = 3),
    UNIQUE (code, billing_interval)
);

INSERT INTO plans (code, billing_interval, price_minor, currency) VALUES
    ('basic', 'month', 999, 'USD'),
    ('basic', 'year', 9990, 'USD'),
    ('pro', 'month', 1999, 'USD'),
    ('pro', 'year', 19990, 'USD')
ON CONFLICT (code, billing_interval) DO NOTHING;
