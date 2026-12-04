CREATE TABLE IF NOT EXISTS governance_snapshots (
  id UUID PRIMARY KEY,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  revision BIGINT NOT NULL CHECK (revision > 0),
  snapshot JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS governance_snapshots_updated_at ON governance_snapshots(updated_at);
