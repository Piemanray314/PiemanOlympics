-- Additive profile/aggregation schema. 0001 stays immutable.
-- AUTOINCREMENT's sqlite_sequence high-water mark survives account deletion.
-- Preserve that high-water mark separately BEFORE any database recovery.
ALTER TABLE players ADD COLUMN discord_username TEXT;
CREATE TABLE player_profiles (
  account_number INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL UNIQUE REFERENCES players(id) ON DELETE CASCADE,
  username TEXT COLLATE NOCASE UNIQUE,
  username_changed_at INTEGER
);
INSERT INTO player_profiles(player_id) SELECT id FROM players ORDER BY created_at ASC, id ASC;
UPDATE player_profiles SET username = 'Player' || account_number;
CREATE TABLE profile_scoring(game_id TEXT PRIMARY KEY, scoring_version INTEGER NOT NULL);
INSERT INTO profile_scoring(game_id, scoring_version) VALUES ('reaction-simple', 4), ('reaction-grid', 3), ('reaction-circles', 2), ('reaction-sound', 1), ('speed-unity', 2), ('speed-unique', 2), ('speed-match-pairs', 2), ('speed-match-remove', 1), ('speed-spam', 2), ('speed-rotation', 2), ('speed-alternate', 1), ('speed-compare', 2), ('aim-speed-aim', 1), ('aim-tracking', 1), ('aim-precision', 2), ('aim-range', 2), ('timing-basic', 2), ('timing-stopwatch', 1), ('timing-metronome', 2);
ALTER TABLE submissions ADD COLUMN points_units INTEGER NOT NULL DEFAULT 0;
ALTER TABLE submissions ADD COLUMN completed_at TEXT;
ALTER TABLE submissions ADD COLUMN details_pruned_at INTEGER;
ALTER TABLE submissions ADD COLUMN investigation_hold INTEGER NOT NULL DEFAULT 0 CHECK(investigation_hold IN (0,1));
UPDATE submissions SET points_units = CAST(points AS INTEGER) * 10 + CAST(round((points - CAST(points AS INTEGER)) * 10) AS INTEGER), completed_at = json_extract(record_json, '$.completedAt');
CREATE INDEX submissions_best_candidate ON submissions(player_id, game_id, difficulty_id, scoring_version, review_status, points_units DESC, accepted_at ASC, id ASC);
CREATE INDEX submissions_first_eligible ON submissions(player_id, review_status, accepted_at);
CREATE INDEX submissions_prunable ON submissions(accepted_at, id) WHERE review_status = 'accepted' AND moderation_flag IS NULL AND investigation_hold = 0 AND details_pruned_at IS NULL;
CREATE TABLE player_statistics (
  player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  lifetime_games INTEGER NOT NULL DEFAULT 0 CHECK(typeof(lifetime_games) = 'integer' AND lifetime_games >= 0),
  -- Exact base-1e9 integer parts: no floating point sum or JS integer truncation.
  lifetime_high INTEGER NOT NULL DEFAULT 0 CHECK(typeof(lifetime_high) = 'integer' AND lifetime_high >= 0),
  lifetime_low INTEGER NOT NULL DEFAULT 0 CHECK(typeof(lifetime_low) = 'integer' AND lifetime_low BETWEEN 0 AND 999999999),
  skill_units INTEGER NOT NULL DEFAULT 0 CHECK(typeof(skill_units) = 'integer' AND skill_units >= 0),
  extended_units INTEGER NOT NULL DEFAULT 0 CHECK(typeof(extended_units) = 'integer' AND extended_units >= 0),
  first_eligible_at INTEGER,
  public_ranked INTEGER NOT NULL DEFAULT 0 CHECK(public_ranked IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX statistics_skill ON player_statistics(skill_units DESC, first_eligible_at ASC, player_id ASC) WHERE public_ranked = 1;
CREATE INDEX statistics_extended ON player_statistics(extended_units DESC, first_eligible_at ASC, player_id ASC) WHERE public_ranked = 1;
CREATE INDEX statistics_games ON player_statistics(lifetime_games DESC, first_eligible_at ASC, player_id ASC) WHERE public_ranked = 1;
CREATE TABLE player_bests (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL,
  difficulty_id TEXT NOT NULL,
  scoring_version INTEGER NOT NULL,
  period TEXT NOT NULL,
  period_start INTEGER NOT NULL,
  period_end INTEGER NOT NULL,
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  points_units INTEGER NOT NULL,
  accepted_at INTEGER NOT NULL,
  PRIMARY KEY(player_id, game_id, difficulty_id, scoring_version, period, period_start)
);
CREATE INDEX bests_board ON player_bests(game_id, difficulty_id, scoring_version, period, period_start, points_units DESC, accepted_at ASC, submission_id ASC);
CREATE INDEX bests_submission ON player_bests(submission_id);
CREATE INDEX bests_all_time ON player_bests(player_id, game_id, scoring_version, difficulty_id, points_units) WHERE period = 'all-time';
CREATE VIEW submission_period_keys AS
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'all-time' AS period, 0 AS period_start, 8640000000000000 AS period_end FROM submissions
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'daily' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 + 86400000 AS period_end FROM submissions
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'weekly' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 - ((CAST(strftime('%w', accepted_at / 1000, 'unixepoch') AS INTEGER) + 6) % 7) * 86400000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 - ((CAST(strftime('%w', accepted_at / 1000, 'unixepoch') AS INTEGER) + 6) % 7) * 86400000 + 604800000 AS period_end FROM submissions
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'monthly' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of month') AS INTEGER) * 1000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of month', '+1 month') AS INTEGER) * 1000 AS period_end FROM submissions
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'yearly' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of year') AS INTEGER) * 1000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of year', '+1 year') AS INTEGER) * 1000 AS period_end FROM submissions;
-- One-time backfill uses only accepted compact scores; no local-record imports.
INSERT INTO player_bests SELECT player_id, game_id, difficulty_id, scoring_version, period, period_start, period_end, id, points_units, accepted_at FROM (
  SELECT k.*, ROW_NUMBER() OVER(PARTITION BY player_id, game_id, difficulty_id, scoring_version, period, period_start ORDER BY points_units DESC, accepted_at ASC, id ASC) AS position FROM submission_period_keys k WHERE review_status = 'accepted') WHERE position = 1;
INSERT INTO player_statistics(player_id) SELECT id FROM players;
-- SUM each low/high part separately keeps backfill exact and within D1's integer range.
UPDATE player_statistics SET
  lifetime_games = (SELECT COUNT(*) FROM submissions WHERE player_id = player_statistics.player_id AND review_status = 'accepted'),
  lifetime_high = COALESCE((SELECT SUM(points_units / 1000000000) + SUM(points_units % 1000000000) / 1000000000 FROM submissions WHERE player_id = player_statistics.player_id AND review_status = 'accepted'),0),
  lifetime_low = COALESCE((SELECT SUM(points_units % 1000000000) % 1000000000 FROM submissions WHERE player_id = player_statistics.player_id AND review_status = 'accepted'),0);
UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) AS best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time'), 0),
  first_eligible_at = (SELECT MIN(accepted_at) FROM submissions WHERE player_id = player_statistics.player_id AND review_status = 'accepted'),
  public_ranked = CASE WHEN lifetime_games > 0 AND EXISTS(SELECT 1 FROM players WHERE id = player_statistics.player_id AND status = 'active') THEN 1 ELSE 0 END,
  revision = revision + 1 WHERE player_id = player_statistics.player_id;
CREATE TRIGGER players_profile_insert AFTER INSERT ON players BEGIN
  INSERT INTO player_profiles(player_id) VALUES(NEW.id);
  UPDATE player_profiles SET username = 'Player' || account_number WHERE player_id = NEW.id;
  INSERT INTO player_statistics(player_id) VALUES(NEW.id);
END;
CREATE TRIGGER players_rank_status AFTER UPDATE OF status ON players BEGIN
  UPDATE player_statistics SET public_ranked = CASE WHEN NEW.status = 'active' AND lifetime_games > 0 THEN 1 ELSE 0 END, revision = revision + 1 WHERE player_id = NEW.id;
END;
CREATE TRIGGER submissions_stats_insert AFTER INSERT ON submissions BEGIN
  UPDATE submissions SET points_units = CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER), completed_at = json_extract(NEW.record_json, '$.completedAt') WHERE id = NEW.id;
  UPDATE player_statistics SET
  lifetime_games = lifetime_games + 1,
  lifetime_high = lifetime_high + (SELECT points_units / 1000000000 FROM submissions WHERE id = NEW.id) + (lifetime_low + (SELECT points_units % 1000000000 FROM submissions WHERE id = NEW.id)) / 1000000000,
  lifetime_low = (lifetime_low + (SELECT points_units % 1000000000 FROM submissions WHERE id = NEW.id)) % 1000000000
  WHERE player_id = NEW.player_id AND NEW.review_status = 'accepted';
  INSERT INTO player_bests(player_id, game_id, difficulty_id, scoring_version, period, period_start, period_end, submission_id, points_units, accepted_at)
  SELECT player_id, game_id, difficulty_id, scoring_version, period, period_start, period_end, id, points_units, accepted_at FROM submission_period_keys WHERE id = NEW.id AND review_status = 'accepted'
  ON CONFLICT(player_id, game_id, difficulty_id, scoring_version, period, period_start) DO UPDATE SET
    submission_id = excluded.submission_id, points_units = excluded.points_units, accepted_at = excluded.accepted_at
  WHERE excluded.points_units > player_bests.points_units OR (excluded.points_units = player_bests.points_units AND (excluded.accepted_at < player_bests.accepted_at OR (excluded.accepted_at = player_bests.accepted_at AND excluded.submission_id < player_bests.submission_id)));
  UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) AS best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time'), 0),
  first_eligible_at = (SELECT MIN(accepted_at) FROM submissions WHERE player_id = NEW.player_id AND review_status = 'accepted'),
  public_ranked = CASE WHEN lifetime_games > 0 AND EXISTS(SELECT 1 FROM players WHERE id = NEW.player_id AND status = 'active') THEN 1 ELSE 0 END,
  revision = revision + 1 WHERE player_id = NEW.player_id;
END;
CREATE TRIGGER submissions_stats_accept AFTER UPDATE OF review_status ON submissions WHEN OLD.review_status != 'accepted' AND NEW.review_status = 'accepted' BEGIN
  UPDATE player_statistics SET
  lifetime_games = lifetime_games + 1,
  lifetime_high = lifetime_high + (SELECT points_units / 1000000000 FROM submissions WHERE id = NEW.id) + (lifetime_low + (SELECT points_units % 1000000000 FROM submissions WHERE id = NEW.id)) / 1000000000,
  lifetime_low = (lifetime_low + (SELECT points_units % 1000000000 FROM submissions WHERE id = NEW.id)) % 1000000000
  WHERE player_id = NEW.player_id;
  INSERT INTO player_bests(player_id, game_id, difficulty_id, scoring_version, period, period_start, period_end, submission_id, points_units, accepted_at)
  SELECT player_id, game_id, difficulty_id, scoring_version, period, period_start, period_end, id, points_units, accepted_at FROM submission_period_keys WHERE id = NEW.id AND review_status = 'accepted'
  ON CONFLICT(player_id, game_id, difficulty_id, scoring_version, period, period_start) DO UPDATE SET
    submission_id = excluded.submission_id, points_units = excluded.points_units, accepted_at = excluded.accepted_at
  WHERE excluded.points_units > player_bests.points_units OR (excluded.points_units = player_bests.points_units AND (excluded.accepted_at < player_bests.accepted_at OR (excluded.accepted_at = player_bests.accepted_at AND excluded.submission_id < player_bests.submission_id)));
  UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) AS best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time'), 0),
  first_eligible_at = (SELECT MIN(accepted_at) FROM submissions WHERE player_id = NEW.player_id AND review_status = 'accepted'),
  public_ranked = CASE WHEN lifetime_games > 0 AND EXISTS(SELECT 1 FROM players WHERE id = NEW.player_id AND status = 'active') THEN 1 ELSE 0 END,
  revision = revision + 1 WHERE player_id = NEW.player_id;
END;
CREATE TRIGGER submissions_stats_exclude AFTER UPDATE OF review_status ON submissions WHEN OLD.review_status = 'accepted' AND NEW.review_status != 'accepted' BEGIN
  UPDATE player_statistics SET
  lifetime_games = lifetime_games - 1,
  lifetime_high = lifetime_high - OLD.points_units / 1000000000 - CASE WHEN lifetime_low < OLD.points_units % 1000000000 THEN 1 ELSE 0 END,
  lifetime_low = (lifetime_low + 1000000000 - OLD.points_units % 1000000000) % 1000000000 WHERE player_id = NEW.player_id;
  DELETE FROM player_bests WHERE submission_id = NEW.id;
  INSERT OR IGNORE INTO player_bests(player_id, game_id, difficulty_id, scoring_version, period, period_start, period_end, submission_id, points_units, accepted_at)
  SELECT k.player_id, k.game_id, k.difficulty_id, k.scoring_version, k.period, k.period_start, k.period_end, winner.id, winner.points_units, winner.accepted_at
  FROM submission_period_keys k JOIN submissions winner ON winner.id = (
    SELECT s.id FROM submissions s WHERE s.player_id = k.player_id AND s.game_id = k.game_id AND s.difficulty_id = k.difficulty_id AND s.scoring_version = k.scoring_version
    AND s.review_status = 'accepted' AND s.accepted_at >= k.period_start AND s.accepted_at < k.period_end
    ORDER BY s.points_units DESC, s.accepted_at ASC, s.id ASC LIMIT 1)
  WHERE k.id = NEW.id AND NOT EXISTS(SELECT 1 FROM player_bests b WHERE b.player_id = k.player_id AND b.game_id = k.game_id AND b.difficulty_id = k.difficulty_id AND b.scoring_version = k.scoring_version AND b.period = k.period AND b.period_start = k.period_start);
  UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) AS best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time'), 0),
  first_eligible_at = (SELECT MIN(accepted_at) FROM submissions WHERE player_id = NEW.player_id AND review_status = 'accepted'),
  public_ranked = CASE WHEN lifetime_games > 0 AND EXISTS(SELECT 1 FROM players WHERE id = NEW.player_id AND status = 'active') THEN 1 ELSE 0 END,
  revision = revision + 1 WHERE player_id = NEW.player_id;
END;
-- Defensive compatibility for operator repairs and controlled timestamp fixtures.
CREATE TRIGGER submissions_timestamp_repair AFTER UPDATE OF accepted_at ON submissions WHEN OLD.accepted_at != NEW.accepted_at BEGIN
  DELETE FROM player_bests WHERE player_id = NEW.player_id AND game_id = NEW.game_id AND difficulty_id = NEW.difficulty_id AND scoring_version = NEW.scoring_version;
  INSERT INTO player_bests SELECT player_id, game_id, difficulty_id, scoring_version, period, period_start, period_end, id, points_units, accepted_at FROM (
    SELECT k.*, ROW_NUMBER() OVER(PARTITION BY period, period_start ORDER BY points_units DESC, accepted_at ASC, id ASC) AS position FROM submission_period_keys k WHERE player_id = NEW.player_id AND game_id = NEW.game_id AND difficulty_id = NEW.difficulty_id AND scoring_version = NEW.scoring_version AND review_status = 'accepted') WHERE position = 1;
  UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) AS best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time'), 0),
  first_eligible_at = (SELECT MIN(accepted_at) FROM submissions WHERE player_id = NEW.player_id AND review_status = 'accepted'),
  public_ranked = CASE WHEN lifetime_games > 0 AND EXISTS(SELECT 1 FROM players WHERE id = NEW.player_id AND status = 'active') THEN 1 ELSE 0 END,
  revision = revision + 1 WHERE player_id = NEW.player_id;
END;
CREATE TRIGGER profiles_number_immutable BEFORE UPDATE OF account_number, player_id ON player_profiles
  WHEN OLD.account_number != NEW.account_number OR OLD.player_id != NEW.player_id BEGIN
  SELECT RAISE(ABORT, 'Permanent account identity cannot change');
END;
CREATE TRIGGER submissions_envelope_immutable BEFORE UPDATE OF points, game_id, difficulty_id, scoring_version, client_run_id, ticket_id, payload_hash ON submissions
  WHEN OLD.points != NEW.points OR OLD.game_id != NEW.game_id OR OLD.difficulty_id != NEW.difficulty_id OR OLD.scoring_version != NEW.scoring_version OR OLD.client_run_id != NEW.client_run_id OR OLD.ticket_id != NEW.ticket_id OR OLD.payload_hash != NEW.payload_hash BEGIN
  SELECT RAISE(ABORT, 'Accepted run identity and values cannot change');
END;
