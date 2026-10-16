import assert from 'node:assert/strict'
import test from 'node:test'
import { explosionPower, settings, shotCost, validSetup, validShot } from './eliminateLogic.ts'
import type { Setup, Shot } from './eliminateLogic.ts'
import { initializePhysics, replay, Simulation } from './eliminatePhysics.ts'
import { Playback } from './eliminatePlayback.ts'

const setup: Setup = {
  settings: { ...settings, gravity: 0 },
  level: { id: 'explosion-fixture', platforms: [{ x: 80, y: 50, width: 4, height: 60 }], blocks: [{ x: 65, y: 33, width: 4, height: 4, density: 0.5 }] },
}
const shot: Shot = { tick: 0, radius: 6, massIndex: 3, explosive: true, start: { x: 20, y: 50 }, release: { x: -30, y: 50 } }

test('explosion strength grows with combined cost, retains ordinary cost and requires a captured model', () => {
  assert.equal(shotCost(shot), 40)
  assert.equal(shotCost({ ...shot, explosive: undefined } as Shot), 40)
  assert(validSetup(setup))
  assert(validShot(shot))
  assert(!validShot({ ...shot, explosive: 'true' }))
  const oldSettings = { ...settings }
  delete oldSettings.explosionModel
  assert.equal(validShot(shot, oldSettings), false)
  assert(validShot({ ...shot, explosive: undefined }, oldSettings))
  assert(!validSetup({ ...setup, settings: { ...settings, explosionModel: 3 } }))
  const low = explosionPower(1)
  const mid = explosionPower(35)
  const high = explosionPower(400)
  assert(low.radius < mid.radius && mid.radius < high.radius)
  assert(low.impulse < mid.impulse / 1000)
  assert(high.impulse > mid.impulse * 100)
  assert.equal(mid.radius, 20)
  assert.equal(mid.impulse, 3600)
  for (const cost of [1, 30, 35, 40, 400]) {
    const original = explosionPower(cost, { ...settings, explosionModel: 1 })
    const current = explosionPower(cost)
    assert.equal(current.radius, original.radius)
    assert.equal(current.impulse, original.impulse * 2)
  }
})

test('captured model 1 retains its original blast and model 2 doubles the actual applied impulse', async () => {
  await initializePhysics()
  const velocities = []
  for (const model of [1, 2] as const) {
    const definition = structuredClone(setup)
    definition.settings.explosionModel = model
    assert(validSetup(definition))
    assert(validShot(shot, definition.settings))
    const simulation = new Simulation(definition)
    try {
      assert(simulation.launch(shot))
      while (!simulation.explosions().length && simulation.tick < 60) simulation.step()
      assert.equal(simulation.explosions().length, 1)
      const target = [...simulation.objects.values()].find(o => o.kind === 'block')!
      velocities.push({ ...target.body.linvel() })
      assert.deepEqual(await replay(definition, [shot], simulation.tick), simulation.signature())
    } finally { simulation.free() }
  }
  assert(Math.abs(velocities[0].x) > 0)
  assert(Math.abs(velocities[1].x - velocities[0].x * 2) < 0.0001)
  assert(Math.abs(velocities[1].y - velocities[0].y * 2) < 0.0001)
})

test('first platform contact consumes the explosive ball once, pushes nearby blocks and replays exactly', async () => {
  await initializePhysics()
  const simulation = new Simulation(setup)
  try {
    assert(simulation.launch(shot))
    assert.equal(simulation.explosions().length, 0)
    let contacts = 0
    for (let tick = 0; tick < 60; tick++) {
      const before = simulation.explosions().length
      simulation.step()
      if (simulation.explosions().length > before) contacts++
    }
    assert.equal(contacts, 1)
    assert.equal(simulation.views().filter(o => o.kind === 'ball').length, 0)
    const block = [...simulation.objects.values()].find(o => o.kind === 'block')!
    assert(Math.abs(block.body.linvel().x) + Math.abs(block.body.linvel().y) > 0)
    assert.equal(simulation.explosions().length, 0, 'visual effects expire in simulation ticks')
    assert.equal(simulation.totalCost, 40)
    const expected = simulation.signature()
    assert.deepEqual(await replay(setup, [shot], simulation.tick), expected)
    const player = new Playback(setup, [shot], simulation.tick)
    try {
      while (!player.finished) player.step()
      assert.deepEqual(player.simulation.signature(), expected)
    } finally { player.free() }
  } finally { simulation.free(); simulation.free() }
})

test('normal shots in old setup snapshots retain identical physics and never explode', async () => {
  await initializePhysics()
  const old = structuredClone(setup)
  delete old.settings.explosionModel
  const ordinary = { ...shot }
  delete ordinary.explosive
  const previous = await replay(old, [ordinary], 60)
  assert.deepEqual(await replay(setup, [ordinary], 60), previous)
  assert.equal(previous.objects.filter(o => o.kind === 'ball').length, 1)
})

test('simultaneous explosive contacts each fire once in creation order and reject obstructed shots without charging', async () => {
  await initializePhysics()
  const simulation = new Simulation(setup)
  const shots: Shot[] = [
    { tick: 0, radius: 2, massIndex: 0, explosive: true, start: { x: 40, y: 80 }, release: { x: -10, y: 80 } },
    { tick: 0, radius: 2, massIndex: 0, explosive: true, start: { x: 70, y: 80 }, release: { x: 120, y: 80 } },
  ]
  try {
    for (const s of shots) assert(simulation.launch(s))
    assert(!simulation.launch(shots[0]))
    assert.equal(simulation.totalCost, 2)
    for (let tick = 0; tick < 8; tick++) simulation.step()
    assert.equal(simulation.explosions().length, 2)
    assert.equal(simulation.views().filter(o => o.kind === 'ball').length, 0)
    assert.deepEqual(await replay(setup, shots, simulation.tick), simulation.signature())
  } finally { simulation.free() }
})
