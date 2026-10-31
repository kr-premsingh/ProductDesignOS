CREATE TABLE IF NOT EXISTS design_moderation (
  design_id TEXT PRIMARY KEY REFERENCES designs(id) ON DELETE CASCADE,
  requested_visibility TEXT NOT NULL CHECK (requested_visibility IN ('public','followers')),
  status TEXT NOT NULL CHECK (status IN ('approved','pending','rejected','cancelled')),
  asset_sha256 TEXT NOT NULL,
  nsfw_score DOUBLE PRECISION,
  reason TEXT NOT NULL,
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS design_moderation_pending_idx ON design_moderation(created_at) WHERE status='pending';