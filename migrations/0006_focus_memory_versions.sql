-- Preserve historical runs/bests/lifetime. Switch only the current scoring catalog.
UPDATE profile_scoring SET scoring_version = 2
WHERE game_id IN ('memory-numbers', 'memory-position', 'memory-absolution');
INSERT INTO profile_scoring(game_id, scoring_version) VALUES
  ('focus-jumble', 1), ('focus-cups', 1), ('focus-counting', 1);
UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) AS best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time'), 0);
