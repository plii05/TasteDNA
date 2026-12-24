-- Journal entries are private profile data. They never alter taste weighting.
ALTER TABLE user_profiles ADD COLUMN calendar jsonb
    CHECK (jsonb_typeof(calendar) = 'array' AND jsonb_array_length(calendar) <= 3660);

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
                'recipe', c.recipe, 'book', c.book,
                'projectOnly', NULLIF(c.project_only, false)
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
    ) || CASE WHEN cardinality(p.shortlist) > 0
         THEN jsonb_build_object('shortlist', p.shortlist)
         ELSE '{}'::jsonb END || CASE WHEN p.showcase IS NOT NULL
         THEN jsonb_build_object('showcase', p.showcase)
         ELSE '{}'::jsonb END || CASE WHEN p.calendar IS NOT NULL
         THEN jsonb_build_object('calendar', p.calendar)
         ELSE '{}'::jsonb END AS data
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
