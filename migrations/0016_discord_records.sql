-- Opt-in application outbox: no historical announcements or changes to rankings.
ALTER TABLE submissions ADD COLUMN announcement_verified INTEGER NOT NULL DEFAULT 0 CHECK (announcement_verified IN (0, 1));
ALTER TABLE submissions ADD COLUMN announcement_checked INTEGER NOT NULL DEFAULT 0 CHECK (announcement_checked IN (0, 1));
CREATE TABLE discord_record_events (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  submission_id TEXT NOT NULL UNIQUE REFERENCES submissions(id) ON DELETE CASCADE,
  source_env TEXT NOT NULL CHECK (source_env IN ('local', 'staging', 'production')),
  source_origin TEXT NOT NULL,
  game_id TEXT NOT NULL,
  difficulty_id TEXT NOT NULL,
  scoring_version INTEGER NOT NULL,
  new_score REAL NOT NULL,
  previous_score REAL NOT NULL,
  created_at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'sending', 'sent', 'failed', 'uncertain', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  claim_token TEXT,
  claim_expires_at INTEGER,
  message_id TEXT,
  delivered_at INTEGER,
  last_error TEXT,
  CHECK (new_score > previous_score AND previous_score >= 0)
);
CREATE INDEX discord_records_pending ON discord_record_events(state, next_attempt_at, created_at, id);
CREATE INDEX submissions_record_maximum ON submissions(game_id, difficulty_id, scoring_version, points DESC, player_id) WHERE review_status = 'accepted';
-- Serialize sends to this environment's webhook and preserve its rate-limit cooldown.
CREATE TABLE discord_record_delivery (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  claim_token TEXT,
  claim_expires_at INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0
);
INSERT INTO discord_record_delivery(id) VALUES (1);
