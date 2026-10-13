import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, score, transition } from './logic.ts'
import { result, validateRecord } from './records.ts'

test('five-round results validate raw puzzles, guesses, deadlines and score independently', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    let state = transition(initialState(mode), { type: 'start', now: 0 }, () => 0.5)
    for (let round = 0; round < 5; round++) {
      state = transition(state, { type: 'submit', round, now: round * 100 + 50 }, () => 0.5)
      state = transition(state, { type: 'continue', round, now: round * 100 + 100 }, () => 0.5)
    }
    const r = { ...result(state), runId: 'mixing-complete-result', completedAt: '2026-10-13T00:00:00.000Z' }
    assert(validateRecord(r))
    assert(!validateRecord({ ...r, score: r.score + 0.1 }))
    assert(!validateRecord({ ...r, scoringVersion: 2 }))
    assert(!validateRecord({ ...r, details: { ...r.details, attempts: r.details.attempts.slice(1) } }))
    assert(!validateRecord({ ...r, details: { ...r.details, elapsedMs: 0 } }))
    for (const invalid of [null, [], [256, 0, 0], [NaN, 0, 0]]) {
      const bad = structuredClone(r) as unknown as typeof r
      Object.assign(bad.details.attempts[0], { guesses: [invalid] })
      assert(!validateRecord(bad))
    }
    const forged = structuredClone(r)
    forged.details.attempts[0].puzzle.colors[0] = [0, 0, 0]
    assert(!validateRecord(forged))
    if (mode === 'pieman') {
      const late = structuredClone(r)
      late.details.attempts[0].elapsedMs = 10001
      assert(!validateRecord(late))
    }
    const perfect = { ...r, details: { ...r.details, attempts: r.details.attempts.map(a => ({ ...a, guesses: a.puzzle.originals })) } }
    perfect.score = score(perfect.details.attempts, mode)
    assert(validateRecord(perfect))
  }
  assert(!validateRecord(null))
})
