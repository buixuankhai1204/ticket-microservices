CREATE TABLE IF NOT EXISTS login_attempts (
    email             TEXT        PRIMARY KEY,
    attempts          INTEGER     NOT NULL,
    window_started_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS login_attempts_window_started_at_idx
    ON login_attempts (window_started_at);

CREATE INDEX IF NOT EXISTS users_email_normalized_idx
    ON users (lower(btrim(email)));
