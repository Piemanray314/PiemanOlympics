import type { RunRecord } from '../src/types/records.ts'
import type { Env } from './platform.ts'
import { match } from '../src/games/memory/position/logic.ts'
import { validateRecord as validPosition } from '../src/games/memory/position/records.ts'
import type { GameRecord as PositionRecord } from '../src/games/memory/position/records.ts'

export async function evidenceStatements(env: Env, id: string, player: string, record: RunRecord) {
  if (record.antiCheatVersion !== 1) return []
  let error: number | null = null
  if (record.gameId === 'memory-position') {
    const d = (record as PositionRecord).details
    error = match(d.guesses, d.targets, d.area).reduce((sum, pair) => sum + pair.d, 0)
  }
  const mode = ['normal', 'hard', 'pieman'].indexOf(record.difficultyId)
  const maxima = record.gameId === 'timing-basic' ? [100, 120, 150] : record.gameId === 'timing-stopwatch' ? [50, 100, 150] : record.gameId === 'timing-metronome' ? [60, 100, 150] : null
  if (!maxima && error === null) return []
  const statements = [env.DB.prepare(`INSERT INTO run_evidence(submission_id, position_error, perfect)
    SELECT id, ?, ? FROM submissions WHERE id = ?`).bind(error, maxima && record.score === maxima[mode] ? 1 : 0, id)]
  if (error !== null) {
    const previous = await env.DB.prepare(`SELECT s.id, s.record_json FROM submissions s
      WHERE s.player_id = ? AND s.game_id = ? AND s.difficulty_id = ? AND s.scoring_version = ? AND s.review_status = 'accepted'
      ORDER BY s.accepted_at DESC, s.id DESC LIMIT 2`).bind(player, record.gameId, record.difficultyId, record.scoringVersion).all<{ id: string; record_json: string | null }>()
    for (const row of previous.results) {
      let original: unknown
      try { original = JSON.parse(row.record_json ?? 'null') } catch { continue }
      if (!validPosition(original)) continue
      const d = original.details
      const distance = match(d.guesses, d.targets, d.area).reduce((sum, pair) => sum + pair.d, 0)
      statements.push(env.DB.prepare(`INSERT OR IGNORE INTO run_evidence(submission_id, position_error, perfect)
        SELECT id, ?, 0 FROM submissions WHERE id = ? AND EXISTS(SELECT 1 FROM submissions WHERE id = ?)`)
        .bind(distance, row.id, id))
    }
  }
  const low = error !== null ? [1.5, 2.5, 3.5][mode] : 0
  const condition = error !== null ? `position_error < ? AND next_error < ? AND third_error < ?` : 'perfect = 1 AND next_perfect = 1'
  // Window the whole accepted partition: late/concurrent commits cannot skip a
  // qualifying triple/pair. Each batch observes its own newly inserted ledger.
  statements.push(env.DB.prepare(`WITH eligible AS (
    SELECT s.id, s.accepted_at, e.position_error, COALESCE(e.perfect, CASE WHEN s.points = ? THEN 1 ELSE 0 END) AS perfect
    FROM submissions s LEFT JOIN run_evidence e ON e.submission_id = s.id
    WHERE s.player_id = ? AND s.game_id = ? AND s.difficulty_id = ? AND s.scoring_version = ? AND s.review_status = 'accepted' AND EXISTS(SELECT 1 FROM submissions WHERE id = ?)
  ), ordered AS (
    SELECT id, position_error, perfect,
      LEAD(id) OVER w AS next_id, LEAD(id, 2) OVER w AS third_id,
      LEAD(position_error) OVER w AS next_error, LEAD(position_error, 2) OVER w AS third_error,
      LEAD(perfect) OVER w AS next_perfect
    FROM eligible
    WINDOW w AS (ORDER BY accepted_at, id)
  ), qualifying AS (SELECT * FROM ordered WHERE ${condition}), ids AS (
    SELECT id FROM qualifying UNION SELECT next_id FROM qualifying ${error !== null ? 'UNION SELECT third_id FROM qualifying' : ''}
  ) UPDATE submissions SET behavior_flags = CASE WHEN EXISTS(SELECT 1 FROM json_each(behavior_flags) WHERE value = 'suspicious')
      THEN behavior_flags ELSE json_insert(behavior_flags, '$[#]', 'suspicious') END WHERE id IN (SELECT id FROM ids)`)
    .bind(maxima?.[mode] ?? null, player, record.gameId, record.difficultyId, record.scoringVersion, id, ...(error !== null ? [low, low, low] : [])))
  return statements
}
