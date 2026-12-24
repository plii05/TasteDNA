CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE users (
    id UUID PRIMARY KEY,
    username TEXT NOT NULL CHECK (username ~ '^[a-z0-9_]{3,32}$') UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE account_sessions (
    token_hash BYTEA PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX account_session_user_idx ON account_sessions(user_id);
CREATE INDEX account_session_expiry_idx ON account_sessions(expires_at);

-- Only short-lived counters are kept. No request bodies or remote addresses.
CREATE TABLE auth_limits (
    bucket TEXT PRIMARY KEY,
    hits INTEGER NOT NULL,
    resets_at TIMESTAMPTZ NOT NULL
);
