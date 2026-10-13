-- Add the four Memory games without changing any existing scores or review states.
INSERT INTO profile_scoring(game_id, scoring_version) VALUES
  ('memory-numbers', 1), ('memory-position', 1), ('memory-grid', 1), ('memory-absolution', 1);
ALTER TABLE submissions ADD COLUMN run_flags TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(run_flags) AND json_type(run_flags) = 'array');
-- Backfill informational flags from original points. Existing pending review stays pending.
UPDATE submissions SET run_flags = CASE
  WHEN (game_id = 'speed-unity' AND points > 100) OR (game_id = 'speed-unique' AND points > 250)
    THEN CASE WHEN impure = 1 THEN '["likely-cheated","suspicious","impure"]' ELSE '["likely-cheated","suspicious"]' END
  WHEN (game_id = 'speed-unity' AND points > 80) OR (game_id = 'speed-unique' AND points > 150)
    THEN CASE WHEN impure = 1 THEN '["suspicious","impure"]' ELSE '["suspicious"]' END
  ELSE CASE WHEN impure = 1 THEN '["impure"]' ELSE '[]' END END;
CREATE INDEX submissions_flagged ON submissions(review_status, accepted_at, id) WHERE run_flags != '[]';
