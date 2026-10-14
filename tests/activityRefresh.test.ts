import assert from 'node:assert/strict'
import test from 'node:test'
import type { TestContext } from 'node:test'
import { startActivityRefresh } from '../src/data/activityRefresh.ts'
import type { ActivityResponse } from '../src/types/online.ts'

const flush = () => new Promise(resolve => setTimeout(resolve, 0))
function fixture(t: TestContext) {
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const timers = new Map<number, () => void>()
  const window = Object.assign(new EventTarget(), {
    setInterval(callback: () => void, delay: number) {
      assert.equal(delay, 15000)
      timers.set(timers.size + 1, callback)
      return timers.size
    },
    clearInterval(id: number) { timers.delete(id) },
  })
  const requests: { path: unknown, options: RequestInit, resolve: (response: Response) => void, reject: (error: Error) => void }[] = []
  const originalFetch = globalThis.fetch
  const cleanups: (() => void)[] = []
  const originals = ['document', 'window'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const)
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document })
  Object.defineProperty(globalThis, 'window', { configurable: true, value: window })
  globalThis.fetch = ((path, options = {}) => new Promise<Response>((resolve, reject) => {
    requests.push({ path, options, resolve, reject })
  })) as typeof fetch
  t.after(() => {
    cleanups.forEach(stop => stop())
    globalThis.fetch = originalFetch
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else Reflect.deleteProperty(globalThis, key)
    }
  })
  const values: ActivityResponse[] = []
  let errors = 0
  const start = () => {
    const stop = startActivityRefresh(value => values.push(value), () => { errors++ })
    cleanups.push(stop)
    return stop
  }
  const poll = () => timers.forEach(callback => callback())
  return { document, window, requests, values, start, poll, timers, errors: () => errors }
}
const empty: ActivityResponse = { runs: [], records: [] }

test('Home reads uncached activity immediately and refreshes on page resume and polling without overlapping reads', async t => {
  const f = fixture(t)
  f.start()
  assert.equal(f.requests.length, 1)
  assert.equal(f.requests[0].path, '/api/v1/recent-runs')
  assert.equal(f.requests[0].options.cache, 'no-store')
  for (const event of ['focus', 'pageshow']) f.window.dispatchEvent(new Event(event))
  f.poll()
  assert.equal(f.requests.length, 1)
  f.requests[0].resolve(Response.json(empty))
  await flush()
  assert.deepEqual(f.values, [empty])
  for (const event of ['focus', 'pageshow']) {
    f.window.dispatchEvent(new Event(event))
    assert.equal(f.requests.length, f.values.length + 1)
    f.requests.at(-1)!.resolve(Response.json(empty))
    await flush()
  }
  f.poll()
  assert.equal(f.requests.length, 4)
  f.requests.at(-1)!.resolve(Response.json(empty))
  await flush()
  assert.equal(f.values.length, 4)
})

test('hidden Home avoids reads and refreshes when visible again', async t => {
  const f = fixture(t)
  f.document.visibilityState = 'hidden'
  f.start()
  f.poll()
  f.window.dispatchEvent(new Event('focus'))
  assert.equal(f.requests.length, 0)
  f.document.visibilityState = 'visible'
  f.document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(f.requests.length, 1)
  f.requests[0].resolve(Response.json(empty))
  await flush()
  assert.deepEqual(f.values, [empty])
})

test('network failures recover on the next refresh', async t => {
  const f = fixture(t)
  f.start()
  f.requests[0].reject(new TypeError('Offline'))
  await flush()
  assert.equal(f.errors(), 1)
  assert.deepEqual(f.values, [])
  f.poll()
  f.requests[1].resolve(Response.json(empty))
  await flush()
  assert.deepEqual(f.values, [empty])
})

test('an unexpected empty response is unavailable rather than erasing runs and can recover', async t => {
  const f = fixture(t)
  f.start()
  f.requests[0].resolve(Response.json(empty))
  await flush()
  f.poll()
  f.requests[1].resolve(new Response(null, { status: 204 }))
  await flush()
  assert.equal(f.errors(), 1)
  assert.deepEqual(f.values, [empty])
  f.poll()
  assert.equal(f.requests[2].path, '/api/v1/recent-runs')
  f.requests[2].resolve(Response.json(empty))
  await flush()
  assert.deepEqual(f.values, [empty, empty])
})

test('navigation or changed account statistics abort old reads and remove every refresh resource', async t => {
  const f = fixture(t)
  const stop = f.start()
  stop()
  assert.equal(f.requests[0].options.signal!.aborted, true)
  assert.equal(f.timers.size, 0)
  f.poll()
  f.window.dispatchEvent(new Event('focus'))
  f.window.dispatchEvent(new Event('pageshow'))
  f.document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(f.requests.length, 1)
  f.start()
  f.requests[0].resolve(Response.json(empty))
  await flush()
  assert.deepEqual(f.values, [])
  assert.equal(f.errors(), 0)
  f.requests[1].resolve(Response.json(empty))
  await flush()
  assert.deepEqual(f.values, [empty])
})
