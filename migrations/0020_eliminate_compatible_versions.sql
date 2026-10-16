-- Optional explosive shots do not retire unchanged ordinary-shot levels.
-- Keep immutable receipts and captured replay inputs under their original fingerprints.
CREATE TABLE physics_compatible_versions (
  game_id TEXT NOT NULL REFERENCES profile_scoring(game_id),
  physics_version TEXT NOT NULL CHECK(length(physics_version) = 64),
  current_version TEXT NOT NULL CHECK(length(current_version) = 64),
  PRIMARY KEY(game_id, physics_version, current_version)
);
INSERT INTO physics_compatible_versions(game_id, physics_version, current_version) VALUES
  ('physics-eliminate-basic', '4be62dbec58bf725c6b70b16c6959280d082ac49a9e7786954d086dfcd48ade4', '8e344a226d34cb47c178c51c18ef6c2dbe0026c5b748cf4bbeac55bce3ea1282'),
  ('physics-eliminate-tower', '663b879a919e523b3cb953c233ee16d0d0a4fb54ca1dc2bb4696f0a809b56342', '84e33469ab59e61253866e8dbed8e7244e187217eb0b1fc39a5e1ab748cb9f4a'),
  ('physics-eliminate-stars', '1e79bd2525f2de08b53c5e327d1d7e58d749b67ef5895639fbce263103b775ff', '174fd58a017c8a11a16602a8adde3b4aab945f91adb2693807e54780503212e6'),
  ('physics-eliminate-arch', 'a08470f01809eafdf2c4bf9241693ba98c33eb3fc70217012f440a650b4fea20', '82aba2bfc86a2476e9a40b1dae78e41bfb1f6e300add86d522d6924da6fd60b1'),
  ('physics-eliminate-pillars', '06334c76ca620d3ede27b3713099b952268a19d2aad29189de1fdac2bbb4ecce', 'b33957c19a554eee74e49989f5480bed06498ac6d5f1914ea09a846099276e05'),
  ('physics-eliminate-chungus', '64e2f09437f483c4b2e2e104fce6ad851b631d4b339064207fbd4d302d3af258', '6559bce3bad201eb145ee6e585426365e26ac50086f31707211e26c9cd025b50'),
  ('physics-eliminate-control', 'a9988ea03b1e06bb83f241ea99d824101ea9ffac82c3d52c67c6ae428136b8da', '4aa7d77e341a510e76ee9c2677fd68ff503df926462ec679321f0ead2a10841b'),
  ('physics-eliminate-office-building', '0672114c19b907718cdfbc91331ec69125f51b3671ebe8a7f7a980b85d2189c6', '8c77e0a8177f3f41bbb0dfc5fea9cbfe58b8cae0a6f5bbe3626ae2fa70b7e3cf');

DROP VIEW submission_period_keys;
CREATE VIEW submission_period_keys AS
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'all-time' AS period, 0 AS period_start, 8640000000000000 AS period_end FROM submissions WHERE (submissions.physics_version IS NULL OR submissions.physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = submissions.game_id) OR EXISTS(SELECT 1 FROM physics_compatible_versions v JOIN profile_scoring c ON c.game_id = v.game_id AND c.physics_version = v.current_version WHERE v.game_id = submissions.game_id AND v.physics_version = submissions.physics_version))
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'daily' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 + 86400000 AS period_end FROM submissions WHERE (submissions.physics_version IS NULL OR submissions.physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = submissions.game_id) OR EXISTS(SELECT 1 FROM physics_compatible_versions v JOIN profile_scoring c ON c.game_id = v.game_id AND c.physics_version = v.current_version WHERE v.game_id = submissions.game_id AND v.physics_version = submissions.physics_version))
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'weekly' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 - ((CAST(strftime('%w', accepted_at / 1000, 'unixepoch') AS INTEGER) + 6) % 7) * 86400000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of day') AS INTEGER) * 1000 - ((CAST(strftime('%w', accepted_at / 1000, 'unixepoch') AS INTEGER) + 6) % 7) * 86400000 + 604800000 AS period_end FROM submissions WHERE (submissions.physics_version IS NULL OR submissions.physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = submissions.game_id) OR EXISTS(SELECT 1 FROM physics_compatible_versions v JOIN profile_scoring c ON c.game_id = v.game_id AND c.physics_version = v.current_version WHERE v.game_id = submissions.game_id AND v.physics_version = submissions.physics_version))
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'monthly' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of month') AS INTEGER) * 1000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of month', '+1 month') AS INTEGER) * 1000 AS period_end FROM submissions WHERE (submissions.physics_version IS NULL OR submissions.physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = submissions.game_id) OR EXISTS(SELECT 1 FROM physics_compatible_versions v JOIN profile_scoring c ON c.game_id = v.game_id AND c.physics_version = v.current_version WHERE v.game_id = submissions.game_id AND v.physics_version = submissions.physics_version))
UNION ALL
SELECT id, player_id, game_id, difficulty_id, scoring_version, points_units, accepted_at, review_status, 'yearly' AS period, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of year') AS INTEGER) * 1000 AS period_start, CAST(strftime('%s', accepted_at / 1000, 'unixepoch', 'start of year', '+1 year') AS INTEGER) * 1000 AS period_end FROM submissions WHERE (submissions.physics_version IS NULL OR submissions.physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = submissions.game_id) OR EXISTS(SELECT 1 FROM physics_compatible_versions v JOIN profile_scoring c ON c.game_id = v.game_id AND c.physics_version = v.current_version WHERE v.game_id = submissions.game_id AND v.physics_version = submissions.physics_version));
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
    AND s.review_status = 'accepted' AND (s.physics_version IS NULL OR s.physics_version = (SELECT c.physics_version FROM profile_scoring c WHERE c.game_id = s.game_id) OR EXISTS(SELECT 1 FROM physics_compatible_versions v JOIN profile_scoring c ON c.game_id = v.game_id AND c.physics_version = v.current_version WHERE v.game_id = s.game_id AND v.physics_version = s.physics_version)) AND s.accepted_at >= k.period_start AND s.accepted_at < k.period_end
    ORDER BY s.points_units DESC, s.accepted_at ASC, s.id ASC LIMIT 1)
  WHERE k.id = NEW.id AND NOT EXISTS(SELECT 1 FROM player_bests b WHERE b.player_id = k.player_id AND b.game_id = k.game_id AND b.difficulty_id = k.difficulty_id AND b.scoring_version = k.scoring_version AND b.period = k.period AND b.period_start = k.period_start);
  UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) AS best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = NEW.player_id AND b.period = 'all-time'), 0),
  first_eligible_at = (SELECT MIN(accepted_at) FROM submissions WHERE player_id = NEW.player_id AND review_status = 'accepted'),
  public_ranked = CASE WHEN lifetime_games > 0 AND EXISTS(SELECT 1 FROM players WHERE id = NEW.player_id AND status = 'active') THEN 1 ELSE 0 END,
  revision = revision + 1 WHERE player_id = NEW.player_id;
END;

-- Rebuild only Eliminate bests; lifetime totals and original submissions are untouched.
DELETE FROM player_bests WHERE game_id IN (SELECT game_id FROM physics_compatible_versions);
INSERT INTO player_bests SELECT player_id, game_id, difficulty_id, scoring_version, period, period_start, period_end, id, points_units, accepted_at FROM (
  SELECT k.*, ROW_NUMBER() OVER(PARTITION BY player_id, game_id, difficulty_id, scoring_version, period, period_start ORDER BY points_units DESC, accepted_at, id) position
  FROM submission_period_keys k WHERE k.game_id IN (SELECT game_id FROM physics_compatible_versions) AND review_status = 'accepted') WHERE position = 1;
UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time'), 0),
  revision = revision + 1;
UPDATE physics_replays SET old_since = NULL WHERE old_since IS NOT NULL AND EXISTS(
  SELECT 1 FROM physics_compatible_versions v JOIN profile_scoring c ON c.game_id = v.game_id AND c.physics_version = v.current_version
  WHERE v.game_id = physics_replays.game_id AND v.physics_version = physics_replays.version_key);
