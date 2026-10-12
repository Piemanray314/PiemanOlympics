import assert from 'node:assert/strict'
import test from 'node:test'
import { config, exposureMs, initialState, score, transition } from './logic.ts'
import { difficulties } from '../shared/run.ts'

test('Numbers scores only the longest success, starts at approved lengths and caps exposure at ten seconds', () => {
  for (const difficulty of difficulties) {
    const state = transition({ ...initialState, difficulty }, { type: 'start', now: 0, random: () => 0.6 })
    assert.equal(state.numbers[0].length, config[difficulty].start)
    assert.equal(state.numbers.length, difficulty === 'pieman' ? 2 : 1)
    assert.equal(score(0, difficulty), 0)
    assert.equal(score(2, difficulty), config[difficulty].points * 2)
    assert.equal(exposureMs(1, difficulty), difficulty === 'normal' ? 4000 : 3500)
    assert.equal(exposureMs(100, difficulty), 10000)
  }
})
test('Hard retains without input; deadline transitions use absolute time, including background delays', () => {
  let state = transition({ ...initialState, difficulty: 'hard' }, { type: 'start', now: 100 })
  state = transition(state, { type: 'answer', now: 3100, value: '12345' })
  assert.equal(state.stage, 'retain')
  assert.equal(state.answer, '')
  state = transition(state, { type: 'tick', now: 6100 })
  assert.equal(state.stage, 'recall')
  assert.equal(state.deadline, 16100)
  const failed = transition(state, { type: 'confirm', now: 16100 })
  assert.equal(failed.reason, 'timeout')
  assert.equal(failed.elapsedMs, 16000)
  assert.equal(transition(failed, { type: 'answer', now: 17000, value: '5' }), failed)
  assert.equal(transition(transition(initialState, { type: 'start', now: 0 }), { type: 'tick', now: 30000 }).elapsedMs, 13000)
})
test('Pieman asks one random number; digit-only input, correction, success and stale input are handled', () => {
  let state = transition({ ...initialState, difficulty: 'pieman' }, { type: 'start', now: 0, random: () => 0.9 })
  assert.equal(state.selected, 1)
  state = transition(state, { type: 'answer', now: 6000, value: 'x9.9-9 99' })
  assert.equal(state.answer, '99999')
  state = transition(state, { type: 'confirm', now: 6001, random: () => 0 })
  assert.equal(state.completedRounds, 1)
  assert.equal(state.numbers[0].length, 6)
  assert.equal(score(state.completedRounds, 'pieman'), 6)
  assert.equal(state.stage, 'memorize')
  assert.equal(state.answer, '')
  assert.equal(transition(state, { type: 'confirm', now: 6000 }), state)
  state = transition(state, { type: 'confirm', now: 13001 })
  assert.equal(state.phase, 'final')
  assert.equal(state.reason, 'wrong')
})

test('extra digits are preserved and fail confirmation instead of silently turning into the right answer', () => {
  let state = transition(initialState, { type: 'start', now: 0, random: () => 0 })
  state = transition(state, { type: 'answer', now: 3000, value: state.numbers[0] + '0' })
  assert.equal(state.answer, '10')
  assert.equal(transition(state, { type: 'confirm', now: 3001 }).reason, 'wrong')
})
