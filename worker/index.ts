import { validateRunEvidence } from './evidence.ts'
import { evidenceStatements } from './evidenceHistory.ts'
import type { Env, ExecutionContext } from './platform.ts'
import { announcementConfiguration, announcementStatements, checkAnnouncementWebhook, dispatchAnnouncements, deliverAnnouncements, verificationStatement } from './recordAnnouncements.ts'
import { completeOAuth, discordProvider, requireReauthentication, requireSession, session, startOAuth, type Provider, type Session } from './auth.ts'
import { assert, body, canonical, hash, HttpError, json, rateLimit, sameOrigin, setCookie } from './security.ts'
import { gameConfig, reviewStatus, submissionFlags, validateSubmission } from './games.ts'
import type { RunRecord } from '../src/types/records.ts'
import { leaderboard } from './leaderboards.ts'
import { gamePercentiles } from './percentiles.ts'
import { librarySummary } from './library.ts'
import { activity } from './activity.ts'
import { flagsClearedSql, flagStateActions } from './moderationFlags.ts'
import { onlineGames } from './games.ts'
import { defaultModerationReason, moderatorWriteGuard } from './moderators.ts'
import { AUTHORIZATION_READY_MS, AUTHORIZATION_VERSION, RUN_COMPLETION_MS } from '../src/data/rankedAuthorization.ts'
import { minimumRunDuration } from './runDuration.ts'
import { physicsReplayBoard, physicsReplayDetail, prunePhysicsReplays, submitPhysicsReplay, validatePhysicsReplay } from './physicsReplays.ts'
import { findModerationReplay, moderateReplay } from './replayModeration.ts'
import { changeUsername, playerRankings, profile as playerProfile, profileByNumber, pruneDetails, searchPlayers } from './profiles.ts'

interface Receipt { id: string; review_status: string; accepted_at: number; payload_hash: string; ticket_id: string; client_run_id: string }
function receipt(row: Receipt) { return { submissionId: row.id, status: row.review_status, acceptedAt: new Date(row.accepted_at).toISOString() } }
function writable(current: Session | null, request: Request) {
  requireSession(current)
  assert(request.headers.get('X-CSRF-Token') === current.csrf_token, 403, 'Invalid request token')
}

export function createWorker(providers?: Record<string, Provider>) {
  return {
    async fetch(request: Request, env: Env, context?: ExecutionContext): Promise<Response> {
      const url = new URL(request.url)
      if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/auth/')) {
        return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 })
      }
      try {
        assert(env.APP_ENV !== 'preview' && env.DB, 503, 'Service unavailable. Local play and records remain available.')
        const origin = new URL(env.PUBLIC_ORIGIN)
        assert(origin.origin === env.PUBLIC_ORIGIN && (origin.protocol === 'https:' || (env.LOCAL_DEVELOPMENT === 'true' && origin.hostname === 'localhost')), 503, 'Server origin is not configured')
        if (env.LOCAL_DEVELOPMENT !== 'true') assert(url.origin === env.PUBLIC_ORIGIN, 403, 'Request host is not allowed')
        const now = Date.now()
        const current = await session(request, env, now)
        if (!['GET', 'HEAD'].includes(request.method)) sameOrigin(request, env)
        const authPath = /^\/auth\/([a-z][a-z0-9-]{0,30})\/(start|callback)$/.exec(url.pathname)
        if (authPath) {
          const providerKey = authPath[1]
          assert(providerKey === 'discord' || providers?.[providerKey], 404, 'Provider unavailable')
          const key = current?.player_id ?? await hash(request.headers.get('CF-Connecting-IP') ?? 'local')
          if (env.AUTH_LIMIT) assert((await env.AUTH_LIMIT.limit({ key })).success, 429, 'Too many authorization requests')
          await rateLimit(env, `auth:${key}`, 10, now)
          const provider = providers?.[providerKey] ?? discordProvider(env)
          if (authPath[2] === 'callback') {
            assert(request.method === 'GET', 405, 'Method not allowed')
            return await completeOAuth(request, env, providerKey, provider, current, now)
          }
          assert(request.method === 'POST', 405, 'Method not allowed')
          const input = await body(request)
          if (input.purpose !== 'login') writable(current, request)
          return await startOAuth(env, providerKey, provider, current, input.purpose, now)
        }
        if (request.method === 'GET') {
          const readKey = current?.player_id ?? await hash(request.headers.get('CF-Connecting-IP') ?? 'local')
          if (env.READ_LIMIT) assert((await env.READ_LIMIT.limit({ key: readKey })).success, 429, 'Too many reads')
          await rateLimit(env, `read:${readKey}`, 180, now)
          if (url.pathname.startsWith('/api/v1/admin/')) {
            requireSession(current)
            assert(current.moderator && current.status === 'active', 403, 'Moderator access required')
          }
          if (url.pathname === '/api/v1/me') {
            const identities = current ? (await env.DB.prepare('SELECT provider_key AS provider FROM player_identities WHERE player_id = ?').bind(current.player_id).all()).results : []
            return json({ player: current ? { ...await playerProfile(env, current.player_id, true), moderator: !!current.moderator } : null,
              csrfToken: current?.csrf_token ?? null, identities, moderationDefaultReason: defaultModerationReason(current, env), submissionsEnabled: env.SUBMISSIONS_ENABLED === 'true', discordConfigured: !!(providers?.discord || (env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET)) })
          }
          if (url.pathname === '/api/v1/physics-replays') return json(await physicsReplayBoard(env, url.searchParams.get('difficulty') ?? 'normal', now, url.searchParams.get('gameId') ?? undefined))
          const physicsReplay = /^\/api\/v1\/physics-replays\/([a-f0-9-]{36})$/.exec(url.pathname)
          if (physicsReplay) return json(await physicsReplayDetail(env, physicsReplay[1], now))
          if (url.pathname === '/api/v1/leaderboards') return json(await leaderboard(env, url, now, current?.player_id, !!current?.moderator && current.status === 'active'))
          if (url.pathname === '/api/v1/game-percentiles') return json(await gamePercentiles(env, url))
          if (url.pathname === '/api/v1/library') return json(await librarySummary(env, url, current?.player_id ?? null))
          if (url.pathname === '/api/v1/recent-runs' || url.pathname === '/api/v1/activity') return json(await activity(env))
          if (url.pathname === '/api/v1/player-rankings') return json(await playerRankings(env, url, current?.player_id))
          if (url.pathname === '/api/v1/players') return json(await searchPlayers(env, url.searchParams.get('query') ?? '', url.searchParams.get('exact') === 'true'))
          const numberedProfile = /^\/api\/v1\/players\/user\/([^/]+)$/.exec(url.pathname)
          if (numberedProfile) return json(await profileByNumber(env, numberedProfile[1]))
          const profile = /^\/api\/v1\/players\/([a-f0-9-]{36})$/.exec(url.pathname)
          if (profile) {
            return json(await playerProfile(env, profile[1]))
          }
          if (url.pathname === '/api/v1/admin/submissions') {
            requireSession(current)
            assert(current.moderator && current.status === 'active', 403, 'Moderator access required')
            const submissionId = (url.searchParams.get('submissionId') ?? '').trim().toLowerCase()
            assert(!submissionId || /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(submissionId), 400, 'Enter a complete submission or replay ID')
            const status = url.searchParams.get('status') ?? 'pending-review'
            assert(['all', 'pending-review', 'accepted', 'rejected', 'hidden'].includes(status), 400, 'Invalid review status')
            const offset = Number(url.searchParams.get('cursor') ?? 0)
            const flagged = url.searchParams.get('flagged') === 'true'
            const flag = url.searchParams.get('flag') ?? (flagged ? 'any' : 'all')
            assert(['all', 'any', 'impure', 'suspicious', 'likely-cheated'].includes(flag), 400, 'Invalid flag')
            const gameId = url.searchParams.get('gameId') ?? ''
            assert(!gameId || onlineGames.some(game => game.metadata.id === gameId), 400, 'Invalid game')
            assert(Number.isSafeInteger(offset) && offset >= 0 && offset <= 10000, 400, 'Invalid cursor')
            const flagFilter = flag === 'all' ? '1' : `${flagsClearedSql} = 0 AND ${flag === 'any'
              ? "(s.run_flags != '[]' OR s.behavior_flags != '[]' OR s.impure = 1 OR s.moderation_flag IS NOT NULL)"
              : flag === 'impure' ? "(s.impure = 1 OR EXISTS(SELECT 1 FROM json_each(s.run_flags) WHERE value = 'impure'))"
                : '(EXISTS(SELECT 1 FROM json_each(s.run_flags) WHERE value = ?) OR EXISTS(SELECT 1 FROM json_each(s.behavior_flags) WHERE value = ?))'} `
            const rows = await env.DB.prepare(`SELECT s.*, CAST(n.account_number AS TEXT) account_number, n.username AS display_name, ev.position_error AS evidence_position_error, ev.perfect AS evidence_perfect, ${flagsClearedSql} AS flags_cleared
              FROM submissions s JOIN player_profiles n ON n.player_id = s.player_id LEFT JOIN run_evidence ev ON ev.submission_id = s.id
              WHERE ${submissionId ? 's.id = ?' : `(? = 'all' OR s.review_status = ?) AND (? = '' OR s.game_id = ?) AND (${flagFilter})`}
              ORDER BY s.accepted_at DESC, s.id DESC LIMIT 51 OFFSET ?`)
              .bind(...(submissionId ? [submissionId, 0] : [status, status, gameId, gameId, ...(['suspicious', 'likely-cheated'].includes(flag) ? [flag, flag] : []), offset])).all()
            const replay = submissionId ? await findModerationReplay(env, submissionId, now) : null
            return json({ submissions: rows.results.slice(0, 50).map(row => ({ ...row, original_run_flags: row.run_flags, run_flags: JSON.stringify([...new Set([...JSON.parse(String(row.run_flags)), ...JSON.parse(String(row.behavior_flags))])]) })), replays: replay ? [replay] : [], nextCursor: rows.results.length > 50 ? String(offset + 50) : null })
          }
          if (url.pathname === '/api/v1/admin/run-attempts') {
            requireSession(current)
            assert(current.moderator && current.status === 'active', 403, 'Moderator access required')
            const rows = await env.DB.prepare("SELECT a.id, a.target_player_id, n.username AS display_name, a.reason, a.created_at FROM moderation_actions a LEFT JOIN player_profiles n ON n.player_id = a.target_player_id WHERE a.action = 'likely-cheated-attempt' ORDER BY a.created_at DESC, a.id DESC LIMIT 50").all()
            return json({ attempts: rows.results })
          }
          if (url.pathname === '/api/v1/admin/record-announcements') return json({ ...announcementConfiguration(env),
            ...(url.searchParams.get('check') === 'true' ? { webhookCheck: await checkAnnouncementWebhook(env) } : {}) })
          throw new HttpError(404, 'Endpoint unavailable')
        }
        writable(current, request)
        requireSession(current)
        if (url.pathname === '/api/v1/physics-replays' && request.method === 'POST') {
          const result = await submitPhysicsReplay(env, current, await body(request), now)
          dispatchAnnouncements(env, context)
          return json(result)
        }
        const physicsValidation = /^\/api\/v1\/physics-replays\/([a-f0-9-]{36})\/validation$/.exec(url.pathname)
        if (physicsValidation && request.method === 'POST') return json(await validatePhysicsReplay(env, current, physicsValidation[1], await body(request), now))
        if (url.pathname === '/api/v1/logout' && request.method === 'POST') {
          await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(current.token_hash).run()
          const response = json({ signedOut: true })
          response.headers.append('Set-Cookie', setCookie(env, 'session', '', 0))
          return response
        }
        if (url.pathname === '/api/v1/me' && request.method === 'DELETE') {
          requireReauthentication(current)
          const input = await body(request)
          assert(input.confirm === 'delete-account', 400, 'Confirm account deletion')
          await env.DB.batch([
            env.DB.prepare('INSERT INTO deletion_receipts(player_id, deleted_at, expires_at) VALUES (?, ?, ?)').bind(current.player_id, now, now + 31 * 86400000),
            env.DB.prepare('DELETE FROM rate_counters WHERE bucket_key IN (?, ?, ?, ?, ?, ?, ?)').bind(`runs:${current.player_id}`, `claims:${current.player_id}`, `submit:${current.player_id}`, `auth:${current.player_id}`, `read:${current.player_id}`, `username:${current.player_id}`, `moderate:${current.player_id}`),
            env.DB.prepare('DELETE FROM moderation_actions WHERE actor_id = ?').bind(current.player_id),
            env.DB.prepare('DELETE FROM players WHERE id = ?').bind(current.player_id),
          ])
          const response = json({ deleted: true })
          response.headers.append('Set-Cookie', setCookie(env, 'session', '', 0))
          return response
        }
        if (url.pathname === '/api/v1/me/settings' && request.method === 'PATCH') {
          const input = await body(request)
          assert(typeof input.automaticSubmissionEnabled === 'boolean', 400, 'Expected submission setting')
          await env.DB.prepare('UPDATE players SET automatic_submission = ?, updated_at = ? WHERE id = ?').bind(input.automaticSubmissionEnabled ? 1 : 0, now, current.player_id).run()
          if (!input.automaticSubmissionEnabled) await env.DB.prepare('DELETE FROM run_tickets WHERE player_id = ?').bind(current.player_id).run()
          return json({ automaticSubmissionEnabled: input.automaticSubmissionEnabled })
        }
        if (url.pathname === '/api/v1/me/username' && request.method === 'PATCH') {
          assert(current.status === 'active', 403, 'Account is suspended')
          const input = await body(request)
          return json(await changeUsername(env, current.player_id, input.username, now))
        }
        if (url.pathname === '/api/v1/me/identities' && request.method === 'DELETE') {
          requireReauthentication(current)
          const input = await body(request)
          assert(typeof input.provider === 'string', 400, 'Expected provider')
          const deleted = await env.DB.prepare(`DELETE FROM player_identities WHERE player_id = ? AND provider_key = ?
            AND (SELECT COUNT(*) FROM player_identities WHERE player_id = ?) > 1 RETURNING id`)
            .bind(current.player_id, input.provider, current.player_id).first()
          assert(deleted, 409, 'Keep at least one linked login identity')
          return json({ unlinked: true })
        }
        if (url.pathname.startsWith('/api/v1/admin/') && request.method === 'POST') {
          assert(current.moderator && current.status === 'active', 403, 'Moderator access required')
          requireReauthentication(current)
          await rateLimit(env, `moderate:${current.player_id}`, 60, now)
          const input = await body(request)
          const reason = input.reason === undefined || typeof input.reason === 'string' && !input.reason.trim()
            ? defaultModerationReason(current, env) ?? '' : input.reason
          assert(typeof reason === 'string' && reason.trim().length > 0 && reason.length <= 300, 400, 'A short moderation reason is required')
          const target = String(input.id ?? '')
          const action = String(input.action ?? '')
          if (url.pathname === '/api/v1/admin/physics-replays') return json(await moderateReplay(env, current, input, reason.trim(), now))
          if (url.pathname === '/api/v1/admin/submissions') {
            if (action === 'delete-score') assert(input.confirm === 'delete-score', 400, 'Confirm score deletion')
            const statuses: Record<string, string> = { approve: 'accepted', reject: 'rejected', 'delete-score': 'rejected', hide: 'hidden', reinstate: 'accepted' }
            const status = Object.hasOwn(statuses, action) ? statuses[action] : undefined
            const hold = action === 'hold-details' || action === 'release-details'
            const flags = action === 'mark-clean' || action === 'restore-flags'
            assert(status || hold || flags, 400, 'Invalid moderation action')
            const targetPlayer = await env.DB.prepare('SELECT player_id FROM submissions WHERE id = ?').bind(target).first<{ player_id: string }>()
            assert(targetPlayer, 404, 'Submission unavailable')
            const writtenAt = Date.now()
            const guard = moderatorWriteGuard(current, env, writtenAt)
            const audit = env.DB.prepare(`INSERT INTO moderation_actions(id, actor_id, target_player_id, submission_id, action, reason, created_at)
              SELECT ?, ?, s.player_id, s.id, ?, ?, ? FROM submissions s WHERE s.id = ? AND ${guard.sql}`)
              .bind(crypto.randomUUID(), current.player_id, action, reason.trim(), writtenAt, target, ...guard.bindings)
            const statements = [audit]
            if (flags) statements.push(env.DB.prepare(`INSERT INTO moderation_actions(id, actor_id, target_player_id, submission_id, action, reason, created_at)
              SELECT ?, NULL, s.player_id, s.id, ?, 'Tag display state', MAX(?, COALESCE((SELECT MAX(a.created_at) + 1
                FROM moderation_actions a WHERE a.submission_id = s.id AND a.action IN (${flagStateActions})), ?))
              FROM submissions s WHERE s.id = ? AND ${guard.sql}`)
              .bind(crypto.randomUUID(), action === 'mark-clean' ? 'clear-tags-state' : 'restore-tags-state', writtenAt, writtenAt, target, ...guard.bindings))
            if (!flags) statements.push(env.DB.prepare(`UPDATE submissions SET ${hold ? 'investigation_hold' : 'review_status'} = ? WHERE id = ? AND ${guard.sql}`)
              .bind(hold ? (action === 'hold-details' ? 1 : 0) : status, target, ...guard.bindings))
            if (status === 'accepted') statements.push(...announcementStatements(env, target, writtenAt, guard))
            const [recorded] = await env.DB.batch(statements) as { meta: { changes: number } }[]
            assert(recorded.meta.changes === 1, 403, 'Moderator authorization changed. Reauthenticate and refresh.')
          } else if (url.pathname === '/api/v1/admin/players') {
            assert(['suspend', 'reinstate', 'suppress-profile', 'restore-profile'].includes(action) && target !== current.player_id, 400, 'Invalid player action')
            const targetPlayer = await env.DB.prepare('SELECT id FROM players WHERE id = ?').bind(target).first()
            assert(targetPlayer, 404, 'Player unavailable')
            const column = action.includes('profile') ? 'profile_suppressed' : 'status'
            const value = action === 'suspend' ? 'suspended' : action === 'reinstate' ? 'active' : action === 'suppress-profile' ? 1 : 0
            const writtenAt = Date.now()
            const guard = moderatorWriteGuard(current, env, writtenAt)
            const [recorded] = await env.DB.batch([
              env.DB.prepare(`INSERT INTO moderation_actions(id, actor_id, target_player_id, action, reason, created_at)
                SELECT ?, ?, p.id, ?, ?, ? FROM players p WHERE p.id = ? AND ${guard.sql}`)
                .bind(crypto.randomUUID(), current.player_id, action, reason.trim(), writtenAt, target, ...guard.bindings),
              env.DB.prepare(`UPDATE players SET ${column} = ? WHERE id = ? AND ${guard.sql}`).bind(value, target, ...guard.bindings),
              env.DB.prepare(`DELETE FROM sessions WHERE player_id = ? AND ? = ? AND ${guard.sql}`).bind(target, action, 'suspend', ...guard.bindings),
            ]) as { meta: { changes: number } }[]
            assert(recorded.meta.changes === 1, 403, 'Moderator authorization changed. Reauthenticate and refresh.')
          } else throw new HttpError(404, 'Endpoint unavailable')
          dispatchAnnouncements(env, context)
          return json({ updated: true })
        }
        assert(current.status === 'active', 403, 'Account is suspended')
        assert(env.SUBMISSIONS_ENABLED === 'true', 503, 'Online submissions are unavailable')
        if (url.pathname === '/api/v1/runs' && request.method === 'POST') {
          assert(current.automatic_submission, 403, 'Automatic submission is disabled')
          await rateLimit(env, `runs:${current.player_id}`, 30, now)
          const input = await body(request)
          assert(input.authorizationVersion === AUTHORIZATION_VERSION && input.antiCheatVersion === 1, 409, 'Refresh the site to prepare ranked authorizations. Local play remains available.')
          gameConfig(input.gameId, input.difficultyId, input.scoringVersion, true)
          const id = crypto.randomUUID()
          const issuedAt = Date.now()
          const expires = issuedAt + RUN_COMPLETION_MS
          await env.DB.prepare(`INSERT INTO run_tickets(id, player_id, session_hash, game_id, difficulty_id, scoring_version, issued_at, expires_at, authorization_version, anti_cheat_version)
            SELECT ?, p.id, s.token_hash, ?, ?, ?, ?, ?, ?, 1 FROM players p JOIN sessions s ON s.player_id = p.id
            WHERE p.id = ? AND s.token_hash = ? AND s.expires_at > ? AND s.last_active_at > ? AND p.status = 'active' AND p.automatic_submission = 1`)
            .bind(id, input.gameId, input.difficultyId, input.scoringVersion, issuedAt, expires, AUTHORIZATION_VERSION, current.player_id, current.token_hash, issuedAt, issuedAt - 86400000).run()
          const issued = await env.DB.prepare('SELECT id FROM run_tickets WHERE id = ?').bind(id).first()
          assert(issued, 403, 'Account settings changed')
          return json({ ticketId: id, expiresAt: expires, authorizationVersion: AUTHORIZATION_VERSION, antiCheatVersion: 1, readyForMs: Math.max(0, issuedAt + AUTHORIZATION_READY_MS - Date.now()) }, 201)
        }
        if (url.pathname === '/api/v1/runs/claim' && request.method === 'POST') {
          assert(current.automatic_submission, 403, 'Automatic submission is disabled')
          await rateLimit(env, `claims:${current.player_id}`, 30, now)
          const input = await body(request)
          assert(typeof input.ticketId === 'string' && input.ticketId.length <= 80, 400, 'Missing run ticket')
          const claimedAt = Date.now()
          // A repeat notification cannot extend the ready window or reset age.
          // This timestamp is receipt of a background notification, not Play.
          const claimed = await env.DB.prepare(`UPDATE run_tickets SET claimed_at = COALESCE(claimed_at, ?)
            WHERE id = ? AND player_id = ? AND session_hash = ? AND authorization_version = ? AND expires_at > ?
              AND (claimed_at IS NOT NULL OR issued_at + ? > ?)
              AND EXISTS (SELECT 1 FROM sessions s JOIN players p ON p.id = s.player_id WHERE s.token_hash = run_tickets.session_hash
                AND s.expires_at > ? AND s.last_active_at > ? AND p.status = 'active' AND p.automatic_submission = 1)
            RETURNING claimed_at`)
            .bind(claimedAt, input.ticketId, current.player_id, current.token_hash, AUTHORIZATION_VERSION, claimedAt, AUTHORIZATION_READY_MS, claimedAt,
              claimedAt, claimedAt - 86400000).first<{ claimed_at: number }>()
          assert(claimed, 409, 'Ranked authorization expired or is no longer eligible. Local play remains available.')
          return json({ ticketId: input.ticketId, claimedAt: claimed.claimed_at })
        }
        if (url.pathname === '/api/v1/submissions' && request.method === 'POST') {
          await rateLimit(env, `submit:${current.player_id}`, 30, now)
          const input = await body(request)
          assert(typeof input.ticketId === 'string' && input.ticketId.length <= 80, 400, 'Missing run ticket')
          const attempt = input.record as RunRecord | null
          if (attempt && typeof attempt.score === 'number' && Number.isFinite(attempt.score)) {
            const config = gameConfig(attempt.gameId, attempt.difficultyId, attempt.scoringVersion)
            const maximum = attempt.scoringVersion === config.metadata.scoringVersion ? config.maxPoints?.[['normal', 'hard', 'pieman'].indexOf(attempt.difficultyId)] : undefined
            if (attempt.score < 0 || (maximum !== undefined && attempt.score > maximum)) {
              const flags = submissionFlags(attempt)
              const reason = canonical({ ticketId: input.ticketId, gameId: attempt.gameId, difficultyId: attempt.difficultyId, score: attempt.score, flags })
              const id = await hash(`${current.player_id}:${reason}`)
              await env.DB.prepare(`INSERT OR IGNORE INTO moderation_actions(id, target_player_id, action, reason, created_at)
                SELECT ?, t.player_id, 'likely-cheated-attempt', ?, ? FROM run_tickets t JOIN players p ON p.id = t.player_id JOIN sessions s ON s.token_hash = t.session_hash
                WHERE t.id = ? AND t.player_id = ? AND t.session_hash = ? AND t.game_id = ? AND t.difficulty_id = ? AND t.scoring_version = ?
                  AND t.expires_at > ? AND s.expires_at > ? AND s.last_active_at > ? AND p.status = 'active' AND p.automatic_submission = 1
                  AND NOT EXISTS (SELECT 1 FROM submissions WHERE ticket_id = t.id)`)
                .bind(id, reason, now, input.ticketId, current.player_id, current.token_hash, attempt.gameId, attempt.difficultyId, attempt.scoringVersion, now, now, now - 86400000).run()
              throw new HttpError(400, 'Likely Cheated: score outside game bounds. This attempt was rejected.')
            }
          }
          const record = validateSubmission(input.record)
          const recordJson = canonical(record)
          const payloadHash = await hash(recordJson)
          const lookup = () => env.DB.prepare('SELECT * FROM submissions WHERE player_id = ? AND (ticket_id = ? OR client_run_id = ?)')
            .bind(current.player_id, input.ticketId, record.runId).first<Receipt>()
          const replay = await lookup()
          if (replay) {
            assert(replay.payload_hash === payloadHash && replay.ticket_id === input.ticketId && replay.client_run_id === record.runId, 409, 'Ticket or run was submitted with a different result')
            return json(receipt(replay))
          }
          const id = crypto.randomUUID()
          const acceptedAt = Date.now()
          const minimumMs = minimumRunDuration(record)
          const ticket = await env.DB.prepare(`SELECT issued_at, authorization_version, claimed_at, anti_cheat_version FROM run_tickets
            WHERE id = ? AND player_id = ? AND session_hash = ? AND game_id = ? AND difficulty_id = ? AND scoring_version = ? AND expires_at > ?`)
            .bind(input.ticketId, current.player_id, current.token_hash, record.gameId, record.difficultyId, record.scoringVersion, acceptedAt)
            .first<{ issued_at: number; authorization_version: number; claimed_at: number | null; anti_cheat_version: number }>()
          if (ticket?.authorization_version === AUTHORIZATION_VERSION) {
            assert(ticket.claimed_at !== null, 409, 'Ranked authorization was not claimed')
            assert(acceptedAt - ticket.issued_at >= minimumMs, 400, 'Run submitted before its minimum possible duration. This attempt was rejected.')
          }
          // Existing receipts above remain retryable with their original evidence shape.
          if (ticket?.anti_cheat_version === 1) validateRunEvidence(record, true)
          const status = reviewStatus(record)
          try {
            const insert = env.DB.prepare(`INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at,
              record_json, payload_hash, impure, review_status, moderation_flag, run_flags)
              SELECT ?, t.id, t.player_id, ?, t.game_id, t.difficulty_id, t.scoring_version, ?, ?, ?, ?, ?, ?, ?, ?
              FROM run_tickets t JOIN players p ON p.id = t.player_id JOIN sessions s ON s.token_hash = t.session_hash
              WHERE t.id = ? AND t.player_id = ? AND t.session_hash = ? AND t.game_id = ? AND t.difficulty_id = ? AND t.scoring_version = ?
                AND t.expires_at > ? AND s.expires_at > ? AND s.last_active_at > ? AND p.status = 'active' AND p.automatic_submission = 1
                AND (t.authorization_version = 0 OR (t.claimed_at IS NOT NULL AND ? - t.issued_at >= ?))
                AND (t.anti_cheat_version = 0 OR ? = 1)`)
              .bind(id, record.runId, record.score, acceptedAt, recordJson, payloadHash, record.impure ? 1 : 0, status, null, JSON.stringify(submissionFlags(record)),
                input.ticketId, current.player_id, current.token_hash, record.gameId, record.difficultyId, record.scoringVersion, acceptedAt, acceptedAt, acceptedAt - 86400000, acceptedAt, minimumMs, record.antiCheatVersion ?? 0)
            await env.DB.batch([insert, ...await evidenceStatements(env, id, current.player_id, record),
              ...verificationStatement(env, id, ticket?.anti_cheat_version === 1 && record.antiCheatVersion === 1),
              ...announcementStatements(env, id, acceptedAt)])
          } catch {
            const duplicate = await lookup()
            assert(duplicate, 503, 'Submission could not be saved. Retry this run.')
          }
          const saved = await lookup()
          assert(saved, 409, 'Ticket expired or is no longer eligible')
          assert(saved.payload_hash === payloadHash && saved.ticket_id === input.ticketId && saved.client_run_id === record.runId, 409, 'Ticket or run was submitted with a different result')
          dispatchAnnouncements(env, context)
          return json(receipt(saved), saved.id === id ? 201 : 200)
        }
        throw new HttpError(404, 'Endpoint unavailable')
      } catch (error) {
        const status = error instanceof HttpError ? error.status : 503
        const response = json({ error: error instanceof HttpError ? error.message : 'Service unavailable. Local play and records remain available.' }, status)
        response.headers.set('Referrer-Policy', 'no-referrer')
        if (status === 429) response.headers.set('Retry-After', '60')
        return response
      }
    },
    async scheduled(_controller: unknown, env: Env) {
      if (env.APP_ENV === 'preview' || !env.DB) return
      const now = Date.now()
      await env.DB.batch([
        env.DB.prepare('DELETE FROM oauth_transactions WHERE expires_at <= ?').bind(now),
        env.DB.prepare('DELETE FROM run_tickets WHERE expires_at <= ?').bind(now),
        env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ? OR last_active_at <= ?').bind(now, now - 86400000),
        env.DB.prepare('DELETE FROM rate_counters WHERE window_start < ?').bind(now - 3600000),
        env.DB.prepare('DELETE FROM deletion_receipts WHERE expires_at <= ?').bind(now),
      ])
      await pruneDetails(env, now)
      await prunePhysicsReplays(env, now)
      await deliverAnnouncements(env)
    },
  }
}

export default createWorker()
