-- Preserve original score envelopes, historical bests and lifetime totals.
UPDATE profile_scoring SET scoring_version = 3 WHERE game_id IN ('memory-numbers', 'memory-position', 'memory-absolution', 'focus-cups', 'focus-counting');
UPDATE player_statistics SET
  skill_units = COALESCE((SELECT SUM(best) FROM (SELECT MAX(b.points_units) AS best FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time' GROUP BY b.game_id)), 0),
  extended_units = COALESCE((SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = player_statistics.player_id AND b.period = 'all-time'), 0);
