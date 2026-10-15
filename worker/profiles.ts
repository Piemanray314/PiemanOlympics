import type { Env } from './platform.ts'
import { assert, rateLimit } from './security.ts'
import { boardRequest, boardCursors, focusedOffset } from './boardWindow.ts'
import { usernameError } from '../src/types/username.ts'
import { isAccountNumber } from '../src/types/profile.ts'

const metrics = { skill: 'skill_units', extended: 'extended_units', games: 'lifetime_games' } as const
export function customUsername(value: unknown) {
  assert(typeof value === 'string', 400, 'Expected a username')
  const username = value.trim()
  const error = usernameError(username)
  assert(error === null, 400, error ?? 'Invalid username')
  return username
}
export function points(units: bigint) {
  return `${units / 10n}${units % 10n ? `.${units % 10n}` : ''}`
}
export function playerLevel(units: bigint) {
  assert(units >= 0n, 500, 'Invalid lifetime total')
  const threshold = (level: bigint) => 2500n * (level - 1n) * level
  let lower = 1n
  let upper = 2n
  while (threshold(upper) <= units) upper *= 2n
  while (upper - lower > 1n) {
    const middle = (lower + upper) / 2n
    if (threshold(middle) <= units) lower = middle
    else upper = middle
  }
  const start = threshold(lower)
  const next = threshold(lower + 1n)
  return { level: String(lower), progressPercent: Number((units - start) * 10000n / (next - start)) / 100, pointsToNextLevel: points(next - units), nextLevelPoints: points(next) }
}
// Three covering-index ranges rather than window-ranking all participants.
function rankExpression(column: string, alias: string) {
  return `CASE WHEN ${alias}.public_ranked = 1 THEN 1 +
    (SELECT COUNT(*) FROM player_statistics r WHERE r.public_ranked = 1 AND r.${column} > ${alias}.${column}) +
    (SELECT COUNT(*) FROM player_statistics r WHERE r.public_ranked = 1 AND r.${column} = ${alias}.${column} AND r.first_eligible_at < ${alias}.first_eligible_at) +
    (SELECT COUNT(*) FROM player_statistics r WHERE r.public_ranked = 1 AND r.${column} = ${alias}.${column} AND r.first_eligible_at = ${alias}.first_eligible_at AND r.player_id < ${alias}.player_id)
    ELSE NULL END`
}
interface StatisticsRow {
  lifetime_games: string; lifetime_high: string; lifetime_low: number; skill_units: string; extended_units: string
  skill_rank: number | null; extended_rank: number | null; games_rank: number | null
}
export async function statistics(env: Env, id: string) {
  const row = await env.DB.prepare(`SELECT CAST(s.lifetime_games AS TEXT) lifetime_games, CAST(s.lifetime_high AS TEXT) lifetime_high, s.lifetime_low,
    CAST(s.skill_units AS TEXT) skill_units, CAST(s.extended_units AS TEXT) extended_units,
    ${rankExpression('skill_units', 's')} skill_rank, ${rankExpression('extended_units', 's')} extended_rank, ${rankExpression('lifetime_games', 's')} games_rank
    FROM player_statistics s WHERE s.player_id = ?`).bind(id).first<StatisticsRow>()
  assert(row, 503, 'Player statistics are not ready')
  const lifetime = BigInt(row.lifetime_high) * 1000000000n + BigInt(row.lifetime_low)
  return { skillLevel: points(BigInt(row.skill_units)), extendedSkillLevel: points(BigInt(row.extended_units)), lifetimeGames: row.lifetime_games,
    lifetimePoints: points(lifetime), skillRank: row.skill_rank, extendedSkillRank: row.extended_rank, lifetimeGamesRank: row.games_rank, ...playerLevel(lifetime) }
}
interface ProfileRow { id: string; account_number: string; username: string; username_changed_at: number | null; display_name: string; discord_username: string | null; avatar_url: string | null; status: string; automatic_submission: number; profile_suppressed: number }
export async function profile(env: Env, id: string, owner = false) {
  const row = await env.DB.prepare(`SELECT p.*, CAST(n.account_number AS TEXT) account_number, n.username, n.username_changed_at FROM players p JOIN player_profiles n ON n.player_id = p.id WHERE p.id = ?`)
    .bind(id).first<ProfileRow>()
  assert(row && (owner || row.status === 'active'), 404, 'Player unavailable')
  const masked = !owner && !!row.profile_suppressed
  return { id: row.id, username: masked ? 'Player' : row.username, displayName: masked ? 'Player' : row.username, accountNumber: masked ? null : row.account_number,
    avatarUrl: masked ? null : row.avatar_url, statistics: await statistics(env, id),
    ...(owner ? { discordUsername: row.discord_username, discordDisplayName: row.display_name, usernameNextChangeAt: row.username_changed_at === null ? null : row.username_changed_at + 86400000,
      status: row.status, automaticSubmissionEnabled: !!row.automatic_submission } : {}) }
}
export async function profileByNumber(env: Env, accountNumber: string) {
  assert(isAccountNumber(accountNumber), 400, 'Invalid player number')
  const row = await env.DB.prepare('SELECT player_id FROM player_profiles WHERE account_number = ?').bind(accountNumber).first<{ player_id: string }>()
  assert(row, 404, 'Player unavailable')
  return profile(env, row.player_id)
}
export async function changeUsername(env: Env, id: string, input: unknown, now: number) {
  const username = customUsername(input)
  await rateLimit(env, `username:${id}`, 10, now)
  const row = await env.DB.prepare('SELECT username, username_changed_at FROM player_profiles WHERE player_id = ?').bind(id).first<{ username: string; username_changed_at: number | null }>()
  assert(row, 404, 'Player unavailable')
  assert(row.username !== username, 400, 'Choose a different username')
  assert(row.username_changed_at === null || row.username_changed_at + 86400000 <= now, 429, 'Usernames can change once every 24 hours')
  try {
    const changed = await env.DB.prepare(`UPDATE player_profiles SET username = ?, username_changed_at = ? WHERE player_id = ?
      AND (username_changed_at IS NULL OR username_changed_at <= ?) AND username != ? COLLATE BINARY
      AND EXISTS(SELECT 1 FROM players WHERE id = ? AND status = 'active') RETURNING username`)
      .bind(username, now, id, now - 86400000, username, id).first()
    assert(changed, 409, 'Account or username settings changed. Refresh and try again.')
  } catch (error) {
    const conflict = await env.DB.prepare('SELECT player_id FROM player_profiles WHERE username = ? COLLATE NOCASE').bind(username).first<{ player_id: string }>()
    assert(!conflict || conflict.player_id === id, 409, 'That username is already taken')
    throw error
  }
  return { username, usernameNextChangeAt: now + 86400000 }
}
export async function searchPlayers(env: Env, value: string, exact = false) {
  const query = value.trim().toLowerCase()
  if (!query) return { players: [] }
  assert(/^[a-z0-9._ ]{2,32}$/.test(query), 400, 'Search with 2–32 username characters')
  const { results } = await env.DB.prepare(`SELECT p.id, n.username, CAST(n.account_number AS TEXT) accountNumber, p.avatar_url avatarUrl FROM player_profiles n JOIN players p ON p.id = n.player_id
    WHERE ${exact ? 'n.username = ? COLLATE NOCASE' : 'n.username >= ? COLLATE NOCASE AND n.username < ? COLLATE NOCASE'} AND p.status = 'active' AND p.profile_suppressed = 0 ORDER BY n.username COLLATE NOCASE LIMIT 20`)
    .bind(...(exact ? [query] : [query, `${query}\uffff`])).all()
  return { players: results }
}
export async function skillRanks(env: Env, ids: string[]) {
  if (!ids.length) return new Map<string, number | null>()
  const { results } = await env.DB.prepare(`SELECT s.player_id, ${rankExpression('skill_units', 's')} rank FROM player_statistics s WHERE player_id IN (${ids.map(() => '?').join(',')})`)
    .bind(...ids).all<{ player_id: string; rank: number | null }>()
  return new Map(results.map(row => [row.player_id, row.rank]))
}
export async function playerRankings(env: Env, url: URL, ownId?: string) {
  const metric = url.searchParams.get('metric') ?? 'skill'
  assert(metric === 'level' || Object.hasOwn(metrics, metric), 400, 'Unsupported player ranking')
  const column = metric === 'level' ? 'lifetime_high' : metrics[metric as keyof typeof metrics]
  const order = metric === 'level' ? 's.lifetime_high DESC, s.lifetime_low DESC, s.player_id ASC' : `s.${column} DESC, s.first_eligible_at ASC, s.player_id ASC`
  const rankSql = metric === 'level' ? `1 +
    (SELECT COUNT(*) FROM player_statistics r WHERE r.public_ranked = 1 AND r.lifetime_high > s.lifetime_high) +
    (SELECT COUNT(*) FROM player_statistics r WHERE r.public_ranked = 1 AND r.lifetime_high = s.lifetime_high AND r.lifetime_low > s.lifetime_low) +
    (SELECT COUNT(*) FROM player_statistics r WHERE r.public_ranked = 1 AND r.lifetime_high = s.lifetime_high AND r.lifetime_low = s.lifetime_low AND r.player_id < s.player_id)` : rankExpression(column, 's')
  const projection = `SELECT s.player_id, CAST(n.account_number AS TEXT) account_number, CAST(s.${column} AS TEXT) value, CAST(s.lifetime_high AS TEXT) lifetime_high, s.lifetime_low, n.username, p.avatar_url, p.profile_suppressed`
  const tables = 'FROM player_statistics s JOIN player_profiles n ON n.player_id = s.player_id JOIN players p ON p.id = s.player_id'
  type Row = { player_id: string; account_number: string; value: string; lifetime_high: string; lifetime_low: number; username: string; avatar_url: string | null; profile_suppressed: number; rank?: number }
  const request = boardRequest(url)
  const targets = new Map<string, Row | null>()
  for (const id of new Set([request.focus, ownId].filter((id): id is string => !!id))) {
    targets.set(id, await env.DB.prepare(`${projection}, ${rankSql} rank ${tables} WHERE s.public_ranked = 1 AND s.player_id = ?`).bind(id).first<Row>())
  }
  const focusRank = request.focus ? targets.get(request.focus)?.rank ?? null : null
  let offset = request.offset
  if (request.focus) {
    const total = await env.DB.prepare('SELECT COUNT(*) total FROM player_statistics WHERE public_ranked = 1').first<{ total: number }>()
    offset = focusRank ? focusedOffset(focusRank, total!.total, request.size) : 0
  }
  const { results } = await env.DB.prepare(`${projection} ${tables} WHERE s.public_ranked = 1 ORDER BY ${order} LIMIT ? OFFSET ?`)
    .bind(request.size + 1, offset).all<Row>()
  const entry = (row: Row, rank: number) => ({ rank, value: metric === 'level' ? playerLevel(BigInt(row.lifetime_high) * 1000000000n + BigInt(row.lifetime_low)).level : metric === 'games' ? row.value : points(BigInt(row.value)),
    player: { id: row.player_id, accountNumber: row.profile_suppressed ? null : row.account_number, username: row.profile_suppressed ? 'Player' : row.username, avatarUrl: row.profile_suppressed ? null : row.avatar_url } })
  const entries = results.slice(0, request.size).map((row, index) => entry(row, offset + index + 1))
  const own = ownId ? targets.get(ownId) : null
  return { metric, entries, ...boardCursors(offset, request.size, results.length > request.size), focusRank,
    ownEntry: own && !entries.some(row => row.player.id === ownId) ? entry(own, own.rank!) : null }
}
export async function pruneDetails(env: Env, now: number) {
  return env.DB.prepare(`UPDATE submissions SET record_json = json_object('runId', client_run_id, 'gameId', game_id, 'difficultyId', difficulty_id,
    'scoringVersion', scoring_version, 'completedAt', completed_at, 'score', points, 'impure', impure), details_pruned_at = ?
    WHERE id IN (SELECT s.id FROM submissions s WHERE s.accepted_at < ? AND s.review_status = 'accepted' AND s.moderation_flag IS NULL AND s.run_flags = '[]' AND s.behavior_flags = '[]' AND s.investigation_hold = 0 AND s.details_pruned_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM player_bests b WHERE b.submission_id = s.id AND b.period_end > ?)
    ORDER BY s.accepted_at ASC, s.id ASC LIMIT 200)`).bind(now, now - 30 * 86400000, now).run()
}
