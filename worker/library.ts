import type { Env } from './platform.ts'
import { assert } from './security.ts'
import { onlineGames } from './games.ts'
import { gamePercentiles } from './percentiles.ts'
import { higherLibraryBest } from '../src/types/library.ts'
import type { LibraryRequest, LibrarySummary, LibraryBest } from '../src/types/library.ts'

export async function librarySummary(env: Env, url: URL, playerId: string | null): Promise<LibrarySummary> {
  let input: unknown
  try { input = JSON.parse(url.searchParams.get('games') ?? '[]') } catch { assert(false, 400, 'Invalid games') }
  assert(Array.isArray(input) && input.length <= onlineGames.length, 400, 'Invalid games')
  const seen = new Set<string>()
  const requests: LibraryRequest[] = input.map((item: unknown) => {
    const value = item as Partial<LibraryRequest> | null
    const game = onlineGames.find(game => game.metadata.id === value?.gameId)
    const best = value?.best
    assert(game && value?.scoringVersion === game.metadata.scoringVersion && !seen.has(game.metadata.id)
      && (best === null || (best && typeof best.score === 'number' && Number.isFinite(best.score)
        && best.score >= 0 && best.score <= 1e9 && ['normal', 'hard', 'pieman'].includes(best.difficultyId))), 400, 'Invalid games')
    seen.add(game.metadata.id)
    return { gameId: game.metadata.id, scoringVersion: game.metadata.scoringVersion, best: best ? { score: best.score, difficultyId: best.difficultyId } : null }
  })
  type OwnBest = LibraryBest & { gameId: string; scoringVersion: number }
  const own = playerId && requests.length ? (await env.DB.prepare(`SELECT b.game_id AS gameId,
    b.scoring_version AS scoringVersion, b.difficulty_id AS difficultyId, b.points_units / 10.0 AS score
    FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version
    WHERE b.player_id = ? AND b.period = 'all-time' AND b.period_start = 0`).bind(playerId).all<OwnBest>()).results : []
  const bests = requests.map(request => ({ gameId: request.gameId, best: own
    .filter(best => best.gameId === request.gameId && best.scoringVersion === request.scoringVersion)
    .reduce<LibraryBest | null>((best, row) => higherLibraryBest(best, { score: row.score, difficultyId: row.difficultyId }), request.best) }))
  const comparison = new URL(url)
  comparison.searchParams.set('scores', JSON.stringify(bests.flatMap(({ gameId, best }) => best ? [{ gameId, score: best.score }] : [])))
  const { percentiles } = await gamePercentiles(env, comparison)
  return { playerId, bests, percentiles }
}
