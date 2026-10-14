import assert from 'node:assert/strict'
import test from 'node:test'
import { config, DURATION, initialState, makeCard, matches, score, transition } from './logic.ts'
import type { Attempt } from './logic.ts'

test('each difficulty generates exactly the chosen truth, including either broken Pieman direction', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    for (const truth of [true, false]) {
      for (const violation of [0, 0.4, 0.9]) {
        let first = true
        const card = makeCard(mode, () => { if (first) { first = false; return truth ? 0.49 : 0.5 } return violation })
        assert.equal(matches(card, mode), truth)
      }
    }
  }
  const card = { topWord: 0, topColor: 1, bottomWord: 2, bottomColor: 0 }
  assert(matches(card, 'hard'))
  assert(!matches(card, 'pieman'))
})

test('correct input advances once, stale input is ignored and wrong input pauses for a full second', () => {
  let s = transition(initialState, { type: 'start', now: 100 }, () => 0)
  const action = { type: 'input', now: 250, answer: true, cardId: 0, position: [20, 30] } as const
  s = transition(s, { ...action, position: [...action.position] }, () => 0)
  assert.equal(s.attempts.length, 1)
  assert.equal(s.cardId, 1)
  assert.equal(transition(s, { ...action, position: [...action.position] }).attempts.length, 1)
  s = transition(s, { type: 'input', now: 400, answer: false, cardId: 1, position: [50, 60] })
  assert.equal(s.wrongButton, false)
  assert.equal(transition(s, { type: 'tick', now: 1399 }).cardId, 1)
  assert.equal(transition(s, { type: 'input', now: 1400, answer: true, cardId: 1, position: [50, 60] }).attempts.length, 2)
  s = transition(s, { type: 'tick', now: 1800 }, () => 0)
  assert.equal(s.cardAt, 1800)
  assert.equal(s.cardId, 2)
  assert.equal(s.wrongButton, null)
  assert.equal(transition(s, { type: 'input', now: 20100, answer: true, cardId: 2, position: [50, 60] }).phase, 'final')
  assert.equal(transition(s, { type: 'tick', now: 100000 }).elapsedMs, DURATION)
})

test('scoring uses correct answers only with the approved caps and fresh restart/menu state', () => {
  const correct: Attempt = { card: makeCard('normal', () => 0), answer: true, atMs: 10, responseMs: 10, position: [1, 1] }
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    assert.equal(score([correct], mode), config[mode].award)
    assert.equal(score([correct, { ...correct, answer: false }], mode), config[mode].award)
    assert.equal(score(Array.from({ length: 200 }, () => correct), mode), config[mode].cap)
    const s = transition({ ...initialState, difficulty: mode }, { type: 'start', now: 0 })
    const canceled = transition(s, { type: 'menu' })
    assert.deepEqual(canceled, { ...initialState, difficulty: mode })
    assert.equal(transition(canceled, { type: 'tick', now: 999999 }), canceled)
  }
})
