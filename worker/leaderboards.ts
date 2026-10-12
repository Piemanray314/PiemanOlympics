import { assert } from './security.ts'
import { gameConfig } from './games.ts'
import type { Env } from './platform.ts'
import { skillRanks } from './profiles.ts'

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
export async function leaderboard(env: Env, url: URL, now: number) {
  const id = url.searchParams.get('gameId')
  const difficulty = url.searchParams.get('difficultyId')
  const version = Number(url.searchParams.get('scoringVersion'))
  const config = gameConfig(id, difficulty, version)
  const period = url.searchParams.get('period') ?? 'all-time'
  const bounds = periodBounds(period, now)
  const offset = Number(url.searchParams.get('cursor') ?? 0)
  assert(Number.isSafeInteger(offset) && offset >= 0 && offset <= 10000, 400, 'Invalid cursor')
  // Atomic projections already choose one eligible best in each original UTC period.
  const { results } = await env.DB.prepare(`SELECT s.id, b.player_id, s.points, b.accepted_at, s.impure, n.username AS display_name, p.avatar_url, p.profile_suppressed
    FROM player_bests b JOIN submissions s ON s.id = b.submission_id JOIN players p ON p.id = b.player_id JOIN player_profiles n ON n.player_id = p.id
    WHERE b.game_id = ? AND b.difficulty_id = ? AND b.scoring_version = ? AND b.period = ? AND b.period_start = ? AND p.status = 'active'
    ORDER BY b.points_units DESC, b.accepted_at ASC, b.submission_id ASC LIMIT 51 OFFSET ?`)
    .bind(id, difficulty, version, period, bounds.start, offset)
    .all<{ id: string; player_id: string; points: number; accepted_at: number; impure: number; display_name: string; avatar_url: string | null; profile_suppressed: number }>()
  const ranks = await skillRanks(env, results.slice(0,50).map(row => row.player_id))
  return {
    precision: config.metadata.scorePrecision, period, start: bounds.start, end: bounds.end,
    entries: results.slice(0, 50).map((row, index) => ({
      rank: offset + index + 1, player: { id: row.player_id, displayName: row.profile_suppressed ? 'Player' : row.display_name, avatarUrl: row.profile_suppressed ? null : row.avatar_url, skillRank: ranks.get(row.player_id) ?? null },
      points: row.points, acceptedAt: new Date(row.accepted_at).toISOString(), tags: row.impure ? ['impure'] : [],
    })),
    nextCursor: results.length > 50 && offset < 10000 ? String(offset + 50) : null,
  }
}
