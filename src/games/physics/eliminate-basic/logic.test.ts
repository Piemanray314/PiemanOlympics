import assert from 'node:assert/strict'
import test from 'node:test'
import { cost, createSetup, difficulties, massMultipliers, optionCosts, points, precise, settings, setup, shotCost, validSetup, validShot, velocity } from './logic.ts'
import { initializePhysics, replay, Simulation } from './physics.ts'

test('points have the approved cost anchors, one point per cost difference and a zero floor', () => {
  for (const [mode, anchor, earned, maximum] of [['normal', 15, 60, 75], ['hard', 25, 80, 105], ['pieman', 35, 100, 135]] as const) {
    assert.equal(points(mode, anchor), earned)
    assert.equal(points(mode, anchor + 1), earned - 1)
    assert.equal(points(mode, anchor - 1), earned + 1)
    assert.equal(points(mode, 0), maximum)
    assert.equal(points(mode, maximum - 1), 1)
    assert.equal(points(mode, maximum), 0)
    assert.equal(points(mode, 10000), 0)
  }
})

test('prototype radius cost and opposite pullback have stable bounds without snapping to the building grid', () => {
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8].map(r => cost(r)), [1, 2, 3, 5, 8, 12, 20])
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8].map(r => cost(r, 'fibonacci')), [2, 3, 5, 8, 13, 21, 34])
  assert.equal(cost(4, 'square'), 16)
  assert.equal(cost(8, 'square'), 64)
  assert.deepEqual(precise({ x: 12.345678, y: 78.912345 }), { x: 12.3457, y: 78.9123 })
  const shot = { tick: 0, radius: 4, massIndex: 2, start: { x: 25, y: 50 }, release: { x: 15, y: 60 } }
  assert(validShot(shot))
  assert.deepEqual(velocity(shot), { x: 50, y: -50 })
  assert.deepEqual(velocity({ ...shot, release: { x: -500, y: 50 } }), { x: 250, y: 0 })
  for (const invalid of [{ ...shot, radius: 9 }, { ...shot, radius: 2.5 }, { ...shot, tick: -1 }, { ...shot, release: shot.start }, { ...shot, start: { x: 0, y: 50 } }]) assert(!validShot(invalid))
  for (const massIndex of [undefined, -1, 7, 1.5, NaN]) assert(!validShot({ ...shot, massIndex }))
  for (const radius of [2, 3, 4, 5, 6, 7, 8]) {
    for (let massIndex = 0; massIndex < 7; massIndex++) assert.equal(shotCost({ radius, massIndex }), optionCosts[radius - 2] * optionCosts[massIndex])
  }
})

test('seven mass choices multiply original ball mass, charge their product cost and replay exactly', async () => {
  assert.deepEqual(massMultipliers, [0.2, 0.5, 1, 1.5, 3, 8, 25])
  await initializePhysics()
  const s = new Simulation()
  const shots = massMultipliers.map((_, massIndex) => ({ tick: 0, radius: 4, massIndex, start: { x: 15 + massIndex * 18, y: 20 }, release: { x: 10 + massIndex * 18, y: 20 } }))
  try {
    for (const shot of shots) {
      assert(s.launch(shot))
      const ball = [...s.objects.values()].at(-1)!
      assert(Math.abs(ball.body.mass() - Math.PI * 16 * massMultipliers[shot.massIndex]) < 0.0001)
    }
    assert.equal(s.totalCost, 153)
    for (let i = 0; i < 600; i++) s.step()
    assert.deepEqual(await replay(setup, shots, s.tick), s.signature())
  } finally { s.free() }
  const legacy = createSetup()
  legacy.settings.costModel = 'fibonacci'
  const shot = { tick: 0, radius: 4, start: { x: 25, y: 50 }, release: { x: 15, y: 50 } }
  const original = new Simulation(legacy)
  try {
    assert(original.launch(shot))
    assert.equal(original.totalCost, 5)
    assert(Math.abs([...original.objects.values()].at(-1)!.body.mass() - Math.PI * 16) < 0.0001)
    assert.deepEqual(await replay(legacy, [shot], 0), original.signature())
  } finally { original.free() }
})

test('captured mass tables replay independently while original snapshots retain their original masses', async () => {
  await initializePhysics()
  const original = createSetup()
  delete original.settings.massMultipliers
  const explicit = structuredClone(original)
  explicit.settings.massMultipliers = [0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8]
  const shots = explicit.settings.massMultipliers.map((_, massIndex) => ({ tick: 0, radius: 4, massIndex, start: { x: 15 + massIndex * 18, y: 20 }, release: { x: 10 + massIndex * 18, y: 20 } }))
  const simulation = new Simulation(original)
  try {
    for (const shot of shots) {
      assert(simulation.launch(shot))
      assert(Math.abs([...simulation.objects.values()].at(-1)!.body.mass() - Math.PI * 16 * explicit.settings.massMultipliers[shot.massIndex]) < 0.0001)
    }
    for (let tick = 0; tick < 300; tick++) simulation.step()
    assert.deepEqual(await replay(explicit, shots, 300), simulation.signature())
    assert.deepEqual(await replay(original, shots, 300), simulation.signature())
  } finally { simulation.free() }
  for (const values of [[1], [0, 1, 1, 1, 1, 1, 1], [1, 1, 1, NaN, 1, 1, 1], Array(7)]) {
    const invalid = createSetup()
    invalid.settings.massMultipliers = values
    assert(!validSetup(invalid))
  }
})
test('live collision placement rejects platforms, blocks, balls and edges; invalid placement costs nothing', async () => {
  await initializePhysics()
  const s = new Simulation()
  try {
    assert(s.obstructed({ x: 75, y: 75 }, 4))
    assert(s.obstructed({ x: 75, y: 55 }, 4))
    assert(s.obstructed({ x: 1, y: 50 }, 4))
    assert(!s.obstructed({ x: 25, y: 50 }, 4))
    const shot = { tick: 0, radius: 4, massIndex: 2, start: { x: 25, y: 50 }, release: { x: 15, y: 50 } }
    assert(s.launch(shot))
    assert(s.obstructed(shot.start, 4))
    assert(!s.launch(shot))
    assert.equal(s.totalCost, 9)
    assert(!s.launch({ ...shot, tick: 1 }))
  } finally { s.free(); s.free() }
})
test('each difficulty replays exact body transforms after collisions with saved densities and costs', async () => {
  await initializePhysics()
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    const definition = createSetup(mode)
    const s = new Simulation(definition)
    try {
      const shot = { tick: 0, radius: 8, massIndex: 2, start: { x: 45, y: 50 }, release: { x: 0, y: 50 } }
      assert(s.launch(shot))
      for (let i = 0; i < 1200; i++) s.step()
      assert(s.cleared > 0)
      assert.deepEqual(await replay(definition, [shot], s.tick), s.signature())
      assert.deepEqual(await replay(structuredClone(definition), [structuredClone(shot)], s.tick), s.signature())
      await assert.rejects(replay(setup, [{ ...shot, start: { x: 75, y: 53 } }], 1200), /obstructed/)
      await assert.rejects(replay(setup, [shot], -1), /budget/)
      assert.equal(s.world.timestep, Math.fround(settings.dt))
    } finally { s.free() }
  }
})
test('the demo level can be completely eliminated by valid launch commands', async () => {
  await initializePhysics()
  const s = new Simulation()
  try {
    const shots = []
    let seed = 84653
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
    // A reproducible input fixture exercises a full clear, not an optimal strategy.
    for (let i = 0; i < 80 && s.remaining; i++) {
      const side = i % 2 ? 1 : -1
      const x = side === 1 ? 105 : 45
      const y = 25 + random() * 35
      const dx = side * (15 + random() * 35)
      const dy = -10 - random() * 40
      const shot = { tick: s.tick, radius: 8, massIndex: 2, start: precise({ x, y }), release: precise({ x: x + dx, y: y + dy }) }
      if (s.launch(shot)) shots.push(shot)
      for (let j = 0; j < 180 && s.remaining; j++) s.step()
    }
    assert.equal(s.remaining, 0)
    assert.equal(s.totalCost, shots.length * 60)
    assert.deepEqual(await replay(setup, shots, s.tick), s.signature())
  } finally { s.free() }
})

test('bridge stack has tall narrow supports, grid-aligned squares and difficulty materials throughout', async () => {
  await initializePhysics()
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    const definition = createSetup(mode)
    assert(validSetup(definition))
    const [left, right, beam, ...squares] = definition.level.blocks
    assert.equal(squares.length, 20)
    assert.deepEqual([left.x, right.x, left.y, right.y], [66, 84, 69, 69])
    for (const stud of [left, right]) assert.deepEqual([stud.width, stud.height, stud.material, stud.density], [2, 8, difficulties[mode].material, difficulties[mode].density])
    assert.deepEqual([beam.width, beam.height, beam.y, beam.material, beam.density], [20, 2, 64, difficulties[mode].material, difficulties[mode].density])
    const platform = definition.level.platforms[0]
    assert.equal(left.y + left.height / 2, platform.y - platform.height / 2)
    assert.equal(beam.y + beam.height / 2, left.y - left.height / 2)
    assert.equal(left.x - left.width / 2, beam.x - beam.width / 2)
    assert.equal(right.x + right.width / 2, beam.x + beam.width / 2)
    assert.equal(squares[0].y + squares[0].height / 2, beam.y - beam.height / 2)
    for (const [i, square] of squares.entries()) {
      assert.deepEqual([square.width, square.height, square.x - 2, square.y - 2], [4, 4, 67 + i % 4 * 4, 59 - Math.floor(i / 4) * 4])
      assert.equal(square.material, difficulties[mode].material)
      assert.equal(square.density, difficulties[mode].density)
    }
    const s = new Simulation(definition)
    try {
      const block = [...s.objects.values()].find(o => o.width === 4 && o.height === 4)!
      assert.equal(block.body.mass(), Math.fround(16 * difficulties[mode].density))
    } finally { s.free() }
  }
  const legacy = structuredClone(setup)
  delete legacy.settings.costModel
  delete legacy.settings.ballDensity
  for (const b of legacy.level.blocks) { delete b.density; delete b.material }
  assert(validSetup(legacy))
  const shot = { tick: 0, radius: 4, massIndex: 2, start: { x: 25, y: 50 }, release: { x: 15, y: 50 } }
  assert.equal((await replay(legacy, [{ ...shot, massIndex: undefined }], 120)).cost, 16)
})
