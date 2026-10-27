CREATE TABLE IF NOT EXISTS sessions (
 id text PRIMARY KEY, token_hash text UNIQUE NOT NULL, expires_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS matches (
 id text PRIMARY KEY, run_id text NOT NULL, created_at bigint NOT NULL, updated_at bigint NOT NULL,
 status text NOT NULL, rules_version text NOT NULL, config jsonb NOT NULL, seed bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS matches_cleanup_idx ON matches(updated_at);
CREATE TABLE IF NOT EXISTS seats (
 match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
 candidate_id text NOT NULL, session_id text NOT NULL,
 PRIMARY KEY(match_id,candidate_id), UNIQUE(match_id,session_id)
);
CREATE INDEX IF NOT EXISTS seats_session_idx ON seats(session_id);
CREATE TABLE IF NOT EXISTS match_events (
 match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
 sequence integer NOT NULL, apply_at integer NOT NULL, input jsonb NOT NULL,
 PRIMARY KEY(match_id,sequence)
);
CREATE TABLE IF NOT EXISTS match_results (
 match_id text PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE, views jsonb NOT NULL
);

ALTER TABLE matches ADD COLUMN IF NOT EXISTS elapsed_ticks integer NOT NULL DEFAULT 0;
