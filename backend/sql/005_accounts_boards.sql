-- Keep one counter even when the profile itself is erased. A client holding an
-- old version must never be able to update a later profile with the same version.
ALTER TABLE users ADD COLUMN profile_revision bigint NOT NULL DEFAULT 0
    CHECK (profile_revision >= 0);
UPDATE users u SET profile_revision = p.revision
    FROM user_profiles p WHERE u.id = p.user_id;

-- Preserve the exact legacy JSON shape for boards without annotations.
ALTER TABLE collections
    ADD COLUMN note varchar(280),
    ADD COLUMN tags varchar(16)[] CHECK (cardinality(tags) BETWEEN 1 AND 8),
    ADD COLUMN template text CHECK (template IN ('editorial','grid','film','waterfall','story','free')),
    ADD COLUMN layout jsonb CHECK (jsonb_typeof(layout) = 'array' AND jsonb_array_length(layout) BETWEEN 1 AND 144);

CREATE OR REPLACE VIEW profile_payloads AS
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
            ) || jsonb_strip_nulls(jsonb_build_object(
                'note', c.note, 'tags', c.tags, 'template', c.template, 'layout', c.layout
            )) ORDER BY c.position)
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
