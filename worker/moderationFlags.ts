// Nonidentifying state events survive deletion of the actor's identifying audit entries.
// Original flags and raw records remain intact. Per-run state timestamps are monotonic.
export const flagStateActions = "'clear-tags-state', 'restore-tags-state'"
export const flagsClearedSql = `COALESCE((SELECT a.action = 'clear-tags-state' FROM moderation_actions a
  WHERE a.submission_id = s.id AND a.action IN (${flagStateActions})
  ORDER BY a.created_at DESC, a.id DESC LIMIT 1), 0)`
