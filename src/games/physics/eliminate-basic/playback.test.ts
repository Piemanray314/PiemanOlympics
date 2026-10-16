import assert from 'node:assert/strict'
import test from 'node:test'
import { createSetup, transition } from './logic.ts'
import { initializePhysics, replay } from './physics.ts'
import { canViewReplay, Playback, REPLAY_WARNING } from './playback.ts'

test('replays enter only from difficulty select, reject reentry/start, and return to the same difficulty', () => {
  const title = { phase: 'title', difficulty: 'hard' } as const
  const watching = transition(title, { type: 'replay' })
  assert.equal(watching.phase, 'replay')
  assert.deepEqual(transition(watching, { type: 'start' }), watching)
  assert.deepEqual(transition(watching, { type: 'difficulty', difficulty: 'normal' }), watching)
  assert.deepEqual(transition(watching, { type: 'menu' }), title)
  for (const phase of ['title', 'active', 'replay', 'final']) assert.equal(canViewReplay(phase), phase === 'title')
  assert.equal(REPLAY_WARNING, 'Replays can only be viewed on the difficulty select screen.')
  assert.equal(transition({ phase: 'active', difficulty: 'hard' }, { type: 'replay' }).phase, 'active')
})

test('visible playback applies exact launch ticks, matches headless replay and holds the last frame for two seconds', async () => {
  await initializePhysics()
  const definition = createSetup()
  const shots = [
    { tick: 0, radius: 4, massIndex: 6, start: { x: 25, y: 30 }, release: { x: 15, y: 30 } },
    { tick: 120, radius: 2, massIndex: 0, start: { x: 125, y: 20 }, release: { x: 130, y: 20 } },
  ]
  const player = new Playback(definition, shots, 120)
  try {
    assert.equal(player.shotsPlayed, 1)
    assert(!player.exitDue(0))
    for (let i = 0; i < 119; i++) player.step()
    assert.equal(player.shotsPlayed, 1)
    assert(!player.finished)
    player.step()
    assert.equal(player.shotsPlayed, 2)
    assert(player.finished)
    assert.deepEqual(player.simulation.signature(), await replay(definition, shots, 120))
    assert(!player.exitDue(5000))
    assert(!player.exitDue(6999))
    assert(player.exitDue(7000))
    player.step()
    assert.equal(player.simulation.tick, 120)
  } finally { player.free(); player.free() }
  player.step()
  assert.equal(player.simulation.objects.size, 0)
  assert(!player.exitDue(10000))
})

test('zero-step replays still hold their final frame, and invalid inputs cannot allocate a lasting world', async () => {
  await initializePhysics()
  const definition = createSetup()
  const player = new Playback(definition, [], 0)
  assert(player.finished)
  assert(!player.exitDue(0))
  assert(player.exitDue(2000))
  player.free()
  const shot = { tick: 0, radius: 4, massIndex: 2, start: { x: 75, y: 75 }, release: { x: 65, y: 75 } }
  assert.throws(() => new Playback(definition, [shot], 1), /obstructed/)
  assert.throws(() => new Playback(definition, [], -1), /invalid/)
  assert.throws(() => new Playback(definition, [{ ...shot, tick: 2 }], 1), /invalid/)
})
