-- Level is derived from exact Lifetime Points; ties use player UUID.
-- Covering index only: no score, profile, sequence or aggregate changes.
CREATE INDEX statistics_levels ON player_statistics(lifetime_high DESC, lifetime_low DESC, player_id ASC) WHERE public_ranked = 1;
