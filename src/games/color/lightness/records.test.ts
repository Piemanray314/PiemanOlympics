import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from './logic.ts'
import { result, validateRecord } from './records.ts'

test('only complete, correctly scored runs save; locked channels and target contrast are enforced', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    let state = transition(initialState(mode), { type: 'start', now: 0 }, () => 0)
    for (let round = 0; round < 5; round++) {
      state = transition(state, { type: 'submit', round, now: round * 10 + 1 }, () => 0)
      state = transition(state, { type: 'continue', round, now: round * 10 + 10 }, () => 0)
    }
    const record = { ...result(state), runId: 'lightness-final-record', completedAt: '2026-10-13T00:00:00.000Z' }
    assert(validateRecord(record))
    const historical = structuredClone(record)
    historical.details.elapsedMs = historical.details.attempts.reduce((sum, a) => sum + a.elapsedMs, 0)
    for (const a of historical.details.attempts) delete a.reviewMs
    assert(validateRecord(historical))
    const invalidReview = structuredClone(record)
    invalidReview.details.attempts[0].reviewMs = -1
    assert(!validateRecord(invalidReview))
    assert(!validateRecord({ ...record, score: -1 }))
    assert(!validateRecord({ ...record, score: record.score + 0.1 }))
    assert(!validateRecord({ ...record, details: { ...record.details, attempts: record.details.attempts.slice(0, 4) } }))
    const altered = structuredClone(record)
    altered.details.attempts[0].guess = mode === 'pieman' ? [0, 0, 0] : NaN
    assert(!validateRecord(altered))
  }
  assert(!validateRecord(null))
})
