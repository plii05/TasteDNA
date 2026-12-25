-- Public handles are independent of the account UUID and sign-in name.
CREATE TABLE community_people (
    uid UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    handle TEXT NOT NULL UNIQUE,
    alias TEXT NOT NULL, bio TEXT NOT NULL,
    visible BOOLEAN NOT NULL DEFAULT FALSE, traits TEXT,
    revision INTEGER NOT NULL DEFAULT 1,
    suspended BOOLEAN NOT NULL DEFAULT FALSE,
    changed BIGINT NOT NULL
);
CREATE TABLE community_rooms (
    id TEXT PRIMARY KEY,
    author TEXT NOT NULL REFERENCES community_people(handle) ON DELETE CASCADE,
    title TEXT NOT NULL, theme TEXT NOT NULL, picks TEXT NOT NULL,
    visible BOOLEAN NOT NULL DEFAULT FALSE, revision INTEGER NOT NULL DEFAULT 1,
    changed BIGINT NOT NULL
);
CREATE INDEX community_recent ON community_rooms(changed DESC);
CREATE INDEX community_mine ON community_rooms(author);
CREATE TABLE community_editors (
    room TEXT REFERENCES community_rooms(id) ON DELETE CASCADE,
    member TEXT REFERENCES community_people(handle) ON DELETE CASCADE,
    PRIMARY KEY(room,member)
);
CREATE TABLE community_notes (
    id TEXT PRIMARY KEY,
    room TEXT NOT NULL REFERENCES community_rooms(id) ON DELETE CASCADE,
    author TEXT NOT NULL REFERENCES community_people(handle) ON DELETE CASCADE,
    body TEXT NOT NULL, changed BIGINT NOT NULL
);
CREATE INDEX community_thread ON community_notes(room,changed);
CREATE TABLE community_blocks (
    actor TEXT REFERENCES community_people(handle) ON DELETE CASCADE,
    target TEXT REFERENCES community_people(handle) ON DELETE CASCADE,
    PRIMARY KEY(actor,target), CHECK(actor<>target)
);
CREATE TABLE community_flags (
    id TEXT PRIMARY KEY,
    actor TEXT NOT NULL REFERENCES community_people(handle) ON DELETE CASCADE,
    kind TEXT NOT NULL, target TEXT NOT NULL, reason TEXT NOT NULL,
    changed BIGINT NOT NULL, decision TEXT,
    UNIQUE(actor,kind,target)
);
CREATE TABLE community_limits (
    uid UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    resets BIGINT NOT NULL, hits INTEGER NOT NULL
);
