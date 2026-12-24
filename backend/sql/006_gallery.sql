-- The validator enforces distinct slot indexes against the active manifest.
-- A board can keep positions for slots that temporarily have no photo.
ALTER TABLE collections DROP CONSTRAINT collections_layout_check;
ALTER TABLE collections ADD CONSTRAINT collections_layout_check
    CHECK (jsonb_typeof(layout) = 'array' AND jsonb_array_length(layout) > 0);

-- Gallery-wide percentile calibration can change for existing works. Null marks
-- a cached portrait created before this migration. Snapshots remain immutable.
ALTER TABLE user_profiles ADD COLUMN axes_digest bytea
    CHECK (octet_length(axes_digest) = 32);
