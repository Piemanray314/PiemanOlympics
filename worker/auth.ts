import type { Env } from './platform.ts'
import { moderatorForAccount } from './moderators.ts'
import { tabAuthenticationProof, verifyTabAuthentication } from './tabAuthentication.ts'
import { assert, cookie, cookieName, hash, HttpError, json, randomToken, setCookie } from './security.ts'

export interface Identity { subject: string; displayName: string; avatarUrl: string | null; username?: string }
export interface Provider {
  authorizationUrl(state: string, callback: string): string
  identify(code: string, callback: string): Promise<Identity>
}
export function discordProvider(env: Env): Provider {
  assert(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET, 503, 'Discord login is not configured')
  const clientId = env.DISCORD_CLIENT_ID
  const secret = env.DISCORD_CLIENT_SECRET
  return {
    authorizationUrl(state, callback) {
      const query = new URLSearchParams({ client_id: clientId, redirect_uri: callback, response_type: 'code', scope: 'identify', state, prompt: 'consent' })
      return `https://discord.com/oauth2/authorize?${query}`
    },
    async identify(code, callback) {
      const response = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST', signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId, client_secret: secret, grant_type: 'authorization_code', code, redirect_uri: callback }),
      })
      assert(response.ok, 502, 'Discord authorization could not be completed')
      const token = await response.json() as { access_token?: string; token_type?: string; scope?: string }
      assert(token.access_token && token.token_type?.toLowerCase() === 'bearer' && token.scope?.split(' ').includes('identify'), 502, 'Discord returned an invalid authorization')
      const userResponse = await fetch('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(10000),
      })
      assert(userResponse.ok, 502, 'Discord identity could not be retrieved')
      const user = await userResponse.json() as { id?: string; username?: string; global_name?: string; avatar?: string }
      assert(user.id && /^\d{1,30}$/.test(user.id) && typeof user.username === 'string', 502, 'Discord returned an invalid identity')
      return {
        subject: user.id,
        username: user.username,
        displayName: (user.global_name || user.username).slice(0, 80),
        avatarUrl: user.avatar && /^[a-f0-9_]{1,80}$/.test(user.avatar) ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128` : null,
      }
    },
  }
}
export interface Session {
  token_hash: string
  player_id: string
  csrf_token: string
  authenticated_at: number
  reauthenticated: boolean
  display_name: string
  avatar_url: string | null
  status: string
  automatic_submission: number
  moderator: number
}
export async function session(request: Request, env: Env, now: number) {
  const token = cookie(request, cookieName(env))
  if (!/^[a-f0-9]{64}$/.test(token)) return null
  const tokenHash = await hash(token)
  const row = await env.DB.prepare(`SELECT s.*, p.display_name, p.avatar_url, p.status, p.automatic_submission,
    i.provider_subject AS discord_subject
    FROM sessions s JOIN players p ON p.id = s.player_id
    LEFT JOIN player_identities i ON i.player_id = p.id AND i.provider_key = 'discord'
    WHERE s.token_hash = ? AND s.expires_at > ? AND s.last_active_at > ?`).bind(tokenHash, now, now - 86400000).first<Session & { discord_subject: string | null }>()
  if (row) row.moderator = moderatorForAccount(row.player_id, row.discord_subject, env) ? 1 : 0
  if (row) row.reauthenticated = await verifyTabAuthentication(request.headers.get('X-Reauthentication-Token') ?? '', tokenHash, row.authenticated_at)
  if (row) await env.DB.prepare('UPDATE sessions SET last_active_at = ? WHERE token_hash = ? AND last_active_at < ?').bind(now, tokenHash, now - 300000).run()
  return row
}
export function requireSession(value: Session | null): asserts value is Session {
  assert(value, 401, 'Sign in to continue')
}
export function requireReauthentication(value: Session) {
  assert(value.reauthenticated, 403, 'Reauthenticate with Discord in this tab before continuing')
}
export async function startOAuth(env: Env, providerKey: string, provider: Provider, current: Session | null, purpose: unknown, now: number) {
  assert(['login', 'link', 'reauth'].includes(String(purpose)), 400, 'Invalid authorization purpose')
  if (purpose !== 'login') {
    requireSession(current)
    if (purpose === 'link') requireReauthentication(current)
  }
  const state = randomToken()
  const browser = randomToken()
  await env.DB.prepare(`INSERT INTO oauth_transactions(state_hash, browser_hash, provider_key, purpose, player_id, session_hash, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(await hash(state), await hash(browser), providerKey, purpose,
    purpose === 'login' ? null : current!.player_id, purpose === 'login' ? null : current!.token_hash, now + 600000).run()
  const result = json({ url: provider.authorizationUrl(state, `${env.PUBLIC_ORIGIN}/auth/${providerKey}/callback`) })
  result.headers.append('Set-Cookie', setCookie(env, 'oauth', browser, 600))
  return result
}
export async function completeOAuth(request: Request, env: Env, providerKey: string, provider: Provider, current: Session | null, now: number) {
  const url = new URL(request.url)
  const state = url.searchParams.get('state') ?? ''
  const browser = cookie(request, cookieName(env, 'oauth'))
  assert(/^[a-f0-9]{64}$/.test(state) && /^[a-f0-9]{64}$/.test(browser), 400, 'Invalid authorization transaction')
  const transaction = await env.DB.prepare(`DELETE FROM oauth_transactions WHERE state_hash = ? AND browser_hash = ? AND provider_key = ?
    AND expires_at > ? RETURNING *`).bind(await hash(state), await hash(browser), providerKey, now)
    .first<{ purpose: string; player_id: string | null; session_hash: string | null }>()
  assert(transaction, 400, 'Authorization expired or already used')
  if (transaction.purpose !== 'login') {
    requireSession(current)
    assert(current.player_id === transaction.player_id && current.token_hash === transaction.session_hash, 403, 'Authorization session changed')
  }
  const code = url.searchParams.get('code')
  assert(code && code.length <= 2048 && !url.searchParams.has('error'), 400, 'Authorization was not completed')
  const identity = await provider.identify(code, `${env.PUBLIC_ORIGIN}/auth/${providerKey}/callback`)
  const lookup = () => env.DB.prepare('SELECT player_id FROM player_identities WHERE provider_key = ? AND provider_subject = ?')
    .bind(providerKey, identity.subject).first<{ player_id: string }>()
  let existing = await lookup()
  let playerId = existing?.player_id
  if (transaction.purpose === 'reauth') {
    assert(playerId === transaction.player_id, 403, 'Reauthenticate with an identity linked to this player')
  } else if (transaction.purpose === 'link') {
    assert(!existing || playerId === transaction.player_id, 409, 'This identity belongs to another player')
    if (!existing) {
      try {
        await env.DB.prepare('INSERT INTO player_identities(id, player_id, provider_key, provider_subject, linked_at) VALUES (?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), transaction.player_id, providerKey, identity.subject, now).run()
      } catch { throw new HttpError(409, 'This provider or identity is already linked') }
    }
    playerId = transaction.player_id!
  } else if (!existing) {
    playerId = crypto.randomUUID()
    try {
      await env.DB.batch([
        env.DB.prepare('INSERT INTO players(id, display_name, avatar_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
          .bind(playerId, identity.displayName, identity.avatarUrl, now, now),
        env.DB.prepare('INSERT INTO player_identities(id, player_id, provider_key, provider_subject, linked_at) VALUES (?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), playerId, providerKey, identity.subject, now),
      ])
    } catch {
      existing = await lookup()
      assert(existing, 503, 'Player could not be created. Try signing in again.')
      playerId = existing.player_id
    }
  }
  assert(playerId, 500, 'Player unavailable')
  const discord = await env.DB.prepare("SELECT provider_subject FROM player_identities WHERE player_id = ? AND provider_key = 'discord'")
    .bind(playerId).first<{ provider_subject: string }>()
  assert(!moderatorForAccount(playerId, discord?.provider_subject ?? null, env) || providerKey === 'discord', 403, 'Moderators must authenticate with their approved Discord identity')
  const response = new Response(null, { status: 303, headers: { Location: `${env.PUBLIC_ORIGIN}/#profile`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
  response.headers.append('Set-Cookie', setCookie(env, 'oauth', '', 0))
  if (transaction.purpose === 'link') return response
  const token = randomToken()
  if (transaction.purpose === 'reauth') {
    const tokenHash = await hash(token)
    const completedAt = Date.now()
    // D1 serializes this batch: revocation and competing callbacks cannot both
    // consume the originating session. Suspended accounts may still manage/delete.
    const [created] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at)
        SELECT ?, s.player_id, ?, ?, ?, ?, ? FROM sessions s
        JOIN player_identities i ON i.player_id = s.player_id
        WHERE s.token_hash = ? AND s.player_id = ? AND s.expires_at > ? AND s.last_active_at > ?
          AND i.provider_key = ? AND i.provider_subject = ?`)
        .bind(tokenHash, randomToken(), completedAt, completedAt, completedAt + 604800000, completedAt,
          transaction.session_hash, playerId, completedAt, completedAt - 86400000, providerKey, identity.subject),
      env.DB.prepare(`UPDATE players SET display_name = ?, discord_username = ?, avatar_url = ?, updated_at = ? WHERE id = ?
        AND EXISTS(SELECT 1 FROM sessions WHERE token_hash = ?)`)
        .bind(identity.displayName, identity.username ?? null, identity.avatarUrl, completedAt, playerId, tokenHash),
      env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ? AND EXISTS(SELECT 1 FROM sessions WHERE token_hash = ?)`)
        .bind(transaction.session_hash, tokenHash),
    ]) as { meta: { changes: number } }[]
    assert(created.meta.changes === 1, 403, 'Authorization session changed or expired')
    response.headers.append('Set-Cookie', setCookie(env, 'session', token, 604800))
    response.headers.set('Location', `${env.PUBLIC_ORIGIN}/#profile?reauth=${await tabAuthenticationProof(tokenHash, completedAt)}`)
    return response
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE players SET display_name = ?, discord_username = ?, avatar_url = ?, updated_at = ? WHERE id = ?')
      .bind(identity.displayName, identity.username ?? null, identity.avatarUrl, now, playerId),
    env.DB.prepare('INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(await hash(token), playerId, randomToken(), now, now, now + 604800000, now),
    env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(current?.token_hash ?? ''),
  ])
  response.headers.append('Set-Cookie', setCookie(env, 'session', token, 604800))
  response.headers.set('Location', `${env.PUBLIC_ORIGIN}/#profile?reauth=${await tabAuthenticationProof(await hash(token), now)}`)
  return response
}
