PRAGMA foreign_keys = ON;
CREATE TABLE players (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  profile_suppressed INTEGER NOT NULL DEFAULT 0 CHECK (profile_suppressed IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  automatic_submission INTEGER NOT NULL DEFAULT 1 CHECK (automatic_submission IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE player_identities (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL,
  provider_subject TEXT NOT NULL,
  linked_at INTEGER NOT NULL,
  UNIQUE (provider_key, provider_subject),
  UNIQUE (player_id, provider_key)
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_active_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  authenticated_at INTEGER NOT NULL
);
CREATE INDEX sessions_player ON sessions(player_id);
CREATE TABLE oauth_transactions (
  state_hash TEXT PRIMARY KEY,
  browser_hash TEXT NOT NULL,
  provider_key TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('login', 'link', 'reauth')),
  player_id TEXT REFERENCES players(id) ON DELETE CASCADE,
  session_hash TEXT REFERENCES sessions(token_hash) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE run_tickets (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  game_id TEXT NOT NULL,
  difficulty_id TEXT NOT NULL,
  scoring_version INTEGER NOT NULL,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX tickets_player ON run_tickets(player_id);
CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL UNIQUE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  client_run_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  difficulty_id TEXT NOT NULL,
  scoring_version INTEGER NOT NULL,
  points REAL NOT NULL CHECK (points >= 0),
  accepted_at INTEGER NOT NULL,
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  payload_hash TEXT NOT NULL,
  impure INTEGER NOT NULL CHECK (impure IN (0, 1)),
  review_status TEXT NOT NULL CHECK (review_status IN ('accepted', 'pending-review', 'rejected', 'hidden')),
  moderation_flag TEXT CHECK (moderation_flag IS NULL OR moderation_flag = 'uncapped-150'),
  UNIQUE (player_id, client_run_id)
);
-- Tickets may expire/be cleaned up; immutable receipts and runs remain independent.
CREATE INDEX submissions_board ON submissions(game_id, difficulty_id, scoring_version, review_status, accepted_at, player_id);
CREATE INDEX submissions_player ON submissions(player_id);
CREATE TABLE moderator_grants (
  player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE
);
CREATE TABLE moderation_actions (
  id TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES players(id) ON DELETE SET NULL,
  target_player_id TEXT REFERENCES players(id) ON DELETE CASCADE,
  submission_id TEXT REFERENCES submissions(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE rate_counters (
  bucket_key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket_key, window_start)
);
CREATE TABLE deletion_receipts (
  player_id TEXT PRIMARY KEY,
  deleted_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
