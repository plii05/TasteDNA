-- Empty rows retain the revision after erasure to reject stale clients.
CREATE TABLE studio_vaults (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    revision BIGINT NOT NULL CHECK (revision > 0),
    current_data TEXT CHECK (octet_length(current_data) <= 4194304),
    previous_data TEXT CHECK (octet_length(previous_data) <= 4194304),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (current_data IS NOT NULL OR previous_data IS NULL)
);
