-- A user's first successful upload creates revision 1. Each successful update
-- replaces that user's ordered children inside the same transaction.
CREATE TABLE user_profiles (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    revision bigint NOT NULL CHECK (revision > 0),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    hidden text[] NOT NULL,
    target double precision[] NOT NULL CHECK (cardinality(target) = 8),
    positive text[] NOT NULL
);

CREATE TABLE test_sessions (
    user_id uuid NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('draft', 'done')),
    seed bigint NOT NULL CHECK (seed BETWEEN 0 AND 4294967295),
    cats text[] NOT NULL,
    PRIMARY KEY (user_id, kind)
);

CREATE TABLE preferences (
    user_id uuid NOT NULL,
    kind text NOT NULL,
    position smallint NOT NULL CHECK (position BETWEEN 1 AND 20),
    image_a text NOT NULL REFERENCES images(id),
    image_b text NOT NULL REFERENCES images(id),
    choice text NOT NULL CHECK (choice IN ('a', 'b', 'both', 'none', 'skip')),
    CHECK (image_a <> image_b),
    PRIMARY KEY (user_id, kind, position),
    FOREIGN KEY (user_id, kind) REFERENCES test_sessions(user_id, kind) ON DELETE CASCADE
);

CREATE TABLE collections (
    user_id uuid NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
    id varchar(80) NOT NULL,
    name varchar(64) NOT NULL,
    position smallint NOT NULL CHECK (position BETWEEN 1 AND 4096),
    CHECK ((id = 'main') = (name = '')),
    PRIMARY KEY (user_id, id),
    UNIQUE (user_id, position)
);

CREATE TABLE collection_items (
    user_id uuid NOT NULL,
    collection_id varchar(80) NOT NULL,
    image_id text NOT NULL REFERENCES images(id),
    position integer NOT NULL CHECK (position > 0),
    PRIMARY KEY (user_id, collection_id, position),
    UNIQUE (user_id, collection_id, image_id),
    FOREIGN KEY (user_id, collection_id) REFERENCES collections(user_id, id) ON DELETE CASCADE
);

CREATE TABLE profile_snapshots (
    user_id uuid NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
    position smallint NOT NULL CHECK (position BETWEEN 1 AND 30),
    -- Preserve the browser's original time in milliseconds, including unknown dates.
    at_ms bigint CHECK (at_ms BETWEEN 0 AND 8640000000000000),
    kind text NOT NULL CHECK (kind IN ('test', 'manual', 'previous')),
    target double precision[] NOT NULL CHECK (cardinality(target) = 8),
    ids text[] NOT NULL CHECK (cardinality(ids) > 0),
    cats text[] NOT NULL CHECK (cardinality(cats) BETWEEN 1 AND 4),
    effective smallint NOT NULL CHECK (effective BETWEEN 1 AND 20),
    CHECK ((kind = 'previous') = (at_ms IS NULL)),
    PRIMARY KEY (user_id, position)
);

-- A single SELECT observes one consistent revision even under READ COMMITTED.
-- Reconstruct the existing browser backup format without a second JSON copy.
CREATE VIEW profile_payloads AS
SELECT p.user_id, p.revision, p.updated_at, p.target, p.positive,
    jsonb_build_object(
        'hidden', p.hidden,
        'draft', sessions.items -> 'draft',
        'done', sessions.items -> 'done',
        'boards', (
            SELECT jsonb_agg(jsonb_build_object(
                'id', c.id, 'name', c.name,
                'ids', ARRAY(
                    SELECT ci.image_id FROM collection_items ci
                    WHERE ci.user_id = c.user_id AND ci.collection_id = c.id
                    ORDER BY ci.position
                )
            ) ORDER BY c.position)
            FROM collections c WHERE c.user_id = p.user_id
        ),
        'history', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'at', h.at_ms, 'kind', h.kind, 'target', h.target,
                'ids', h.ids, 'cats', h.cats, 'effective', h.effective
            ) ORDER BY h.position)
            FROM profile_snapshots h WHERE h.user_id = p.user_id
        ), '[]'::jsonb)
    ) AS data
FROM user_profiles p
CROSS JOIN LATERAL (
    SELECT jsonb_object_agg(s.kind, jsonb_build_object(
        'seed', s.seed, 'cats', s.cats,
        'votes', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'a', v.image_a, 'b', v.image_b, 'choice', v.choice
            ) ORDER BY v.position)
            FROM preferences v WHERE v.user_id = s.user_id AND v.kind = s.kind
        ), '[]'::jsonb)
    )) AS items
    FROM test_sessions s WHERE s.user_id = p.user_id
) sessions;
