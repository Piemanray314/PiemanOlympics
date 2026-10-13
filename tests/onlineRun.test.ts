import assert from 'node:assert/strict'
import test from 'node:test'
import { AccountStore } from '../src/data/account.ts'
import { OnlineRun } from '../src/data/onlineRun.ts'
import type { AccountState } from '../src/types/online.ts'
import { recordRules } from '../src/games/speed/unity/records.ts'
import type { UnityRecord } from '../src/games/speed/unity/records.ts'

const signedIn: Omit<AccountState, 'status'> = {
  player: { id: 'player-a', displayName: 'Player', username: 'Player1', accountNumber: '1', avatarUrl: null, status: 'active', automaticSubmissionEnabled: true, moderator: false,
    discordUsername: 'fixture', discordDisplayName: 'Player', usernameNextChangeAt: null,
    statistics: { skillLevel: '0', extendedSkillLevel: '0', lifetimeGames: '0', lifetimePoints: '0', level: '1', progressPercent: 0, pointsToNextLevel: '500', nextLevelPoints: '500', skillRank: null, extendedSkillRank: null, lifetimeGamesRank: null } },
  csrfToken: 'csrf', identities: [{ provider: 'discord' }], submissionsEnabled: true, discordConfigured: true,
}
function result(): UnityRecord {
  return { runId: crypto.randomUUID(), gameId: 'speed-unity', difficultyId: 'normal', scoringVersion: 2, completedAt: new Date().toISOString(), score: 14, details: { boardsCompleted: 10, squaresToggled: 100, durationMs: 40000 } }
}
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

test('late tickets never make a local-only run eligible; navigation cancels ticket acquisition', async t => {
  let resolveTicket: (value: Response) => void = () => {}
  let submitted = 0
  const original = globalThis.fetch
  globalThis.fetch = (async (path: string) => {
    if (path === '/api/v1/me') return Response.json(signedIn)
    if (path === '/api/v1/runs') return new Promise(resolve => { resolveTicket = resolve })
    submitted++
    return Response.json({})
  }) as typeof fetch
  t.after(() => { globalThis.fetch = original })
  const account = new AccountStore()
  await account.refresh()
  const run = new OnlineRun('speed-unity', 2, account)
  const dispose = run.connect()
  t.after(dispose)
  assert.match(run.snapshot().eligibility, /Local only/)
  assert.equal(run.snapshot().eligible, false)
  run.advance('title', 'active', 'normal')
  resolveTicket(Response.json({ ticketId: 'late', expiresAt: Date.now() + 10000 }))
  await flush()
  assert.equal(run.snapshot().eligible, false)
  run.advance('active', 'final', 'normal')
  run.complete(result(), recordRules)
  await flush()
  assert.equal(submitted, 0)
  assert.match(run.snapshot().submission, /Local-only/)
  dispose()
})

test('online runs submit once independently of local qualification and show pending review', async t => {
  const original = globalThis.fetch
  const submissions: unknown[] = []
  globalThis.fetch = (async (path: string, options: RequestInit) => {
    if (path === '/api/v1/me') return Response.json(signedIn)
    if (path === '/api/v1/runs') return Response.json({ ticketId: crypto.randomUUID(), expiresAt: Date.now() + 86400000 })
    submissions.push(JSON.parse(String(options.body)))
    return Response.json({ submissionId: 'receipt', status: 'pending-review', acceptedAt: new Date().toISOString() })
  }) as typeof fetch
  t.after(() => { globalThis.fetch = original })
  const account = new AccountStore()
  await account.refresh()
  const run = new OnlineRun('speed-unity', 2, account)
  t.after(run.connect())
  await flush()
  assert.match(run.snapshot().eligibility, /^Online eligible/)
  assert.equal(run.snapshot().eligible, true)
  run.advance('title', 'active', 'normal')
  assert.equal(run.snapshot().eligible, true)
  const record = result()
  run.advance('active', 'final', 'normal')
  run.complete(record, recordRules)
  run.complete(record, recordRules)
  await flush()
  assert.equal(submissions.length, 1)
  assert.match(run.snapshot().submission, /Pending moderation review/)
})

test('opt-out, account switching and old responses cannot submit or update a different run', async t => {
  const original = globalThis.fetch
  let current = structuredClone(signedIn)
  let submissions = 0
  globalThis.fetch = (async (path: string) => {
    if (path === '/api/v1/me') return Response.json(current)
    if (path === '/api/v1/runs') return Response.json({ ticketId: 'ticket', expiresAt: Date.now() + 10000 })
    submissions++
    return Response.json({})
  }) as typeof fetch
  t.after(() => { globalThis.fetch = original })
  const account = new AccountStore()
  await account.refresh()
  const run = new OnlineRun('speed-unity', 2, account)
  t.after(run.connect())
  await flush()
  run.advance('title', 'active', 'normal')
  current = { ...current, player: { ...current.player!, automaticSubmissionEnabled: false } }
  await account.refresh()
  assert.equal(run.snapshot().eligible, false)
  run.advance('active', 'final', 'normal')
  run.complete(result(), recordRules)
  await flush()
  assert.equal(submissions, 0)
  assert.match(run.snapshot().eligibility, /Automatic submission is off/)
  current = { ...current, player: { ...current.player!, id: 'player-b', automaticSubmissionEnabled: true } }
  await account.refresh()
  await flush()
  assert.match(run.snapshot().eligibility, /Online eligible/)
})

test('difficulty changes invalidate old tickets; round interruption retains run eligibility', async t => {
  const original = globalThis.fetch
  globalThis.fetch = (async (path: string) => path === '/api/v1/me' ? Response.json(signedIn) : Response.json({ ticketId: 'ticket', expiresAt: Date.now() + 10000 })) as typeof fetch
  t.after(() => { globalThis.fetch = original })
  const account = new AccountStore()
  await account.refresh()
  const run = new OnlineRun('reaction-simple', 4, account)
  t.after(run.connect())
  await flush()
  run.advance('title', 'title', 'hard')
  assert.match(run.snapshot().eligibility, /Preparing/)
  run.advance('title', 'waiting', 'hard')
  assert.match(run.snapshot().eligibility, /Local-only/)
  run.advance('waiting', 'title', 'hard')
  await flush()
  run.advance('title', 'waiting', 'hard')
  assert.match(run.snapshot().eligibility, /Online eligible/)
  run.advance('waiting', 'interrupted', 'hard')
  run.advance('interrupted', 'waiting', 'hard')
  assert.match(run.snapshot().eligibility, /Online eligible/)
})

test('transient submission retries preserve the identical payload and pending-review receipt', async t => {
  const original = globalThis.fetch
  const payloads: string[] = []
  globalThis.fetch = (async (path: string, options: RequestInit) => {
    if (path === '/api/v1/me') return Response.json(signedIn)
    if (path === '/api/v1/runs') return Response.json({ ticketId: 'stable-ticket', expiresAt: Date.now() + 86400000 })
    payloads.push(String(options.body))
    if (payloads.length === 1) throw new TypeError('Connection lost after server commit')
    return Response.json({ submissionId: 'original-receipt', status: 'pending-review', acceptedAt: '2026-10-11T00:00:00.000Z' })
  }) as typeof fetch
  t.after(() => { globalThis.fetch = original })
  const account = new AccountStore()
  await account.refresh()
  const run = new OnlineRun('speed-unity', 2, account)
  t.after(run.connect())
  await flush()
  run.advance('title', 'active', 'normal')
  run.advance('active', 'final', 'normal')
  run.complete(result(), recordRules)
  await new Promise(resolve => setTimeout(resolve, 1100))
  assert.equal(payloads.length, 2)
  assert.equal(payloads[0], payloads[1])
  assert.equal(run.snapshot().receipt?.submissionId, 'original-receipt')
  assert.match(run.snapshot().submission, /Pending moderation review/)
})

test('a previous run receipt arriving after restart never replaces the current run status', async t => {
  const original = globalThis.fetch
  let resolveSubmission: (response: Response) => void = () => {}
  globalThis.fetch = (async (path: string) => {
    if (path === '/api/v1/me') return Response.json(signedIn)
    if (path === '/api/v1/runs') return Response.json({ ticketId: crypto.randomUUID(), expiresAt: Date.now() + 86400000 })
    return new Promise(resolve => { resolveSubmission = resolve })
  }) as typeof fetch
  t.after(() => { globalThis.fetch = original })
  const account = new AccountStore()
  await account.refresh()
  const run = new OnlineRun('speed-unity', 2, account)
  t.after(run.connect())
  await flush()
  run.advance('title', 'active', 'normal')
  run.advance('active', 'final', 'normal')
  run.complete(result(), recordRules)
  await flush()
  run.advance('final', 'active', 'normal')
  resolveSubmission(Response.json({ submissionId: 'old-receipt', status: 'accepted', acceptedAt: new Date().toISOString() }))
  await flush()
  assert.equal(run.snapshot().receipt, null)
  assert.equal(run.snapshot().submission, '')
  assert.equal(run.snapshot().phase, 'active')
})

test('returning to difficulty select cancels the active ticket and never submits a late completed result', async t => {
  const original = globalThis.fetch
  const submissions: string[] = []
  globalThis.fetch = (async (path: string, options: RequestInit = {}) => {
    if (path === '/api/v1/me') return Response.json(signedIn)
    if (path === '/api/v1/runs') return Response.json({ticketId:crypto.randomUUID(),expiresAt:Date.now()+86400000})
    submissions.push(String(options.body))
    return Response.json({submissionId:'unexpected',status:'accepted',acceptedAt:new Date().toISOString()})
  }) as typeof fetch
  t.after(() => { globalThis.fetch = original })
  const account = new AccountStore()
  await account.refresh()
  const run = new OnlineRun('speed-unity',2,account)
  t.after(run.connect())
  await flush()
  run.advance('title','active','normal')
  run.advance('active','title','normal')
  run.complete(result(),recordRules)
  await flush()
  assert.equal(run.snapshot().phase,'title')
  assert.equal(run.snapshot().receipt,null)
  assert.deepEqual(submissions,[])
  assert.match(run.snapshot().eligibility,/Online eligible/)
})
