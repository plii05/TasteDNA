-- Studio settings are one optional snapshot per collection. The application
-- validates integer percentages, uniqueness and IDs against the active gallery.
-- Editing the collection items must not rewrite this snapshot or derive likes.
ALTER TABLE collections ADD COLUMN recipe jsonb CHECK (
    recipe IS NULL OR (
        jsonb_typeof(recipe) = 'object'
        AND recipe ?& ARRAY['axes', 'cat', 'diversity', 'ids', 'pinned']
        AND recipe - ARRAY['axes', 'cat', 'diversity', 'ids', 'pinned'] = '{}'::jsonb
        AND recipe ->> 'cat' IS NOT NULL
        AND recipe ->> 'cat' IN ('', 'photo', 'space', 'fashion', 'architecture')
        AND jsonb_typeof(recipe -> 'diversity') = 'number'
        AND (recipe ->> 'diversity')::numeric BETWEEN 0 AND 100
        AND jsonb_typeof(recipe -> 'axes') = 'array'
        AND jsonb_array_length(recipe -> 'axes') = 8
        AND jsonb_typeof(recipe -> 'ids') = 'array'
        AND jsonb_array_length(recipe -> 'ids') BETWEEN 1 AND 6
        AND jsonb_typeof(recipe -> 'pinned') = 'array'
        AND jsonb_array_length(recipe -> 'pinned') <= 6
        AND (recipe -> 'ids') @> (recipe -> 'pinned')
    )
);

-- Keep the old wire format unchanged for boards without a recipe.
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
                'note', c.note, 'tags', c.tags, 'template', c.template, 'layout', c.layout,
                'recipe', c.recipe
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
