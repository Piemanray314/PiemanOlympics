import assert from 'node:assert/strict'
import test from 'node:test'
import { averageReaction, finalScore, initialState, quadrantAtPoint, reactionAwardTenths, roundHalfAwayFromZero, runningTenths, transition, type Difficulty, type QuadrantState, type Quadrant } from './logic.ts'

test('legacy Quadrant version 1 anchors, linear interpolation, and mode bonuses', () => {
  const values = [[0, 110], [100, 110], [120, 105], [140, 100], [145, 95], [150, 90], [160, 80], [167.5, 75], [175, 70], [182.5, 65], [190, 60], [200, 55], [210, 50], [225, 45], [240, 40], [270, 35], [300, 30], [325, 25], [350, 20], [375, 15], [400, 10], [425, 5], [450, 0], [500, -10], [1000, -110]]
  for (const [ms, tenths] of values) {
    assert.equal(reactionAwardTenths(ms, 'normal', 1), tenths)
    assert.equal(reactionAwardTenths(ms, 'hard', 1), tenths + 20)
    assert.equal(reactionAwardTenths(ms, 'pieman', 1), tenths + 40)
  }
  for (const [mode, maximum] of [['normal', 55], ['hard', 65], ['pieman', 75]] as const) assert.equal(reactionAwardTenths(100, mode) * 5 / 10, maximum)
  for (const bad of [-1, NaN, Infinity]) assert.throws(() => reactionAwardTenths(bad, 'normal', 1))
})

test('Quadrant rounds halfway awards away from zero and preserves negative totals', () => {
  assert.equal(roundHalfAwayFromZero(-0.5), -1)
  assert.equal(roundHalfAwayFromZero(0.5), 1)
  assert.equal(reactionAwardTenths(102, 'normal', 1), 110)
  assert.equal(reactionAwardTenths(102.001, 'normal', 1), 109)
  assert.equal(reactionAwardTenths(452.5, 'normal', 1), -1)
  assert.equal(reactionAwardTenths(512.5, 'normal', 1), -13)
  assert.equal(reactionAwardTenths(512.499, 'normal', 1), -12)
  const rounds = [{ reactionMs: 452.5, awardTenths: -1, penaltyPoints: 2, targetQuadrant: 0 as const }]
  assert.equal(runningTenths(rounds, 1), -31)
  assert.equal(finalScore(rounds), 0)
})

test('pointer coordinates map to four quadrants, with unambiguous midlines and bounds', () => {
  for (const [x, y, quadrant] of [[25, 25, 0], [75, 25, 1], [25, 75, 2], [75, 75, 3], [50, 0, 1], [0, 50, 2], [50, 50, 3]]) assert.equal(quadrantAtPoint(x, y, 100, 100), quadrant)
  for (const [x, y, width, height] of [[-1, 0, 100, 100], [100, 0, 100, 100], [0, 100, 100, 100], [0, 0, 0, 100], [NaN, 0, 100, 100]]) assert.equal(quadrantAtPoint(x, y, width, height), null)
})

function completeRound(state: QuadrantState, quadrant: Quadrant = 2, ms = 229.123456): QuadrantState {
  return transition(transition(state, { type: 'red', now: 1000, quadrant }), { type: 'input', now: 1000 + ms, quadrant })
}

test('early and wrong clicks share penalties; only red ends the round and wrong clicks do not reset onset', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as Difficulty[]) {
    let state = transition(initialState(difficulty), { type: 'start' })
    state = transition(state, { type: 'input', now: 0, quadrant: 1 })
    state = transition(state, { type: 'red', now: 1000, quadrant: 2 })
    for (const quadrant of [0, 1, 3] as Quadrant[]) state = transition(state, { type: 'input', now: 1100, quadrant })
    assert.equal(state.phase, 'red')
    assert.equal(state.redOnset, 1000)
    assert.equal(state.targetQuadrant, 2)
    assert.equal(state.rounds.length, 0)
    assert.equal(state.penaltyPoints, difficulty === 'pieman' ? 8 : 4)
    const finished = transition(state, { type: 'input', now: 1229.123456, quadrant: 2 })
    assert.equal(finished.phase, 'round-result')
    assert.equal(finished.rounds[0].reactionMs, 1229.123456 - 1000)
    assert.equal(finished.rounds[0].penaltyPoints, state.penaltyPoints)
    assert.equal(transition(finished, { type: 'input', now: 1400, quadrant: 2 }), finished)
  }
})

test('five rounds exactly, safe continuation, restart, and Return to title', () => {
  let state = initialState('hard')
  assert.equal(transition(state, { type: 'input', now: 0, quadrant: 0 }), state)
  state = transition(state, { type: 'start' })
  assert.equal(transition(state, { type: 'start' }), state)
  assert.equal(transition(state, { type: 'difficulty', difficulty: 'normal' }), state)
  for (let i = 0; i < 5; i++) {
    state = completeRound(state, (i % 4) as Quadrant)
    assert.equal(state.phase, i < 4 ? 'round-result' : 'final')
    assert.equal(state.rounds.length, i + 1)
    if (i < 4) {
      state = transition(state, { type: 'continue' })
      assert.equal(state.penaltyPoints, 0)
      assert.equal(transition(state, { type: 'continue' }), state)
    }
  }
  assert.equal(averageReaction(state.rounds), state.rounds[0].reactionMs)
  assert.equal(transition(state, { type: 'continue' }), state)
  assert.deepEqual(transition(state, { type: 'menu' }), initialState('hard'))
  const restarted = transition(state, { type: 'start' })
  assert.deepEqual(restarted.rounds, [])
  assert.equal(restarted.phase, 'waiting')
})

test('interruption discards active penalties and target; explicit retry preserves completed rounds', () => {
  let state = completeRound(transition(initialState(), { type: 'start' }))
  state = transition(state, { type: 'continue' })
  state = transition(state, { type: 'input', now: 0, quadrant: 0 })
  for (const active of [state, transition(state, { type: 'red', now: 1000, quadrant: 3 })]) {
    const interrupted = transition(active, { type: 'interrupt' })
    assert.equal(interrupted.phase, 'interrupted')
    assert.equal(interrupted.penaltyPoints, 0)
    assert.equal(interrupted.redOnset, null)
    assert.equal(interrupted.targetQuadrant, null)
    assert.deepEqual(interrupted.rounds, state.rounds)
    assert.equal(transition(interrupted, { type: 'input', now: 2000, quadrant: 3 }), interrupted)
    const retry = transition(interrupted, { type: 'retry' })
    assert.equal(retry.phase, 'waiting')
    assert.equal(retry.rounds.length, 1)
  }
})
