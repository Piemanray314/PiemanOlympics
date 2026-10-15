import assert from 'node:assert/strict'
import test from 'node:test'
import { PhysicsReplayAccess } from '../src/data/physicsReplayAccess.ts'
import type { AccountState, Player } from '../src/types/online.ts'

test('replay upload eligibility is captured at start and revoked across account/session/settings changes', () => {
  const player = { id: 'player-a', status: 'active', automaticSubmissionEnabled: true, moderator: false } as Player
  let state: AccountState = { status: 'ready', player, csrfToken: 'session-a', identities: [], submissionsEnabled: true, discordConfigured: true }
  const listeners = new Set<() => void>()
  const account = { snapshot: () => state, subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } } }
  const access = new PhysicsReplayAccess(account)
  let cancelled = 0
  const disconnect = access.connect(() => { cancelled++ })
  const publish = (next: AccountState) => { state = next; listeners.forEach(listener => listener()) }
  const original = access.capture()
  assert(access.matches(original))
  publish({ ...state, player: { ...player, username: 'Cosmetic refresh' } })
  assert(access.matches(original))
  assert.equal(cancelled, 1)
  for (const mutate of [
    (s: AccountState) => ({ ...s, player: null, csrfToken: null }),
    (s: AccountState) => ({ ...s, player: { ...player, automaticSubmissionEnabled: false } }),
    (s: AccountState) => ({ ...s, player: { ...player, status: 'suspended' as const } }),
    (s: AccountState) => ({ ...s, csrfToken: 'session-b' }),
    (s: AccountState) => ({ ...s, player: { ...player, id: 'player-b' } }),
    (s: AccountState) => ({ ...s, submissionsEnabled: false }),
  ]) {
    const baseline = state, before = access.capture()
    publish(mutate(state))
    assert(!access.matches(before))
    publish(baseline)
    assert(!access.matches(before))
    assert(access.matches(access.capture()))
  }
  assert(!access.matches(null))
  disconnect()
  assert.equal(listeners.size, 0)
})
