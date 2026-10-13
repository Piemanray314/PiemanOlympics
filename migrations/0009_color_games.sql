-- Add current Color games without modifying existing scores or statistics.
INSERT INTO profile_scoring(game_id, scoring_version) VALUES
  ('color-imposter', 1),
  ('color-replicate', 1),
  ('color-lightness', 1);
