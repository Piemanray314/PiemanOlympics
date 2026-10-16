import type { Env } from './platform.ts'

// A compact immutable receipt survives Top 10 replay replacement/eviction/expiry.
// Existing aggregate triggers own lifetime points, current bests and UTC periods.
export function physicsReceiptReview(env: Env, playerId: string, runId: string, payloadHash: string, status: string, guard: { sql: string; bindings: unknown[] }) {
  return env.DB.prepare(`UPDATE submissions SET review_status = ? WHERE player_id = ? AND client_run_id = ? AND payload_hash = ?
    AND physics_version IS NOT NULL AND ${guard.sql}
    AND NOT EXISTS(SELECT 1 FROM moderation_actions a WHERE a.submission_id = submissions.id
      AND a.id = (SELECT m.id FROM moderation_actions m WHERE m.submission_id = submissions.id
        AND m.action IN ('approve', 'reject', 'delete-score', 'hide', 'reinstate') ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
      AND a.action IN ('reject', 'delete-score', 'hide'))`)
    .bind(status, playerId, runId, payloadHash, ...guard.bindings)
}
