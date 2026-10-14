-- Preserve original scoring envelopes, lifetime totals and outstanding tickets.
ALTER TABLE run_tickets ADD COLUMN anti_cheat_version INTEGER NOT NULL DEFAULT 0 CHECK (anti_cheat_version IN (0, 1));
ALTER TABLE submissions ADD COLUMN behavior_flags TEXT NOT NULL DEFAULT '[]';
CREATE TABLE run_evidence (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE,
  position_error REAL,
  perfect INTEGER NOT NULL DEFAULT 0 CHECK (perfect IN (0, 1))
);
UPDATE profile_scoring SET scoring_version = 4 WHERE game_id IN ('memory-numbers', 'focus-cups');
UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) AS best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time'), 0);
