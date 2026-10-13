import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, makeBoard, maxPoints, maximumRounds, score, sizeFor, transition } from './logic.ts'

test('Counting grids grow at approved rounds, softcaps retain tenths, and Pieman expands through 9x9', () => {
  assert.deepEqual([1, 3, 10, 24].map(r => sizeFor(r, 'normal')), [4, 5, 6, 7])
  assert.equal(sizeFor(19, 'hard'), 6)
  assert.equal(sizeFor(20, 'hard'), 7)
  assert.equal(sizeFor(6, 'pieman'), 5)
  assert.equal(sizeFor(7, 'pieman'), 6)
  assert.equal(sizeFor(62, 'pieman'), 9)
  assert.equal(score(21, 'normal'), 60.3)
  assert.equal(score(21, 'hard'), 80.4)
  assert.equal(score(21, 'pieman'), 120.6)
  assert.deepEqual(['normal', 'hard', 'pieman'].map(m => maxPoints(m as 'normal')), [78.6, 98.8, 145.2])
})

test('Normal jitter stays within two squares while Hard retains three, with final Normal saturation at round 82', () => {
  const worst = () => 0.999999
  assert.equal(makeBoard(1, 'normal', worst).correct, '12')
  assert.equal(makeBoard(1, 'hard', worst).correct, '15')
  let draw = 0
  const lowest = () => draw++ === 0 ? 0 : 0.999999
  assert.equal(makeBoard(81, 'normal', lowest).correct, '48')
  draw = 0
  assert.equal(makeBoard(82, 'normal', lowest).correct, '49')
})
test('Counting uses the five-second absolute answer deadline and strictly numeric answers', () => {
  let state = transition(initialState, { type: 'start', now: 10, random: () => 0 })
  state = transition(state, { type: 'answer', value: '10', now: 1010 })
  assert.equal(state.answer, '')
  state = transition(state, { type: 'answer', value: '1x0', now: 3010 })
  assert.equal(state.answer, '10')
  assert.equal(state.deadline, 8010)
  assert.equal(transition(state, { type: 'confirm', now: 8010 }).cleared, 1)
  const delayed = transition(state, { type: 'tick', now: 99000, random: () => 0 })
  assert.equal(delayed.cleared, 1)
  assert.equal(delayed.stage, 'blank')
  assert.equal(delayed.delayMs, 90990)
})
test('Counting only ends on a saturated final board, with correct per-color counts', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    let now = 0
    let state = transition({ ...initialState, difficulty }, { type: 'start', now, random: () => 0.75 })
    while (state.phase === 'active') {
      now += 3000
      state = transition(state, { type: 'answer', now, value: state.correct })
      state = transition(state, { type: 'confirm', now: ++now, random: () => 0.75 })
      assert.ok(state.cleared <= maximumRounds[difficulty])
    }
    assert.equal(state.reason, 'saturated')
    assert.ok(state.colors.every(c => c !== 'white'))
    assert.equal(state.size, difficulty === 'pieman' ? 9 : 7)
    assert.equal(transition(state, { type: 'confirm', now: now + 1 }), state)
    assert.equal(transition(state, { type: 'menu' }).cleared, 0)
  }
  const hard = makeBoard(10, 'hard', () => 0)
  assert.equal(hard.correct, '0')
  assert.ok(hard.colors.every(c => c === 'lime'))
  assert.ok(makeBoard(9, 'hard', () => 0).colors.every(c => c !== 'lime'))
})

test('Counting accepts only the answer stored before the deadline and ignores late corrections', () => {
  const started = transition(initialState, { type: 'start', now: 0, random: () => 0 })
  const correct = transition(started, { type: 'answer', now: 7999, value: started.correct })
  const accepted = transition(correct, { type: 'answer', now: 8000, value: '999' })
  assert.equal(accepted.cleared, 1)
  assert.equal(accepted.automaticRounds, 1)
  assert.equal(accepted.stage, 'blank')
  assert.equal(accepted.answer, '')
  const empty = transition(started, { type: 'answer', now: 8000, value: started.correct })
  assert.equal(empty.reason, 'timeout')
  assert.equal(empty.cleared, 0)
  assert.equal(empty.answer, '')
  const wrong = transition(started, { type: 'answer', now: 7999, value: '999' })
  assert.equal(transition(wrong, { type: 'tick', now: 10000 }).reason, 'timeout')
})

test('automatic deadline wins can finish a saturated board and delayed callbacks do not skip the next board', () => {
  let now = 0
  let state = transition({ ...initialState, difficulty: 'pieman' }, { type: 'start', now, random: () => 0.75 })
  for (let round = 1; round <= 62; round++) {
    state = transition(state, { type: 'answer', now: now + 3000, value: state.correct })
    now += 8000
    state = transition(state, { type: 'tick', now, random: () => 0.75 })
    assert.equal(state.cleared, round)
    assert.equal(state.automaticRounds, round)
  }
  assert.equal(state.phase, 'final')
  assert.equal(state.reason, 'saturated')
  assert.equal(state.delayMs, 0)
  assert.equal(state.elapsedMs, 496000)
})
