import assert from 'node:assert/strict'
import test from 'node:test'
import { createSetup, level, points } from './logic.ts'
import { testLevelPhysics } from '../../../../tests/fixtures/eliminateLevels.ts'

testLevelPhysics(createSetup, points, [25, 45, 65])

test('four 15×4 platforms each support six floors of two 2×6 legs and a 9×2 beam', () => {
  assert.equal(level.platforms.length, 4)
  assert.equal(level.blocks.length, 72)
  for (const [i, platform] of level.platforms.entries()) {
    assert.equal(platform.width, 15)
    assert.equal(platform.height, 4)
    assert.equal(platform.y + platform.height / 2, 98)
    for (let floor = 0; floor < 6; floor++) {
      const [left, right, beam] = level.blocks.slice(i * 18 + floor * 3)
      assert.deepEqual([left.width, left.height, right.width, right.height, beam.width, beam.height], [2, 6, 2, 6, 9, 2])
      assert.equal(left.x - 1, beam.x - 4.5)
      assert.equal(right.x + 1, beam.x + 4.5)
      assert.equal(beam.y + 1, left.y - 3)
    }
  }
})
