import assert from 'node:assert/strict'
import test from 'node:test'
import { QuickRetry } from '../src/data/quickRetry.ts'
import { initialState, transition } from '../src/games/speed/unity/logic.ts'
import { RunIntegrity } from '../src/data/runIntegrity.ts'

test('retry cancels immediately, blocks repeat requests, and starts once after exactly one second', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const retry = new QuickRetry()
  const events: string[] = []
  retry.subscribe(() => events.push(retry.getSnapshot() ? 'blank' : 'visible'))
  retry.register(() => events.push('start'))
  assert.equal(retry.request(() => events.push('stop')), true)
  assert.equal(retry.request(() => events.push('second stop')), false)
  assert.deepEqual(events, ['blank', 'stop'])
  t.mock.timers.tick(999)
  assert.equal(retry.getSnapshot(), true)
  t.mock.timers.tick(1)
  assert.deepEqual(events, ['blank', 'stop', 'visible', 'start'])
  t.mock.timers.tick(10000)
  assert.equal(events.filter(event => event === 'start').length, 1)
})

test('restart preserves difficulty, resets progress/integrity, and excludes the cooldown from the new clock', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const retry = new QuickRetry()
  const integrity = new RunIntegrity()
  let now = 100
  let state = transition(initialState('pieman'), { type: 'start', now })
  integrity.advance('title', 'active')
  integrity.loseFocus()
  state = { ...state, completedBoards: 5, toggles: 20 }
  retry.register(() => {
    assert.equal(retry.getSnapshot(), false)
    integrity.advance(state.phase, 'active')
    state = transition(state, { type: 'start', now })
  })
  retry.request(() => {
    integrity.advance(state.phase, 'title')
    state = transition(state, { type: 'menu' })
  })
  now += 1000
  t.mock.timers.tick(1000)
  assert.equal(state.phase, 'active')
  assert.equal(state.difficulty, 'pieman')
  assert.equal(state.completedBoards, 0)
  assert.equal(state.toggles, 0)
  assert.equal(state.deadline, now + 40000)
  assert.equal(integrity.impure, false)
})

test('retry uses the latest Play action registered by the reset menu', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const retry = new QuickRetry()
  let starts = ''
  retry.register(() => { starts += 'old' })
  retry.request(() => retry.register(() => { starts += 'new' }))
  t.mock.timers.tick(1000)
  assert.equal(starts, 'new')
})

test('navigation, blur and hidden-tab cancellation prevent delayed restarts and allow another attempt', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const retry = new QuickRetry()
  let starts = 0
  retry.register(() => { starts++ })
  for (const notify of [true, false]) {
    retry.request(() => {})
    retry.cancel(notify)
    t.mock.timers.tick(1000)
    assert.equal(retry.getSnapshot(), false)
    assert.equal(starts, 0)
  }
  retry.request(() => {})
  t.mock.timers.tick(1000)
  assert.equal(starts, 1)
})

test('even an already queued stale timer cannot restart after cancellation', () => {
  const callbacks: (() => void)[] = []
  const retry = new QuickRetry(change => change(), callback => {
    callbacks.push(callback)
    return {} as ReturnType<typeof setTimeout>
  }, () => {})
  let starts = 0
  retry.register(() => { starts++ })
  retry.request(() => {})
  retry.cancel()
  retry.request(() => {})
  callbacks[0]()
  assert.equal(starts, 0)
  assert.equal(retry.getSnapshot(), true)
  callbacks[1]()
  assert.equal(starts, 1)
})

test('audio preparation happens in the button gesture and does not block the cooldown', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const retry = new QuickRetry()
  const events: string[] = []
  retry.register(() => events.push('play'), async () => {
    events.push('prepare')
    throw new Error('Audio unavailable')
  })
  retry.request(() => events.push('stop'))
  assert.deepEqual(events, ['stop', 'prepare'])
  await Promise.resolve()
  t.mock.timers.tick(1000)
  assert.deepEqual(events, ['stop', 'prepare', 'play'])
})

test('no registered game action or failed cancellation cannot accidentally start a run', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const retry = new QuickRetry()
  assert.equal(retry.request(() => assert.fail('Must not cancel')), false)
  let starts = 0
  retry.register(() => { starts++ })
  assert.throws(() => retry.request(() => { throw new Error('Cancellation failed') }))
  assert.equal(retry.getSnapshot(), false)
  t.mock.timers.tick(1000)
  assert.equal(starts, 0)
})
