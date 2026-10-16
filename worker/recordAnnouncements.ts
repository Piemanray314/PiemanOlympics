import type { Env, ExecutionContext, Statement } from './platform.ts'
import { onlineGames } from './games.ts'
import { skillRanks } from './profiles.ts'
import { publicProfileHref } from '../src/types/profile.ts'
import { physicsReplayGames } from './physicsReplayGames.ts'
import { hash } from './security.ts'

export function announcementsEnabled(env: Env) {
  return env.RECORD_ANNOUNCEMENTS_ENABLED === 'true' && ['local', 'staging', 'production'].includes(env.APP_ENV ?? '')
}

// Append after the score and ALL evidence writes, in the same serialized D1 batch.
// Query the compact ledger, including prior personal scores: best projections may
// already have replaced the player's previous world record by this point.
// Eliminate receipts qualify while Unverified; ordinary games require server
// evidence verification. The period view keeps compatible physics versions current.
export function announcementStatements(env: Env, submissionId: string, now: number, guard = { sql: '1', bindings: [] as (string | number)[] }): Statement[] {
  if (!announcementsEnabled(env)) return []
  return [env.DB.prepare(`INSERT OR IGNORE INTO discord_record_events
    (id, submission_id, source_env, source_origin, game_id, difficulty_id, scoring_version, new_score, previous_score, created_at)
    SELECT ?, s.id, ?, ?, s.game_id, s.difficulty_id, s.scoring_version, s.points,
      (SELECT MAX(r.points) FROM submissions r JOIN players rp ON rp.id = r.player_id
        WHERE r.id != s.id AND r.game_id = s.game_id AND r.difficulty_id = s.difficulty_id AND r.scoring_version = s.scoring_version
          AND r.review_status = 'accepted' AND rp.status = 'active'
          AND EXISTS(SELECT 1 FROM submission_period_keys k WHERE k.id = r.id AND k.period = 'all-time')), ?
    FROM submissions s JOIN players p ON p.id = s.player_id JOIN profile_scoring c ON c.game_id = s.game_id
    WHERE s.id = ? AND ${guard.sql} AND s.announcement_checked = 0 AND (s.announcement_verified = 1 OR s.physics_version IS NOT NULL)
      AND EXISTS(SELECT 1 FROM submission_period_keys k WHERE k.id = s.id AND k.period = 'all-time')
      AND s.review_status = 'accepted' AND p.status = 'active' AND c.scoring_version = s.scoring_version
      AND s.impure = 0 AND s.run_flags = '[]' AND s.behavior_flags = '[]' AND s.moderation_flag IS NULL AND s.investigation_hold = 0
      AND (${onlineGames.map(() => '(s.game_id = ? AND s.scoring_version = ?)').join(' OR ')})
      AND s.points > (SELECT MAX(r.points) FROM submissions r JOIN players rp ON rp.id = r.player_id
        WHERE r.id != s.id AND r.game_id = s.game_id AND r.difficulty_id = s.difficulty_id AND r.scoring_version = s.scoring_version
          AND r.review_status = 'accepted' AND rp.status = 'active'
          AND EXISTS(SELECT 1 FROM submission_period_keys k WHERE k.id = r.id AND k.period = 'all-time'))`)
    .bind(crypto.randomUUID(), env.APP_ENV, env.PUBLIC_ORIGIN, now, submissionId, ...guard.bindings, ...onlineGames.flatMap(game => [game.metadata.id, game.metadata.scoringVersion])),
  // Never turn an old first score, tie or flagged score into a later announcement.
  env.DB.prepare(`UPDATE submissions SET announcement_checked = 1 WHERE id = ? AND review_status = 'accepted' AND ${guard.sql}`).bind(submissionId, ...guard.bindings)]
}

export function verificationStatement(env: Env, id: string, evidenceValidated: boolean): Statement[] {
  if (!announcementsEnabled(env)) return []
  return [env.DB.prepare(`UPDATE submissions SET announcement_verified = 1 WHERE id = ? AND ? = 1
    AND EXISTS(SELECT 1 FROM run_tickets t WHERE t.id = submissions.ticket_id AND t.player_id = submissions.player_id
      AND t.authorization_version = 1 AND t.anti_cheat_version = 1 AND t.claimed_at IS NOT NULL)`)
    .bind(id, evidenceValidated ? 1 : 0)]
}

interface Event {
  id: string
  submission_id: string
  source_env: string
  source_origin: string
  game_id: string
  difficulty_id: string
  scoring_version: number
  new_score: number
  previous_score: number
  created_at: number
  attempts: number
}
interface PublicPlayer { player_id: string; account_number: string; username: string; avatar_url: string | null; profile_suppressed: number; physics_version: string | null; current_physics_version: string | null }

export function announcementConfiguration(env: Env) {
  const status = { enabled: announcementsEnabled(env), webhookConfigured: !!env.DISCORD_RECORD_WEBHOOK_URL,
    expectedWebhookId: env.DISCORD_RECORD_WEBHOOK_ID ?? null, webhookId: null as string | null, issue: null as string | null }
  if (!status.enabled) return { ...status, issue: 'disabled' }
  if (!env.DISCORD_RECORD_WEBHOOK_URL) return { ...status, issue: 'missing-webhook-url' }
  if (!env.DISCORD_RECORD_WEBHOOK_ID) return { ...status, issue: 'missing-webhook-id' }
  try {
    const url = new URL(env.DISCORD_RECORD_WEBHOOK_URL)
    // Only the explicitly pinned incoming webhook; no redirects or arbitrary hosts.
    const match = /^\/api(?:\/v10)?\/webhooks\/(\d+)\/([A-Za-z0-9_-]+)$/.exec(url.pathname)
    status.webhookId = match?.[1] ?? null
    if (url.protocol !== 'https:') return { ...status, issue: 'webhook-requires-https' }
    if (!['discord.com', 'canary.discord.com'].includes(url.hostname)) return { ...status, issue: 'unsupported-webhook-host' }
    if (url.port || url.username || url.password) return { ...status, issue: 'invalid-webhook-authority' }
    if (!match) return { ...status, issue: 'invalid-webhook-path' }
    if (url.hash) return { ...status, issue: 'webhook-fragment-not-supported' }
    if (url.search) return { ...status, issue: 'webhook-query-not-supported' }
    if (match[1] !== env.DISCORD_RECORD_WEBHOOK_ID) return { ...status, issue: 'webhook-id-mismatch' }
    return status
  } catch { return { ...status, issue: 'invalid-webhook-url' } }
}

function webhookTarget(env: Env) {
  if (announcementConfiguration(env).issue) return null
  const url = new URL(env.DISCORD_RECORD_WEBHOOK_URL!)
  // Canary copies point at the same webhook. Use Discord's stable API hostname.
  url.hostname = 'discord.com'
  url.searchParams.set('wait', 'true')
  return url
}

export async function checkAnnouncementWebhook(env: Env, send: typeof fetch = fetch) {
  const target = webhookTarget(env)
  if (!target) return { httpStatus: null, incomingWebhook: false, idMatches: false }
  target.search = ''
  try {
    const response = await send(target, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(5000) })
    if (!response.ok) return { httpStatus: response.status, incomingWebhook: false, idMatches: false }
    const data = await response.json() as { id?: unknown; type?: unknown }
    // Discord's response can contain its token: return only the safe booleans.
    return { httpStatus: response.status, incomingWebhook: data.type === 1, idMatches: data.id === env.DISCORD_RECORD_WEBHOOK_ID }
  } catch { return { httpStatus: null, incomingWebhook: false, idMatches: false } }
}

function embed(event: Event, player: PublicPlayer, skillRank: number | null) {
  const metadata = onlineGames.find(game => game.metadata.id === event.game_id)!.metadata
  const difficulty = { normal: 'Normal', hard: 'Hard', pieman: 'Pieman' }[event.difficulty_id] ?? event.difficulty_id
  const board = new URLSearchParams({ gameId: event.game_id, difficultyId: event.difficulty_id, scoringVersion: String(event.scoring_version), period: 'all-time' })
  const format = (score: number) => score.toFixed(metadata.scorePrecision)
  const fields = [
    { name: 'Game/Difficulty.', value: `${metadata.name} · ${difficulty}` },
    { name: 'Player', value: `${player.profile_suppressed ? 'Player' : player.username}${skillRank === null ? '' : ` [#${skillRank}]`}` },
    { name: 'New score', value: format(event.new_score), inline: true },
    { name: 'Previous highest score', value: format(event.previous_score), inline: true },
    { name: 'Improvement', value: `+${format(event.new_score - event.previous_score)}`, inline: true },
  ]
  const profileHref = publicProfileHref(player.account_number)
  if (!player.profile_suppressed && profileHref) fields.push({ name: 'Public profile', value: `${event.source_origin}/${profileHref}` })
  return { allowed_mentions: { parse: [] }, embeds: [{
    title: 'New World Record! (˶✪⁭ᗜ✪˶)´ˎ-',
    url: `${event.source_origin}/#leaderboards?${board}`,
    fields,
    timestamp: new Date(event.created_at).toISOString(),
    ...(!player.profile_suppressed && player.avatar_url ? { thumbnail: { url: player.avatar_url } } : {}),
    footer: { text: `All-time - Scoring v${event.scoring_version}` },
  }] }
}

export function dispatchAnnouncements(env: Env, context?: ExecutionContext) {
  if (context && webhookTarget(env)) context.waitUntil(deliverAnnouncements(env).catch(() => {
    // Never log fetch errors: they can contain the secret URL.
    console.error('Discord record delivery deferred; inspect the D1 outbox')
  }))
}

// A sending event is NEVER automatically replayed: Discord has no documented
// webhook idempotency key. A crash/timeout may happen after it created the message.
// Explicit 429 rejections are safe to retry; unknown outcomes require inspection.
export async function deliverAnnouncements(env: Env, send: typeof fetch = fetch, clock = Date.now, timeoutMs = 5000) {
  const target = webhookTarget(env)
  if (!target) return
  const token = crypto.randomUUID()
  const startedAt = clock()
  const lease = await env.DB.prepare(`UPDATE discord_record_delivery SET claim_token = ?, claim_expires_at = ?
    WHERE id = 1 AND claim_expires_at <= ? AND next_attempt_at <= ? RETURNING id`)
    .bind(token, startedAt + 60000, startedAt, startedAt).first()
  if (!lease) return
  try {
    await env.DB.prepare("UPDATE discord_record_events SET state = 'uncertain', last_error = 'delivery-interrupted' WHERE state = 'sending' AND claim_expires_at <= ?").bind(clock()).run()
    for (let i = 0; i < 3 && clock() - startedAt < 20000; i++) {
      const event = await env.DB.prepare(`UPDATE discord_record_events SET state = 'sending', attempts = attempts + 1, claim_token = ?, claim_expires_at = ?
        WHERE id = (SELECT id FROM discord_record_events WHERE state = 'pending' AND next_attempt_at <= ? AND source_env = ? AND source_origin = ?
          ORDER BY sequence LIMIT 1) AND state = 'pending' RETURNING *`)
        .bind(token, clock() + 60000, clock(), env.APP_ENV, env.PUBLIC_ORIGIN).first<Event>()
      if (!event) break
      const player = await env.DB.prepare(`SELECT s.player_id, CAST(n.account_number AS TEXT) account_number, n.username, p.avatar_url, p.profile_suppressed,
          s.physics_version, c.physics_version AS current_physics_version FROM submissions s
        JOIN players p ON p.id = s.player_id JOIN player_profiles n ON n.player_id = p.id JOIN profile_scoring c ON c.game_id = s.game_id
        WHERE s.id = ? AND s.review_status = 'accepted' AND p.status = 'active' AND (s.announcement_verified = 1 OR s.physics_version IS NOT NULL)
          AND EXISTS(SELECT 1 FROM submission_period_keys k WHERE k.id = s.id AND k.period = 'all-time')
          AND s.impure = 0 AND s.run_flags = '[]' AND s.behavior_flags = '[]' AND s.moderation_flag IS NULL AND s.investigation_hold = 0
          AND c.scoring_version = s.scoring_version`).bind(event.submission_id).first<PublicPlayer>()
      const currentVersion = onlineGames.find(game => game.metadata.id === event.game_id)?.metadata.scoringVersion
      const physicsGame = physicsReplayGames.find(game => game.metadata.id === event.game_id)
      const currentPhysics = !physicsGame || player?.current_physics_version === await hash(physicsGame.currentVersion())
      if (!player || currentVersion !== event.scoring_version || !currentPhysics) {
        await env.DB.prepare("UPDATE discord_record_events SET state = 'cancelled', last_error = 'no-longer-eligible' WHERE id = ? AND claim_token = ?").bind(event.id, token).run()
        continue
      }
      const skillRank = (await skillRanks(env, [player.player_id])).get(player.player_id) ?? null
      let state = 'uncertain'
      let error = 'delivery-outcome-unknown'
      let messageId: string | null = null
      let retryAt = 0
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const response = await send(target, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(embed(event, player, skillRank)), signal: controller.signal, redirect: 'manual' })
        if (response.status === 429) {
          const data = await response.json().catch(() => ({})) as { retry_after?: unknown }
          const delays = [Number(response.headers.get('Retry-After')), Number(data.retry_after)].filter(value => Number.isFinite(value) && value > 0)
          const seconds = delays.length ? Math.max(...delays) : 30
          retryAt = clock() + Math.ceil(seconds * 1000) + 1000
          state = event.attempts < 8 ? 'pending' : 'failed'
          error = state === 'pending' ? 'rate-limited' : 'retry-limit'
        } else if (response.ok) {
          const data = await response.json() as { id?: unknown }
          if (typeof data.id === 'string' && /^\d+$/.test(data.id)) { state = 'sent'; error = ''; messageId = data.id }
          if (response.headers.get('X-RateLimit-Remaining') === '0') {
            const seconds = Number(response.headers.get('X-RateLimit-Reset-After'))
            if (Number.isFinite(seconds) && seconds > 0) retryAt = clock() + Math.ceil(seconds * 1000) + 1000
          }
        } else if (response.status >= 300 && response.status < 400) {
          state = 'failed'
          error = 'discord-redirect'
        } else if (response.status >= 400 && response.status < 500) {
          state = 'failed'
          error = `discord-${response.status}`
        } else {
          error = `discord-${response.status}-outcome-unknown`
        }
      } catch { /* An ambiguous POST must not create a duplicate on automatic retry. */ }
      finally { clearTimeout(timer) }
      await env.DB.batch([
        env.DB.prepare(`UPDATE discord_record_events SET state = ?, last_error = ?, message_id = ?, delivered_at = ?, next_attempt_at = ?
          WHERE id = ? AND claim_token = ? AND state = 'sending'`).bind(state, error || null, messageId, state === 'sent' ? clock() : null, retryAt, event.id, token),
        env.DB.prepare('UPDATE discord_record_delivery SET next_attempt_at = MAX(next_attempt_at, ?) WHERE id = 1 AND claim_token = ?').bind(retryAt, token),
      ])
      if (retryAt || state === 'failed' || state === 'uncertain') break
    }
  } finally {
    await env.DB.prepare('UPDATE discord_record_delivery SET claim_token = NULL, claim_expires_at = 0 WHERE id = 1 AND claim_token = ?').bind(token).run()
  }
}
