CREATE TABLE IF NOT EXISTS recommendation_exclusions (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  excluded BOOLEAN NOT NULL DEFAULT TRUE,
  reason TEXT NOT NULL CHECK (reason IN ('test_account', 'admin_decision')),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recommendation_exclusions_active_idx
  ON recommendation_exclusions(user_id) WHERE excluded;