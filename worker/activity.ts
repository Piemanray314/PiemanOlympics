import type { Env } from './platform.ts'
import type { ActivityEntry, ActivityResponse } from '../src/types/online.ts'
import { skillRanks } from './profiles.ts'
import { flagsClearedSql } from './moderationFlags.ts'
import type { RunFlag } from '../src/data/runFlags.ts'

interface Row {
  id: string; player_id: string; username: string; avatar_url: string | null; profile_suppressed: number
  game_id: string; difficulty_id: string; scoring_version: number; points: number; accepted_at: number
  game_rank: number | null; run_flags: string; behavior_flags: string; impure: number; flags_cleared: number
}

export async function activity(env: Env): Promise<ActivityResponse> {
  const query = (records: boolean) => env.DB.prepare(`SELECT s.id, s.player_id, n.username, p.avatar_url, p.profile_suppressed,
    s.game_id, s.difficulty_id, s.scoring_version, s.points, s.accepted_at, s.game_rank,
    s.run_flags, s.behavior_flags, s.impure, ${flagsClearedSql} AS flags_cleared
    FROM submissions s JOIN players p ON p.id = s.player_id JOIN player_profiles n ON n.player_id = s.player_id
    WHERE s.review_status = 'accepted' AND p.status = 'active' ${records ? 'AND s.leaderboard_record = 1' : ''}
    ORDER BY s.accepted_at DESC, s.id DESC LIMIT 10`).all<Row>()
  const [runs, records] = await Promise.all([query(false), query(true)])
  const ranks = await skillRanks(env, [...new Set([...runs.results, ...records.results].map(r => r.player_id))])
  const entry = (r: Row): ActivityEntry => ({
    id: r.id,
    gameId: r.game_id,
    difficultyId: r.difficulty_id,
    scoringVersion: r.scoring_version,
    points: r.points,
    acceptedAt: new Date(r.accepted_at).toISOString(),
    gameRank: r.game_rank,
    player: { displayName: r.profile_suppressed ? 'Player' : r.username, avatarUrl: r.profile_suppressed ? null : r.avatar_url, skillRank: ranks.get(r.player_id) ?? null },
    tags: r.flags_cleared ? [] : [...new Set([...(JSON.parse(r.run_flags) as RunFlag[]), ...(JSON.parse(r.behavior_flags) as RunFlag[]), ...(r.impure ? ['impure' as const] : [])])],
  })
  return { runs: runs.results.map(entry), records: records.results.map(entry) }
}
