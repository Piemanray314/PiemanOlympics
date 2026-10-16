-- Compact score receipts are independent of bounded full replay storage.
-- Unverified completed clears count; invalidated/hidden runs do not.
ALTER TABLE submissions ADD COLUMN physics_version TEXT;
ALTER TABLE profile_scoring ADD COLUMN physics_version TEXT;
CREATE INDEX submissions_physics_version ON submissions(game_id, physics_version);
CREATE TRIGGER physics_receipt_version_immutable BEFORE UPDATE OF physics_version ON submissions
WHEN OLD.physics_version IS NOT NEW.physics_version BEGIN
  SELECT RAISE(ABORT, 'Accepted physics configuration cannot change');
END;
INSERT INTO profile_scoring(game_id, scoring_version, physics_version) VALUES
  ('physics-eliminate-basic', 6, '8e344a226d34cb47c178c51c18ef6c2dbe0026c5b748cf4bbeac55bce3ea1282'),
  ('physics-eliminate-tower', 1, '84e33469ab59e61253866e8dbed8e7244e187217eb0b1fc39a5e1ab748cb9f4a'),
  ('physics-eliminate-stars', 1, '174fd58a017c8a11a16602a8adde3b4aab945f91adb2693807e54780503212e6'),
  ('physics-eliminate-arch', 1, '82aba2bfc86a2476e9a40b1dae78e41bfb1f6e300add86d522d6924da6fd60b1'),
  ('physics-eliminate-pillars', 1, 'b33957c19a554eee74e49989f5480bed06498ac6d5f1914ea09a846099276e05'),
  ('physics-eliminate-chungus', 1, '6559bce3bad201eb145ee6e585426365e26ac50086f31707211e26c9cd025b50'),
  ('physics-eliminate-control', 1, '4aa7d77e341a510e76ee9c2677fd68ff503df926462ec679321f0ead2a10841b'),
  ('physics-eliminate-office-building', 1, '8c77e0a8177f3f41bbb0dfc5fea9cbfe58b8cae0a6f5bbe3626ae2fa70b7e3cf');

-- Current bests follow the level/engine fingerprint; lifetime history remains intact.
DROP VIEW submission_period_keys;
CREATE VIEW submission_period_keys AS
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'all-time' AS period, 0 AS period_start, 8640000000000000 AS period_end FROM submissions WHERE (physics_version IS NULL OR physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = submissions.game_id))
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'daily' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 + 86400000 AS period_end FROM submissions WHERE (physics_version IS NULL OR physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = submissions.game_id))
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'weekly' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 - ((CAST(strftime('%w', accepted_at / 1000, 'unixepoch') AS INTEGER) + 6) % 7) * 86400000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 - ((CAST(strftime('%w', accepted_at / 1000, 'unixepoch') AS INTEGER) + 6) % 7) * 86400000 + 604800000 AS period_end FROM submissions WHERE (physics_version IS NULL OR physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = submissions.game_id))
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'monthly' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of month') AS INTEGER) * 1000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of month', '+1 month') AS INTEGER) * 1000 AS period_end FROM submissions WHERE (physics_version IS NULL OR physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = submissions.game_id))
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'yearly' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of year') AS INTEGER) * 1000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of year', '+1 year') AS INTEGER) * 1000 AS period_end FROM submissions WHERE (physics_version IS NULL OR physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = submissions.game_id));
DROP TRIGGER submissions_stats_exclude;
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
    AND s.review_status = 'accepted' AND (s.physics_version IS NULL OR s.physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = s.game_id)) AND s.accepted_at >= k.period_start AND s.accepted_at < k.period_end
    ORDER BY s.points_units DESC, s.accepted_at ASC, s.id ASC LIMIT 1)
  WHERE k.id = NEW.id AND NOT EXISTS(SELECT 1 FROM player_bests b WHERE b.player_id = k.player_id AND b.game_id = k.game_id AND b.difficulty_id = k.difficulty_id AND b.scoring_version = k.scoring_version AND b.period = k.period AND b.period_start = k.period_start);
  UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) AS best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time'), 0),
  first_eligible_at = (SELECT MIN(accepted_at) FROM submissions WHERE player_id = NEW.player_id AND review_status = 'accepted'),
  public_ranked = CASE WHEN lifetime_games > 0 AND EXISTS(SELECT 1 FROM players WHERE id = NEW.player_id AND status = 'active') THEN 1 ELSE 0 END,
  revision = revision + 1 WHERE player_id = NEW.player_id;
END;
CREATE TRIGGER physics_catalog_current AFTER UPDATE OF physics_version ON profile_scoring
WHEN OLD.physics_version IS NOT NEW.physics_version
BEGIN
  DELETE FROM player_bests WHERE game_id = NEW.game_id;
  INSERT INTO player_bests SELECT player_id, game_id, difficulty_id, scoring_version, period, period_start, period_end, id, points_units, accepted_at FROM (
    SELECT k.*, ROW_NUMBER() OVER(PARTITION BY player_id, game_id, difficulty_id, scoring_version, period, period_start ORDER BY points_units DESC, accepted_at, id) position
    FROM submission_period_keys k WHERE k.game_id = NEW.game_id AND review_status = 'accepted') WHERE position = 1;
  UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time'), 0),
  revision = revision + 1;
END;

-- Backfill only retained server receipts. Evicted historical replays cannot be recovered.
-- Original run IDs, scores, UTC times and hashes are preserved, with no raw-input duplication.
INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at,
  record_json, payload_hash, impure, review_status, details_pruned_at, announcement_checked, physics_version)
SELECT r.id, 'physics:' || r.id, r.player_id, r.client_run_id, r.game_id, r.difficulty_id, CAST(json_extract(r.record_json, '$.scoringVersion') AS INTEGER), r.points, r.accepted_at,
  json_object('runId', r.client_run_id, 'gameId', r.game_id, 'difficultyId', r.difficulty_id, 'scoringVersion', json_extract(r.record_json, '$.scoringVersion'),
    'completedAt', r.completed_at, 'score', r.points, 'impure', json(CASE WHEN json_extract(r.record_json, '$.impure') = 1 THEN 'true' ELSE 'false' END), 'details', json_object('cost', r.cost)),
  r.payload_hash, COALESCE(json_extract(r.record_json, '$.impure'), 0),
  CASE WHEN r.validation = 'invalidated' THEN 'rejected' WHEN EXISTS(SELECT 1 FROM moderation_actions a WHERE a.id = 'physics-replay:' || r.id AND a.action = 'delete-replay-state') THEN 'hidden' ELSE 'accepted' END,
  r.accepted_at, 1, r.version_key
FROM physics_replays r WHERE EXISTS(SELECT 1 FROM profile_scoring c WHERE c.game_id = r.game_id AND c.physics_version IS NOT NULL AND c.scoring_version = json_extract(r.record_json, '$.scoringVersion'))
  AND r.points = json_extract(r.record_json, '$.score') AND r.cost = json_extract(r.record_json, '$.details.cost')
  AND json_extract(r.record_json, '$.details.status') = 'cleared'
  AND NOT EXISTS(SELECT 1 FROM submissions s WHERE s.player_id = r.player_id AND s.client_run_id = r.client_run_id)
ORDER BY r.accepted_at, r.id;
