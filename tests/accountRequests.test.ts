import assert from 'node:assert/strict'
import test from 'node:test'
import { AccountStore, ApiError, api } from '../src/data/account.ts'

const guest = { player: null, identities: [], csrfToken: null, submissionsEnabled: false, discordConfigured: false }

test('API timeouts abort stalled reads and writes without leaving a timer after success', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let signal: AbortSignal | undefined
  t.mock.method(globalThis, 'fetch', (_path: string, options: RequestInit) => {
    signal = options.signal!
    return new Promise((_resolve, reject) => signal!.addEventListener('abort', () => reject(signal!.reason), { once: true }))
  })
  for (const method of ['GET', 'POST']) {
    const request = api('/fixture', { method }, 20)
    const rejected = assert.rejects(request, error => error instanceof ApiError && error.status === 503)
    t.mock.timers.tick(20)
    await rejected
    assert.equal(signal!.aborted, true)
  }
  t.mock.method(globalThis, 'fetch', async (_path: string, options: RequestInit) => {
    signal = options.signal!
    return Response.json(guest)
  })
  assert.deepEqual(await api('/fixture', {}, 20), guest)
  t.mock.timers.tick(100)
  assert.equal(signal!.aborted, false)
})

test('navigation cancellation propagates through API calls and prevents a late login redirect', async t => {
  let resolve: (response: Response) => void = () => {}
  let signal: AbortSignal | undefined
  t.mock.method(globalThis, 'fetch', (_path: string, options: RequestInit) => {
    signal = options.signal!
    // Even a transport that returns after cancellation cannot redirect the user.
    return new Promise<Response>(done => { resolve = done })
  })
  const controller = new AbortController()
  const request = new AccountStore().login('reauth', controller.signal)
  const rejected = assert.rejects(request, { name: 'AbortError' })
  controller.abort()
  assert.equal(signal!.aborted, true)
  resolve(Response.json({ url: 'https://example.invalid' }))
  await rejected
})

test('the API deadline includes a stalled response body', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(globalThis, 'fetch', async (_path: string, options: RequestInit) => ({
    ok: true,
    json: () => new Promise((_resolve, reject) => options.signal!.addEventListener('abort', () => reject(options.signal!.reason), { once: true })),
  }) as Response)
  const request = api('/fixture', {}, 20)
  const rejected = assert.rejects(request, error => error instanceof ApiError && error.status === 503)
  await Promise.resolve()
  t.mock.timers.tick(20)
  await rejected
})

test('superseded account refreshes are aborted and cannot replace a newer snapshot', async t => {
  const pending: { signal: AbortSignal; resolve: (response: Response) => void }[] = []
  t.mock.method(globalThis, 'fetch', (_path: string, options: RequestInit) => new Promise<Response>(resolve => {
    pending.push({ signal: options.signal!, resolve })
  }))
  const account = new AccountStore()
  const first = account.refresh()
  const second = account.refresh()
  assert.equal(pending[0].signal.aborted, true)
  pending[1].resolve(Response.json({ ...guest, csrfToken: 'new' }))
  await second
  pending[0].resolve(Response.json({ ...guest, csrfToken: 'old' }))
  await first
  assert.equal(account.snapshot().csrfToken, 'new')
})

test('logout invalidates an older account read before publishing local-only eligibility', async t => {
  let read: { signal: AbortSignal; resolve: (response: Response) => void } | undefined
  let logout: (response: Response) => void = () => {}
  t.mock.method(globalThis, 'fetch', (path: string, options: RequestInit) => {
    if (path.endsWith('/logout')) return new Promise<Response>(resolve => { logout = resolve })
    if (read) return Promise.resolve(Response.json(guest))
    return new Promise<Response>(resolve => { read = { signal: options.signal!, resolve } })
  })
  const account = new AccountStore()
  const refresh = account.refresh()
  const signingOut = account.logout()
  assert.equal(read!.signal.aborted, true)
  read!.resolve(Response.json({ ...guest, csrfToken: 'stale' }))
  await refresh
  assert.equal(account.snapshot().csrfToken, null)
  logout(Response.json({ signedOut: true }))
  await signingOut
  assert.equal(account.snapshot().status, 'ready')
  assert.equal(account.snapshot().player, null)
})
