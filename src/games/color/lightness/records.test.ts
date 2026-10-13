import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from './logic.ts'
import { result, validateRecord } from './records.ts'

test('only complete, correctly scored runs save; locked channels and target contrast are enforced', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    let state = transition(initialState(mode), { type: 'start', now: 0 }, () => 0)
    for (let round = 0; round < 5; round++) state = transition(state, { type: 'submit', round, now: round + 1 }, () => 0)
    const record = { ...result(state), runId: 'lightness-final-record', completedAt: '2026-10-13T00:00:00.000Z' }
    assert(validateRecord(record))
    assert(!validateRecord({ ...record, score: -1 }))
    assert(!validateRecord({ ...record, score: record.score + 0.1 }))
    assert(!validateRecord({ ...record, details: { ...record.details, attempts: record.details.attempts.slice(0, 4) } }))
    const altered = structuredClone(record)
    altered.details.attempts[0].guess = mode === 'pieman' ? [0, 0, 0] : NaN
    assert(!validateRecord(altered))
  }
  assert(!validateRecord(null))
})
