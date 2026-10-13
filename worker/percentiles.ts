import type { Env } from './platform.ts'
import { assert } from './security.ts'
import { onlineGames } from './games.ts'
import type { GamePercentile } from '../src/types/percentiles.ts'

export async function gamePercentiles(env: Env, url: URL): Promise<{ percentiles: GamePercentile[] }> {
  let input: unknown
  try { input = JSON.parse(url.searchParams.get('scores') ?? '[]') } catch { assert(false, 400, 'Invalid scores') }
  assert(Array.isArray(input) && input.length <= onlineGames.length, 400, 'Invalid scores')
  const seen = new Set<string>()
  const requests = input.map((item: unknown) => {
    const value = item as { gameId?: unknown; score?: unknown } | null
    const game = onlineGames.find(game => game.metadata.id === value?.gameId)
    assert(game && typeof value?.score === 'number' && Number.isFinite(value.score) && value.score >= 0 && value.score <= 1e9
      && !seen.has(game.metadata.id), 400, 'Invalid scores')
    seen.add(game.metadata.id)
    return { gameId: game.metadata.id, score: value.score, version: game.metadata.scoringVersion }
  })
  if (!requests.length) return { percentiles: [] }
  const results = await env.DB.batch(requests.map(value => env.DB.prepare(`SELECT COUNT(*) total,
    COALESCE(SUM(best > ?), 0) above, COALESCE(SUM(best = ?), 0) tied FROM (
      SELECT MAX(b.points_units) best FROM player_bests b JOIN players p ON p.id = b.player_id
      WHERE b.game_id = ? AND b.scoring_version = ? AND b.period = 'all-time' AND b.period_start = 0 AND p.status = 'active'
      GROUP BY b.player_id
    )`).bind(Math.round(value.score * 10), Math.round(value.score * 10), value.gameId, value.version)))
  return { percentiles: results.map((result, i) => ({ gameId: requests[i].gameId, ...(result as { results: { total: number; above: number; tied: number }[] }).results[0] })) }
}
