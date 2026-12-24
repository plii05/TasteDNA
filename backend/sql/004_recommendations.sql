-- Opt-in service analytics. The app never logs original queries, reference photos or friend codes.
CREATE TABLE recommendation_logs (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision BIGINT NOT NULL CHECK (revision > 0),
  image_ids TEXT[] NOT NULL,
  diversity REAL NOT NULL CHECK (diversity BETWEEN 0 AND 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, id)
);
CREATE INDEX recommendation_logs_recent ON recommendation_logs (user_id, created_at DESC);
CREATE TABLE interactions (
  user_id UUID NOT NULL,
  recommendation_id UUID NOT NULL,
  image_id TEXT NOT NULL REFERENCES images(id),
  action TEXT NOT NULL CHECK (action IN ('open','save')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, recommendation_id, image_id, action),
  FOREIGN KEY (user_id, recommendation_id) REFERENCES recommendation_logs(user_id,id) ON DELETE CASCADE
);
