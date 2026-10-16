import type { Env } from './platform.ts'
import type { Session } from './auth.ts'
import { assert } from './security.ts'

// Permissions are deployed server code. Database grants and display names confer no access.
const ownerDiscord = '459751049499115530'
const accounts = {
  production: [{ playerId: 'c58e61f9-370b-4c28-87c6-4919688dd0ad', discordSubject: ownerDiscord }],
  staging: [{ playerId: 'a0505c88-09d5-4636-bf11-c107fd960ec8', discordSubject: ownerDiscord }],
} as const

function moderatorSubject(playerId: string, env: Env): string | null {
  if (env.APP_ENV === 'production' || env.APP_ENV === 'staging') {
    return accounts[env.APP_ENV].find(account => account.playerId === playerId)?.discordSubject ?? null
  }
  // Disposable test identities only work with the explicit local environment on loopback.
  return env.APP_ENV === 'local' && env.LOCAL_DEVELOPMENT === 'true'
    && /^http:\/\/localhost:\d+$/.test(env.PUBLIC_ORIGIN) ? 'local-moderator-fixture' : null
}

export function moderatorForAccount(playerId: string, discordSubject: string | null, env: Env): boolean {
  const expected = moderatorSubject(playerId, env)
  return expected !== null && expected === discordSubject
}

export function defaultModerationReason(current: Session | null, env: Env): string | null {
  return current?.moderator && current.status === 'active' && moderatorSubject(current.player_id, env) === ownerDiscord
    ? 'Decided by Piemanray314' : null
}

export function moderatorWriteGuard(current: Session, env: Env, now: number) {
  const subject = moderatorSubject(current.player_id, env)
  assert(subject, 403, 'Moderator access required')
  assert(current.reauthenticated, 403, 'Reauthenticate with Discord in this tab before continuing')
  // Recheck within the mutation transaction: suspension, logout and identity unlinking win races.
  return {
    sql: `EXISTS(SELECT 1 FROM sessions ms JOIN players mp ON mp.id = ms.player_id
      JOIN player_identities mi ON mi.player_id = mp.id AND mi.provider_key = 'discord'
      WHERE ms.token_hash = ? AND ms.player_id = ? AND mi.provider_subject = ? AND mp.status = 'active'
        AND ms.expires_at > ? AND ms.last_active_at > ? AND ms.authenticated_at = ?)`,
    bindings: [current.token_hash, current.player_id, subject, now, now - 86400000, current.authenticated_at],
  }
}
