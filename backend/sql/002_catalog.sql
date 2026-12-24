-- The same work can be referenced by many accounts. Keep source and terms with it.
CREATE TABLE images (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL CHECK (category IN ('photo','fashion','space','architecture')),
    source_url TEXT NOT NULL,
    credit TEXT NOT NULL,
    license_url TEXT NOT NULL,
    width INTEGER NOT NULL CHECK (width > 0),
    height INTEGER NOT NULL CHECK (height > 0),
    catalog_order INTEGER NOT NULL,
    browse_order INTEGER NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE image_features (
    image_id TEXT PRIMARY KEY REFERENCES images(id) ON DELETE CASCADE,
    palette TEXT[] NOT NULL CHECK (cardinality(palette) = 5),
    raw_pixel DOUBLE PRECISION[] NOT NULL CHECK (cardinality(raw_pixel) = 5),
    axes DOUBLE PRECISION[] NOT NULL CHECK (
        cardinality(axes) = 8 AND 0 <= ALL(axes) AND 1 >= ALL(axes)
    )
);

-- Keep model versions distinct. Exact cosine search is inexpensive for 144 images
-- and preserves stable, exhaustive pagination even with category filters.
CREATE TABLE image_embeddings (
    image_id TEXT NOT NULL REFERENCES images(id) ON DELETE CASCADE,
    model_version TEXT NOT NULL,
    embedding vector(512) NOT NULL,
    PRIMARY KEY (image_id, model_version)
);

CREATE TABLE tags (
    id TEXT PRIMARY KEY,
    model_version TEXT NOT NULL,
    embedding vector(512) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE image_tags (
    image_id TEXT NOT NULL REFERENCES images(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id),
    position SMALLINT NOT NULL CHECK (position >= 0),
    PRIMARY KEY (image_id, tag_id),
    UNIQUE (image_id, position)
);

-- Lightweight metadata only. No image bytes or CLIP vectors in API responses.
CREATE VIEW catalog_cards AS
SELECT i.id, i.category AS cat, i.source_url AS url, i.credit, i.license_url,
       i.width AS w, i.height AS h, f.palette, f.axes, i.catalog_order, i.browse_order,
       ARRAY(SELECT t.tag_id FROM image_tags t
             WHERE t.image_id = i.id ORDER BY t.position) AS tags
FROM images i JOIN image_features f ON f.image_id = i.id
WHERE i.active;
