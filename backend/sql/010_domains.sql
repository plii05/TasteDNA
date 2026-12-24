-- Keep image IDs and every reference from existing profiles intact.
ALTER TABLE images
    DROP CONSTRAINT images_category_check,
    ADD CONSTRAINT images_category_check CHECK (
        category IN ('photo', 'fashion', 'space', 'architecture', 'art', 'design', 'nature', 'life')
    ),
    ADD COLUMN title text,
    ADD COLUMN source text,
    ADD COLUMN license text;

-- An empty category list still means all domains for a test session.
ALTER TABLE test_sessions ADD CONSTRAINT test_sessions_cats_check CHECK (
    cardinality(cats) <= 8 AND
    cats <@ ARRAY['photo', 'fashion', 'space', 'architecture', 'art', 'design', 'nature', 'life']
);
ALTER TABLE profile_snapshots
    DROP CONSTRAINT profile_snapshots_cats_check,
    ADD CONSTRAINT profile_snapshots_cats_check CHECK (
        cardinality(cats) BETWEEN 1 AND 8 AND
        cats <@ ARRAY['photo', 'fashion', 'space', 'architecture', 'art', 'design', 'nature', 'life']
    );

-- Extend the category enum without relaxing the rest of the recipe contract.
ALTER TABLE collections
    DROP CONSTRAINT collections_recipe_check,
    ADD CONSTRAINT collections_recipe_check CHECK (
        recipe IS NULL OR (
            jsonb_typeof(recipe) = 'object'
            AND recipe ?& ARRAY['axes', 'cat', 'diversity', 'ids', 'pinned']
            AND recipe - ARRAY['axes', 'cat', 'diversity', 'ids', 'pinned'] = '{}'::jsonb
            AND recipe ->> 'cat' IS NOT NULL
            AND recipe ->> 'cat' IN ('', 'photo', 'fashion', 'space', 'architecture', 'art', 'design', 'nature', 'life')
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

CREATE OR REPLACE VIEW catalog_cards AS
SELECT i.id, i.category AS cat, i.source_url AS url, i.credit, i.license_url,
       i.width AS w, i.height AS h, f.palette, f.axes, i.catalog_order, i.browse_order,
       ARRAY(SELECT t.tag_id FROM image_tags t
             WHERE t.image_id = i.id ORDER BY t.position) AS tags,
       i.title, i.source, i.license
FROM images i JOIN image_features f ON f.image_id = i.id
WHERE i.active;
