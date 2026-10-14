import assert from 'node:assert/strict'
import test from 'node:test'
import { evidenceFixture } from '../tooling/evidenceFixture.ts'
import { validateRunEvidence } from '../worker/evidence.ts'
import { validEvidence } from '../src/data/runEvidence.ts'
import { initialState, transition, score, maxPoints, maximumRounds } from '../src/games/memory/numbers/logic.ts'
import { observe as numbersObserve } from '../src/games/memory/numbers/telemetry.ts'
import { createEvidence } from '../src/data/runEvidence.ts'
import { result, validateRecord } from '../src/games/memory/numbers/records.ts'
import { initialState as cupsInitial, transition as cupsTransition, maximumWins, maxPoints as cupsCaps, score as cupsScore } from '../src/games/focus/cups/logic.ts'
import { result as cupsResult, validateRecord as cupsValid } from '../src/games/focus/cups/records.ts'
import { observe as cupsObserve } from '../src/games/focus/cups/telemetry.ts'

test('all game-specific collectors produce complete server-valid evidence in every difficulty', async () => {
  for (const game of ['speed/match-remove', 'speed/spam', 'speed/rotation', 'speed/alternate', 'speed/compare', 'aim/speed-aim', 'aim/precision', 'aim/range', 'aim/tracking', 'memory/numbers', 'memory/position', 'memory/grid', 'memory/absolution', 'focus/cups', 'color/imposter', 'timing/basic', 'timing/stopwatch', 'timing/metronome']) {
    for (const mode of ['normal', 'hard', 'pieman']) {
      const { record } = await evidenceFixture(game, mode)
      assert(validEvidence(record.telemetry), `${game}/${mode}`)
      assert.doesNotThrow(() => validateRunEvidence(record), `${game}/${mode}`)
    }
  }
})
test('Numbers caps end on a winning answer, keep first-to-last edit durations, and preserve old formulas', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    let state = transition({ ...initialState, difficulty }, { type: 'start', now: 0, random: () => 0.5 })
    const c = createEvidence(0)
    const step = (action: Parameters<typeof transition>[1]) => {
      const next = transition(state, action)
      numbersObserve(state, next, action, c)
      state = next
    }
    for (let i = 0; i < maximumRounds[difficulty]; i++) {
      step({ type: 'tick', now: state.deadline })
      if (state.stage === 'retain') step({ type: 'tick', now: state.deadline })
      const now = state.startedAt + state.elapsedMs
      step({ type: 'answer', now: now + 1, value: '0' })
      step({ type: 'answer', now: now + 101, value: state.numbers[state.selected] })
      step({ type: 'confirm', now: now + 300 })
    }
    assert.equal(state.phase, 'final')
    assert.equal(state.reason, 'cap')
    assert.equal(score(state.completedRounds, difficulty), maxPoints[difficulty])
    assert(c.evidence.typing!.every(row => row[1] === 100 && row[2] === 2))
    const record = { ...result(state), runId: crypto.randomUUID(), completedAt: new Date().toISOString(), antiCheatVersion: 1 as const, telemetry: c.evidence }
    assert(validateRecord(record))
    validateRunEvidence(record)
    assert.equal(score(100, difficulty, 3), 100 * (difficulty === 'normal' ? 3 : difficulty === 'hard' ? 4 : 6))
  }
})
test('malformed, missing, oversized and inconsistent evidence is rejected without changing score validation', async () => {
  const { record } = await evidenceFixture('speed/spam')
  assert.throws(() => validateRunEvidence({ ...record, telemetry: undefined }))
  assert.throws(() => validateRunEvidence({ ...record, telemetry: { clicks: [-1] } }))
  assert.throws(() => validateRunEvidence({ ...record, telemetry: { clicks: [0, 2, 1] } }))
  assert.throws(() => validateRunEvidence({ ...record, telemetry: { ...record.telemetry, incorrect: 1 } }))
  assert.throws(() => validateRunEvidence({ ...record, telemetry: { ...record.telemetry, overflow: true } }))
  assert(!validEvidence({ bot: false }))
})

test('physical evidence cannot contradict target spawns, tracking geometry or total rotations', async () => {
  const range = (await evidenceFixture('aim/range')).record
  assert.throws(() => validateRunEvidence({ ...range, details: { attempts: 20, durationMs: 0, hitTargets: Array(20).fill({ travelMs: 700, radius: 3 / 32 }) }, telemetry: { clicks: Array(20).fill(0), center: [20, 20], earlyHits: 20 } }))
  const tracking = (await evidenceFixture('aim/tracking')).record
  assert.throws(() => validateRunEvidence({ ...tracking, telemetry: { ...tracking.telemetry, tracking: [1e9, 15000] } }))
  const rotation = (await evidenceFixture('speed/rotation')).record
  assert.throws(() => validateRunEvidence({ ...rotation, telemetry: { ...rotation.telemetry, rotation: [[0, 0], [10000, 1e9]] } }))
})

test('Timing input after the final deadline is ignored by the evidence collector', async () => {
  const { initialState: initial, transition: step, duration } = await import('../src/games/timing/basic/logic.ts')
  const { observe } = await import('../src/games/timing/basic/telemetry.ts')
  const state = step(initial, { type: 'start', now: 0, random: () => 0.5 })
  const action = { type: 'input' as const, now: duration(state.spawns, state.difficulty) + 1 }
  const collector = createEvidence(0)
  observe(state, step(state, action), action, collector)
  assert.deepEqual(collector.evidence.clicks, [])
})

test('Cups finishes every hardcap after its reveal, with valid terminal-win evidence and historical scores intact', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    let state = cupsTransition({ ...cupsInitial, difficulty }, { type: 'start', now: 0, random: () => 0.5 })
    const c = createEvidence(0)
    const step = (action: Parameters<typeof cupsTransition>[1]) => {
      const next = cupsTransition(state, action)
      cupsObserve(state, next, action, c)
      state = next
    }
    while (state.phase === 'active') {
      if (state.stage === 'choose') step({ type: 'input', now: state.elapsedMs + 1, id: state.asked === 'gray' ? state.gray : state.red!, round: state.wins })
      else step({ type: 'tick', now: state.deadline, random: () => 0.5 })
    }
    assert.equal(state.wins, maximumWins[difficulty])
    assert.equal(cupsScore(state.wins, difficulty), cupsCaps[difficulty])
    const record = { ...cupsResult(state), runId: crypto.randomUUID(), completedAt: new Date().toISOString(), antiCheatVersion: 1 as const, telemetry: c.evidence }
    assert(cupsValid(record))
    validateRunEvidence(record)
    assert(cupsScore(state.wins + 10, difficulty, 3) > cupsCaps[difficulty])
  }
})
