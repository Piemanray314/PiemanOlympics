import assert from 'node:assert/strict'
import test from 'node:test'
import { createSetup, level, points } from './logic.ts'
import { testLevelPhysics } from '../../../../tests/fixtures/eliminateLevels.ts'

testLevelPhysics(createSetup, points, [20, 30, 45], { explosive: true })

test('forty 4×4 blocks and double-size scenery retain thin platforms and eight-unit escape holes', () => {
  assert.equal(level.blocks.length, 40)
  assert.equal(new Set(level.blocks.map(b => b.x)).size, 5)
  assert.equal(new Set(level.blocks.map(b => b.y)).size, 8)
  assert(level.blocks.every(b => b.width === 4 && b.height === 4 && b.x + 2 <= 125))
  const [support, stop, base, left, right] = level.platforms
  assert.deepEqual([support.width, support.height, stop.width, stop.height, base.width, base.height], [40, 4, 8, 8, 60, 4])
  assert.equal(support.x - support.width / 2 - (base.x + base.width / 2), 40)
  assert.equal(stop.y + stop.height / 2, support.y - support.height / 2)
  assert.equal(Math.min(...level.blocks.map(b => b.y - b.height / 2)), 16)
  for (const wall of [left, right]) {
    assert.deepEqual([wall.width, wall.height], [4, 32])
    assert.equal(wall.y - 16, support.y - 2)
    assert.equal(base.y - 2 - (wall.y + 16), 8)
  }
})

test('the cup-to-platform gap is 40, 35 and 30 units without moving the stack or changing cup dimensions', () => {
  for (const [mode, gap] of [['normal', 40], ['hard', 35], ['pieman', 30]] as const) {
    const setup = createSetup(mode)
    const [support, stop, base, left, right] = setup.level.platforms
    assert.equal(support.x - support.width / 2 - (base.x + base.width / 2), gap)
    assert.deepEqual([support, stop], level.platforms.slice(0, 2))
    assert.equal(base.width, 60)
    assert.equal(left.x - base.x, -28)
    assert.equal(right.x - base.x, 28)
    assert.deepEqual(setup.level.blocks.map(({ x, y }) => ({ x, y })), level.blocks.map(({ x, y }) => ({ x, y })))
  }
})
