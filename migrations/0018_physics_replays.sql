-- Bounded Rapier replay storage, separate from the historical submission ledger.
CREATE TABLE physics_replays (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL,
  difficulty_id TEXT NOT NULL,
  version_key TEXT NOT NULL,
  client_run_id TEXT NOT NULL,
  points INTEGER NOT NULL CHECK(points >= 0),
  cost INTEGER NOT NULL CHECK(cost >= 0),
  completed_at TEXT NOT NULL,
  accepted_at INTEGER NOT NULL,
  record_json TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  validation TEXT NOT NULL DEFAULT 'unverified' CHECK(validation IN ('unverified', 'validated', 'invalidated')),
  validated_by TEXT REFERENCES players(id) ON DELETE SET NULL,
  validated_at INTEGER,
  old_since INTEGER,
  UNIQUE(player_id, game_id, difficulty_id, version_key)
);
CREATE INDEX physics_replay_board ON physics_replays(game_id, difficulty_id, version_key, points DESC, cost, completed_at, client_run_id);
CREATE INDEX physics_replay_expiry ON physics_replays(old_since) WHERE old_since IS NOT NULL;
