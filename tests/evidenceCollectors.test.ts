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
import { initialState as spamInitial, transition as spamTransition } from '../src/games/speed/spam/logic.ts'
import { observe as spamObserve } from '../src/games/speed/spam/telemetry.ts'
import { initialState as alternateInitial, transition as alternateTransition } from '../src/games/speed/alternate/logic.ts'
import { observe as alternateObserve } from '../src/games/speed/alternate/telemetry.ts'
import { initialState as imposterInitial, transition as imposterTransition } from '../src/games/color/imposter/logic.ts'
import { observe as imposterObserve } from '../src/games/color/imposter/telemetry.ts'
import { initialState as rangeInitial, transition as rangeTransition, targetPosition } from '../src/games/aim/range/logic.ts'
import { observe as rangeObserve } from '../src/games/aim/range/telemetry.ts'
import { result as rangeResult, validateRecord as rangeValid } from '../src/games/aim/range/records.ts'
import { minimumRunDuration } from '../worker/runDuration.ts'
import { behavioralFlags } from '../src/data/antiCheatFlags.ts'

test('all game-specific collectors produce complete server-valid evidence in every difficulty', async () => {
  for (const game of ['speed/match-remove', 'speed/spam', 'speed/rotation', 'speed/alternate', 'speed/compare', 'aim/speed-aim', 'aim/precision', 'aim/range', 'aim/tracking', 'memory/numbers', 'memory/position', 'memory/grid', 'memory/absolution', 'focus/cups', 'color/imposter', 'timing/basic', 'timing/stopwatch', 'timing/metronome']) {
    for (const mode of ['normal', 'hard', 'pieman']) {
      const { record } = await evidenceFixture(game, mode)
      assert(validEvidence(record.telemetry), `${game}/${mode}`)
      assert.doesNotThrow(() => validateRunEvidence(record, true), `${game}/${mode}`)
    }
  }
})

test('Spam pairs only observed presses, ignores repeats/cancellation/blur and excludes releases at the deadline', () => {
  let state = spamTransition(spamInitial, { type: 'start' })
  const c = createEvidence(1000)
  const step = (action: Parameters<typeof spamTransition>[1]) => {
    const next = spamTransition(state, action)
    spamObserve(state, next, action, c)
    state = next
  }
  step({ type: 'input', now: 5000, token: 'key:KeyA', pressToken: 'key:KeyA' })
  step({ type: 'input', now: 5001, token: 'key:KeyA', pressToken: 'key:KeyA', repeat: true })
  const beforeRelease = state
  step({ type: 'press-end', token: 'key:KeyA', now: 5039.999 })
  assert.equal(state, beforeRelease, 'Release measurements do not alter gameplay or scoring')
  assert(Math.abs(c.evidence.presses![0][1] - 39.999) < 1e-9)
  step({ type: 'press-end', token: 'key:KeyA', now: 5040 })
  step({ type: 'input', now: 5100, token: 'key:KeyB', pressToken: 'key:KeyB' })
  step({ type: 'press-end', token: 'key:KeyB', now: 5120 })
  assert.equal(c.evidence.clicks!.length, 1, 'A different locked input is ignored')
  step({ type: 'input', now: 5200, token: 'key:KeyA', pressToken: 'key:KeyA' })
  step({ type: 'press-end', token: 'key:KeyA', now: 5220, cancelled: true })
  step({ type: 'input', now: 5300, token: 'key:KeyA', pressToken: 'key:KeyA' })
  step({ type: 'press-reset' })
  step({ type: 'press-end', token: 'key:KeyA', now: 5320 })
  step({ type: 'input', now: 5400, token: 'key:KeyA', pressToken: 'key:KeyA' })
  step({ type: 'press-end', token: 'key:KeyA', now: 15000 })
  step({ type: 'tick', now: 15000 })
  step({ type: 'press-end', token: 'key:KeyA', now: 15001 })
  assert.equal(c.evidence.presses!.length, 1)
})

test('Alternate pointer releases can complete in a different order and preserve click-index identity', () => {
  let state = alternateTransition(alternateInitial, { type: 'start', now: 1000 })
  const c = createEvidence(1000)
  const step = (action: Parameters<typeof alternateTransition>[1]) => {
    const next = alternateTransition(state, action)
    alternateObserve(state, next, action, c)
    state = next
  }
  step({ type: 'input', now: 3000, zone: state.red, point: [1, 1], pressToken: 'pointer:1' })
  step({ type: 'input', now: 3010, zone: state.red, point: [2, 2], pressToken: 'pointer:2' })
  step({ type: 'press-end', token: 'pointer:2', now: 3020 })
  step({ type: 'press-end', token: 'pointer:1', now: 3040 })
  assert.deepEqual(c.evidence.presses, [[1, 10], [0, 40]])
  assert(validEvidence(c.evidence))
  assert.equal(state.correct, 2)
  const fresh = createEvidence(5000)
  alternateObserve(state, state, { type: 'press-end', token: 'pointer:1', now: 5001 }, fresh)
  assert.deepEqual(fresh.evidence.presses, [], 'A new run cannot pair a stale release')
})

test('Imposter center evidence uses a circular 10%-of-full-width radius and ignores stale/frozen/deadline inputs', () => {
  let state = imposterTransition(imposterInitial(), { type: 'start', now: 0 }, () => 0.5)
  const c = createEvidence(0)
  const step = (action: Parameters<typeof imposterTransition>[1]) => {
    const next = imposterTransition(state, action, () => 0.5)
    imposterObserve(state, next, action, c)
    state = next
  }
  for (const [i, point] of ([[0.5, 0.5], [0.6, 0.5], [0.59, 0.59]] as const).entries()) {
    step({ type: 'input', now: (i + 1) * 1000, cell: state.board!.targets[0].cell, board: state.board!.number, point })
  }
  assert.deepEqual(c.evidence.center, [2, 3], 'A point inside the center square but outside its circle is excluded')
  step({ type: 'input', now: 3100, cell: state.board!.targets[0].cell, board: state.board!.number - 1, point: [0.5, 0.5] })
  const wrong = Array.from({ length: 16 }, (_, i) => i).find(cell => cell !== state.board!.targets[0].cell)!
  step({ type: 'input', now: 3200, cell: wrong, board: state.board!.number, point: [0.5, 0.5] })
  step({ type: 'input', now: 3300, cell: wrong, board: state.board!.number, point: [0.5, 0.5] })
  step({ type: 'input', now: 30000, cell: wrong, board: state.board!.number, point: [0.5, 0.5] })
  assert.deepEqual(c.evidence.center, [3, 4])
  assert.equal(c.evidence.clicks!.length, 4)
})

test('server evidence validates release indexes, raw durations, geometry totals and the current-client requirement', async () => {
  const { record } = await evidenceFixture('speed/spam')
  for (const presses of [[[0, -1]], [[0, NaN]], [[0.5, 20]], [[1000, 20]], [[0, 20], [0, 30]], [[0, 10000]]] as [number, number][][]) {
    assert.throws(() => validateRunEvidence({ ...record, telemetry: { ...record.telemetry, presses } }, true))
  }
  const legacy = { ...record, telemetry: { ...record.telemetry } }
  delete legacy.telemetry.presses
  assert.doesNotThrow(() => validateRunEvidence(legacy))
  assert.throws(() => validateRunEvidence(legacy, true), /Refresh/)
  const imposter = (await evidenceFixture('color/imposter')).record
  assert.throws(() => validateRunEvidence({ ...imposter, telemetry: { ...imposter.telemetry, center: [2, 1] } }, true))
  const oldImposter = { ...imposter, telemetry: { ...imposter.telemetry } }
  delete oldImposter.telemetry.center
  assert.doesNotThrow(() => validateRunEvidence(oldImposter))
  assert.throws(() => validateRunEvidence(oldImposter, true), /refresh/)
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

test('Range collects the 200ms spawn window and accepts legitimate non-early hits before 500ms', () => {
  for (const age of [200, 200.001, 300, 500]) {
    let state = rangeTransition(rangeInitial, { type: 'start', now: 0, area: { width: 1.5, height: 1 }, random: () => 0.5 })
    const c = createEvidence(0)
    const step = (action: Parameters<typeof rangeTransition>[1]) => {
      const next = rangeTransition(state, action)
      rangeObserve(state, next, action, c)
      state = next
    }
    step({ type: 'input', now: age, point: targetPosition(state.targets[0], age, state.area), random: () => 0.5 })
    for (let i = 1; i < 20; i++) step({ type: 'input', now: age, point: { x: 0, y: 0 }, random: () => 0.5 })
    const record = { ...rangeResult(state), antiCheatVersion: 1 as const, telemetry: c.evidence, runId: crypto.randomUUID(), completedAt: new Date().toISOString() }
    assert(rangeValid(record))
    assert.equal(c.evidence.earlyHits, Number(age <= 200))
    assert.doesNotThrow(() => validateRunEvidence(record, true))
    assert.equal(minimumRunDuration(record), Math.floor(age))
    assert.deepEqual(behavioralFlags({ ...record, telemetry: { ...record.telemetry, clicks: [] } }), [], 'One early hit cannot meet the five/eight-hit thresholds')
    if (age > 200) assert.throws(() => validateRunEvidence({ ...record, details: { ...record.details, durationMs: 199 }, telemetry: { ...c.evidence, clicks: Array(20).fill(199) } }), /spawns/)
  }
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
