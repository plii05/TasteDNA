-- A shortlist is an ordered work in progress, independent of positive feedback.
-- Existing users have no pending picks and their payloads omit the empty array.
ALTER TABLE user_profiles ADD COLUMN shortlist text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(shortlist) <= 6 AND array_position(shortlist, NULL) IS NULL);

-- One optional design per collection. The API checks UTF-16 lengths, gallery
-- IDs, uniqueness and membership in this board before the atomic replacement.
ALTER TABLE collections ADD COLUMN book jsonb CHECK (
    book IS NULL OR (
        jsonb_typeof(book) = 'object'
        AND book ?& ARRAY['cover', 'order', 'captions', 'intro', 'theme']
        AND book - ARRAY['cover', 'order', 'captions', 'intro', 'theme'] = '{}'::jsonb
        AND book ->> 'theme' IN ('paper', 'night', 'linen')
        AND jsonb_typeof(book -> 'intro') = 'string'
        AND char_length(book ->> 'intro') <= 240
        AND jsonb_typeof(book -> 'order') = 'array'
        AND jsonb_array_length(book -> 'order') BETWEEN 1 AND 24
        AND jsonb_typeof(book -> 'captions') = 'object'
        AND jsonb_typeof(book -> 'cover') = 'object'
        AND (book -> 'cover') ?& ARRAY[
            'ids', 'format', 'layout', 'position', 'align', 'focus', 'paper', 'title', 'subtitle', 'brand'
        ]
        AND (book -> 'cover') - ARRAY[
            'ids', 'format', 'layout', 'position', 'align', 'focus', 'paper', 'title', 'subtitle', 'brand'
        ] = '{}'::jsonb
        AND jsonb_typeof(book #> '{cover,ids}') = 'array'
        AND jsonb_array_length(book #> '{cover,ids}') BETWEEN 1 AND 3
        AND book #>> '{cover,format}' IN ('portrait', 'square', 'landscape')
        AND book #>> '{cover,layout}' IN ('album', 'poster', 'spread')
        AND book #>> '{cover,position}' IN ('top', 'bottom')
        AND book #>> '{cover,align}' IN ('left', 'center', 'right')
        AND book #>> '{cover,paper}' ~ '^#[0-9a-fA-F]{6}$'
        AND jsonb_typeof(book #> '{cover,title}') = 'string'
        AND char_length(book #>> '{cover,title}') <= 64
        AND jsonb_typeof(book #> '{cover,subtitle}') = 'string'
        AND char_length(book #>> '{cover,subtitle}') <= 64
        AND jsonb_typeof(book #> '{cover,brand}') = 'boolean'
        AND jsonb_typeof(book #> '{cover,focus}') = 'object'
        AND (book #> '{cover,focus}') - ARRAY['x', 'y', 'zoom'] = '{}'::jsonb
        AND jsonb_typeof(book #> '{cover,focus,x}') = 'number'
        AND jsonb_typeof(book #> '{cover,focus,y}') = 'number'
        AND jsonb_typeof(book #> '{cover,focus,zoom}') = 'number'
        AND (book #>> '{cover,focus,x}')::numeric BETWEEN 0 AND 1
        AND (book #>> '{cover,focus,y}')::numeric BETWEEN 0 AND 1
        AND (book #>> '{cover,focus,zoom}')::numeric BETWEEN 1 AND 3
    ) IS TRUE
);

-- Preserve the old payload shape when both optional features are unused.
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
                'recipe', c.recipe, 'book', c.book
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
