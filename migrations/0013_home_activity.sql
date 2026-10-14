-- Record the submitted score's position against other players' bests when accepted.
-- Keep the original achievement through later overtakes and moderation reversals.
ALTER TABLE submissions ADD COLUMN game_rank INTEGER CHECK (game_rank IS NULL OR game_rank > 0);
ALTER TABLE submissions ADD COLUMN leaderboard_record INTEGER NOT NULL DEFAULT 0 CHECK (leaderboard_record IN (0, 1));
CREATE INDEX submissions_latest ON submissions(accepted_at DESC, id DESC) WHERE review_status = 'accepted';
CREATE INDEX submissions_latest_records ON submissions(accepted_at DESC, id DESC) WHERE review_status = 'accepted' AND leaderboard_record = 1;

-- Reconstruct retained accepted history in the existing acceptance/UUID order.
-- Deleted scores and former moderation/account states cannot be reconstructed.
UPDATE submissions AS s SET game_rank = 1 + (
  SELECT COUNT(DISTINCT r.player_id) FROM submissions r JOIN players p ON p.id = r.player_id
  WHERE r.game_id = s.game_id AND r.difficulty_id = s.difficulty_id AND r.scoring_version = s.scoring_version
    AND r.review_status = 'accepted' AND p.status = 'active' AND r.player_id != s.player_id
    AND (r.accepted_at < s.accepted_at OR (r.accepted_at = s.accepted_at AND r.id < s.id))
    AND (r.points_units > s.points_units OR r.points_units = s.points_units)
), leaderboard_record = NOT EXISTS (
  SELECT 1 FROM submissions r JOIN players p ON p.id = r.player_id
  WHERE r.game_id = s.game_id AND r.difficulty_id = s.difficulty_id AND r.scoring_version = s.scoring_version
    AND r.review_status = 'accepted' AND p.status = 'active'
    AND (r.accepted_at < s.accepted_at OR (r.accepted_at = s.accepted_at AND r.id < s.id))
    AND r.points_units >= s.points_units
) WHERE s.review_status = 'accepted';

CREATE TRIGGER submissions_activity_insert AFTER INSERT ON submissions
WHEN NEW.review_status = 'accepted'
BEGIN
  UPDATE submissions SET game_rank = 1 + (
    SELECT COUNT(*) FROM player_bests b JOIN players p ON p.id = b.player_id
    WHERE b.game_id = NEW.game_id AND b.difficulty_id = NEW.difficulty_id AND b.scoring_version = NEW.scoring_version
      AND b.period = 'all-time' AND b.period_start = 0 AND p.status = 'active' AND b.player_id != NEW.player_id
      AND (b.points_units > (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) OR (b.points_units = (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) AND
        (b.accepted_at < NEW.accepted_at OR (b.accepted_at = NEW.accepted_at AND b.submission_id < NEW.id))))
  ), leaderboard_record = NOT EXISTS (
    SELECT 1 FROM player_bests b JOIN players p ON p.id = b.player_id
    WHERE b.game_id = NEW.game_id AND b.difficulty_id = NEW.difficulty_id AND b.scoring_version = NEW.scoring_version
      AND b.period = 'all-time' AND b.period_start = 0 AND p.status = 'active' AND b.player_id != NEW.player_id
      AND (b.points_units > (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) OR (b.points_units = (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) AND
        (b.accepted_at < NEW.accepted_at OR (b.accepted_at = NEW.accepted_at AND b.submission_id < NEW.id))))
  ) AND NOT EXISTS (
    SELECT 1 FROM submissions r
    WHERE r.player_id = NEW.player_id AND r.id != NEW.id AND r.game_id = NEW.game_id AND r.difficulty_id = NEW.difficulty_id AND r.scoring_version = NEW.scoring_version
      AND r.review_status = 'accepted'
      AND (r.points_units > (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) OR (r.points_units = (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) AND
        (r.accepted_at < NEW.accepted_at OR (r.accepted_at = NEW.accepted_at AND r.id < NEW.id))))
  ) WHERE id = NEW.id;
END;

CREATE TRIGGER submissions_activity_accept AFTER UPDATE OF review_status ON submissions
WHEN NEW.review_status = 'accepted' AND NEW.game_rank IS NULL
BEGIN
  UPDATE submissions SET game_rank = 1 + (
    SELECT COUNT(*) FROM player_bests b JOIN players p ON p.id = b.player_id
    WHERE b.game_id = NEW.game_id AND b.difficulty_id = NEW.difficulty_id AND b.scoring_version = NEW.scoring_version
      AND b.period = 'all-time' AND b.period_start = 0 AND p.status = 'active' AND b.player_id != NEW.player_id
      AND (b.points_units > (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) OR (b.points_units = (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) AND
        (b.accepted_at < NEW.accepted_at OR (b.accepted_at = NEW.accepted_at AND b.submission_id < NEW.id))))
  ), leaderboard_record = NOT EXISTS (
    SELECT 1 FROM player_bests b JOIN players p ON p.id = b.player_id
    WHERE b.game_id = NEW.game_id AND b.difficulty_id = NEW.difficulty_id AND b.scoring_version = NEW.scoring_version
      AND b.period = 'all-time' AND b.period_start = 0 AND p.status = 'active' AND b.player_id != NEW.player_id
      AND (b.points_units > (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) OR (b.points_units = (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) AND
        (b.accepted_at < NEW.accepted_at OR (b.accepted_at = NEW.accepted_at AND b.submission_id < NEW.id))))
  ) AND NOT EXISTS (
    SELECT 1 FROM submissions r
    WHERE r.player_id = NEW.player_id AND r.id != NEW.id AND r.game_id = NEW.game_id AND r.difficulty_id = NEW.difficulty_id AND r.scoring_version = NEW.scoring_version
      AND r.review_status = 'accepted'
      AND (r.points_units > (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) OR (r.points_units = (CAST(NEW.points AS INTEGER) * 10 + CAST(round((NEW.points - CAST(NEW.points AS INTEGER)) * 10) AS INTEGER)) AND
        (r.accepted_at < NEW.accepted_at OR (r.accepted_at = NEW.accepted_at AND r.id < NEW.id))))
  ) WHERE id = NEW.id;
END;
