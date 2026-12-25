-- Daily numeric counters only; no photos, prompt text, labels or profile vectors.
CREATE TABLE vision_usage (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    provider TEXT NOT NULL CHECK (provider IN ('openai', 'anthropic')),
    model TEXT NOT NULL,
    calls INTEGER NOT NULL DEFAULT 0 CHECK (calls >= 0),
    failed INTEGER NOT NULL DEFAULT 0 CHECK (failed >= 0 AND failed <= calls),
    cache_hits INTEGER NOT NULL DEFAULT 0 CHECK (cache_hits >= 0),
    input_tokens BIGINT NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
    output_tokens BIGINT NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
    estimated_usd NUMERIC(20,8) NOT NULL DEFAULT 0 CHECK (estimated_usd >= 0),
    unknown_cost_calls INTEGER NOT NULL DEFAULT 0 CHECK (unknown_cost_calls >= 0 AND unknown_cost_calls <= calls),
    PRIMARY KEY(user_id, day, provider, model)
);
CREATE INDEX vision_usage_day_idx ON vision_usage(day);
