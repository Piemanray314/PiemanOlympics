import { assert } from './security.ts'
import { gameConfig } from './games.ts'
import type { Env } from './platform.ts'
import { skillRanks } from './profiles.ts'
import { boardRequest, boardCursors, focusedOffset } from './boardWindow.ts'
import type { RunFlag } from '../src/data/runFlags.ts'
import { flagsClearedSql } from './moderationFlags.ts'

export const periods = ['daily', 'weekly', 'monthly', 'yearly', 'all-time'] as const
export function periodBounds(period: string, now: number) {
  assert(periods.includes(period as typeof periods[number]), 400, 'Unsupported period')
  const date = new Date(now)
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const end = new Date(start)
  if (period === 'all-time') return { start: 0, end: 8640000000000000 }
  if (period === 'daily') end.setUTCDate(end.getUTCDate() + 1)
  if (period === 'weekly') {
    start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7)
    end.setTime(start.getTime())
    end.setUTCDate(end.getUTCDate() + 7)
  }
  if (period === 'monthly') {
    start.setUTCDate(1)
    end.setTime(start.getTime())
    end.setUTCMonth(end.getUTCMonth() + 1)
  }
  if (period === 'yearly') {
    start.setUTCMonth(0, 1)
    end.setTime(start.getTime())
    end.setUTCFullYear(end.getUTCFullYear() + 1)
  }
  return { start: start.getTime(), end: end.getTime() }
}
export async function leaderboard(env: Env, url: URL, now: number, ownId?: string, moderator = false) {
  const id = url.searchParams.get('gameId')
  const difficulty = url.searchParams.get('difficultyId')
  const version = Number(url.searchParams.get('scoringVersion'))
  const config = gameConfig(id, difficulty, version)
  const period = url.searchParams.get('period') ?? 'all-time'
  const bounds = periodBounds(period, now)
  const request = boardRequest(url)
  const parameters = [id, difficulty, version, period, bounds.start]
  const filter = 'b.game_id = ? AND b.difficulty_id = ? AND b.scoring_version = ? AND b.period = ? AND b.period_start = ?'
  const projection = `SELECT s.id, b.player_id, CAST(n.account_number AS TEXT) account_number, s.points, b.accepted_at, s.impure, s.run_flags, s.behavior_flags, ${flagsClearedSql} AS flags_cleared, n.username AS display_name, p.avatar_url, p.profile_suppressed`
  const tables = 'FROM player_bests b JOIN submissions s ON s.id = b.submission_id JOIN players p ON p.id = b.player_id JOIN player_profiles n ON n.player_id = p.id'
  type Row = { id: string; player_id: string; account_number: string; points: number; accepted_at: number; impure: number; run_flags: string; behavior_flags: string; flags_cleared: number; display_name: string; avatar_url: string | null; profile_suppressed: number; rank?: number }
  const targets = new Map<string, Row | null>()
  // Rank counts use the same best-score projection and original acceptance tie rule.
  const rankRange = (comparison: string) => `(SELECT COUNT(*) FROM player_bests r JOIN players rp ON rp.id = r.player_id
    WHERE r.game_id = b.game_id AND r.difficulty_id = b.difficulty_id AND r.scoring_version = b.scoring_version AND r.period = b.period AND r.period_start = b.period_start AND rp.status = 'active' AND ${comparison})`
  const rankSql = `1 + ${rankRange('r.points_units > b.points_units')} + ${rankRange('r.points_units = b.points_units AND r.accepted_at < b.accepted_at')} + ${rankRange('r.points_units = b.points_units AND r.accepted_at = b.accepted_at AND r.submission_id < b.submission_id')}`
  for (const playerId of new Set([request.focus, ownId].filter((value): value is string => !!value))) {
    targets.set(playerId, await env.DB.prepare(`${projection}, ${rankSql} rank ${tables} WHERE ${filter} AND p.status = 'active' AND b.player_id = ?`)
      .bind(...parameters, playerId).first<Row>())
  }
  const focusRank = request.focus ? targets.get(request.focus)?.rank ?? null : null
  let offset = request.offset
  if (request.focus) {
    const count = await env.DB.prepare(`SELECT COUNT(*) total FROM player_bests b JOIN players p ON p.id = b.player_id WHERE ${filter} AND p.status = 'active'`)
      .bind(...parameters).first<{ total: number }>()
    offset = focusRank ? focusedOffset(focusRank, count!.total, request.size) : 0
  }
  // Atomic projections already choose one eligible best in each original UTC period.
  const { results } = await env.DB.prepare(`${projection} ${tables} WHERE ${filter} AND p.status = 'active'
    ORDER BY b.points_units DESC, b.accepted_at ASC, b.submission_id ASC LIMIT ? OFFSET ?`)
    .bind(...parameters, request.size + 1, offset).all<Row>()
  const own = ownId ? targets.get(ownId) : null
  const rows = results.slice(0, request.size)
  const ranks = await skillRanks(env, [...new Set([...rows.map(row => row.player_id), ...(own ? [own.player_id] : [])])])
  const entry = (row: Row, rank: number) => ({ rank, ...(moderator ? { submissionId: row.id } : {}),
    player: { id: row.player_id, accountNumber: row.profile_suppressed ? null : row.account_number, displayName: row.profile_suppressed ? 'Player' : row.display_name, avatarUrl: row.profile_suppressed ? null : row.avatar_url, skillRank: ranks.get(row.player_id) ?? null },
    points: row.points, acceptedAt: new Date(row.accepted_at).toISOString(), tags: row.flags_cleared ? [] : [...new Set([...(JSON.parse(row.run_flags) as RunFlag[]), ...(JSON.parse(row.behavior_flags) as RunFlag[]), ...(row.impure ? ['impure' as const] : [])])] })
  return {
    precision: config.metadata.scorePrecision, period, start: bounds.start, end: bounds.end,
    entries: rows.map((row, index) => entry(row, offset + index + 1)),
    ...boardCursors(offset, request.size, results.length > request.size), focusRank,
    ownEntry: own && !rows.some(row => row.player_id === ownId) ? entry(own, own.rank!) : null,
  }
}
