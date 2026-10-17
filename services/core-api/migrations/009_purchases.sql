-- Design purchases: a buyer paying credits to license/own a design.
CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  buyer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  design_id TEXT NOT NULL REFERENCES designs(id) ON DELETE CASCADE,
  credits_spent INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS purchases_buyer_idx ON purchases (buyer_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS purchases_unique ON purchases (buyer_id, design_id);
