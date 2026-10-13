import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from './logic.ts'
import { result, validateRecord } from './records.ts'

test('five-round envelopes recompute scores and Pieman edits rather than trusting totals', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    let state = transition(initialState(mode), { type: 'start', now: 0 }, () => 0.5)
    let now = 0
    for (let round = 0; round < 5; round++) {
      now += mode === 'normal' ? 3000 : 4000
      state = transition(state, { type: 'tick', now })
      if (mode === 'pieman') {
        state = transition(state, { type: 'toggle', round, now })
        const original = state.controls.rgb[1]
        state = transition(state, { type: 'begin', index: 1, round, now })
        state = transition(state, { type: 'adjust', index: 1, value: 0, round, now })
        state = transition(state, { type: 'adjust', index: 1, value: original, round, now })
        state = transition(state, { type: 'commit', index: 1, round, now })
        state = transition(state, { type: 'toggle', round, now })
      }
      state = transition(state, { type: 'begin', index: 0, round, now })
      state = transition(state, { type: 'adjust', index: 0, value: 210, round, now })
      state = transition(state, { type: 'commit', index: 0, round, now })
      state = transition(state, { type: 'submit', round, now }, () => 0.5)
      now += 100
      state = transition(state, { type: 'continue', round, now }, () => 0.5)
    }
    assert.equal(state.phase, 'final')
    const record = { ...result(state), runId: 'replicate-final-record', completedAt: '2026-10-13T00:00:00.000Z' }
    assert(validateRecord(record))
    assert(!validateRecord({ ...record, score: record.score + 0.1 }))
    assert(!validateRecord({ ...record, details: { ...record.details, attempts: record.details.attempts.slice(1) } }))
    assert(!validateRecord({ ...record, details: { ...record.details, elapsedMs: now - 1 } }))
    if (mode === 'pieman') {
      const altered = structuredClone(record)
      altered.details.attempts[0].edits.push(altered.details.attempts[0].edits[0])
      assert(!validateRecord(altered))
      const badGuess = structuredClone(record)
      badGuess.details.attempts[0].guess = [255, 255, 255]
      assert(!validateRecord(badGuess))
    }
  }
  assert(!validateRecord(null))
})

test('historical results without review times and results with reviews remain valid', () => {
  let state = transition(initialState(), { type: 'start', now: 0 }, () => 0.5)
  for (let round = 0; round < 5; round++) {
    state = transition(state, { type: 'submit', round, now: (round + 1) * 3000 }, () => 0.5)
    assert.equal(state.stage, 'review')
    assert.equal(state.phase, 'active')
    assert.equal(transition(state, { type: 'tick', now: (round + 1) * 3000 + 1 }), state)
    state = transition(state, { type: 'continue', round, now: (round + 1) * 3000 }, () => 0.5)
  }
  const r = { ...result(state), runId: 'replicate-historical-record', completedAt: '2026-10-13T00:00:00.000Z' }
  for (const a of r.details.attempts) delete a.reviewMs
  assert(validateRecord(r))
})
