-- Change only untouched automatically assigned names; UUIDs/numbers/scores stay intact.
UPDATE player_profiles SET username = 'Player ' || account_number
WHERE username_changed_at IS NULL AND username = 'Player' || account_number COLLATE NOCASE;

-- Replace the allocation trigger without changing the AUTOINCREMENT high-water mark.
DROP TRIGGER players_profile_insert;
CREATE TRIGGER players_profile_insert AFTER INSERT ON players BEGIN
  INSERT INTO player_profiles(player_id) VALUES(NEW.id);
  UPDATE player_profiles SET username = 'Player ' || account_number WHERE player_id = NEW.id;
  INSERT INTO player_statistics(player_id) VALUES(NEW.id);
END;
