import assert from 'node:assert/strict'
import test from 'node:test'
import { createSetup, level, points } from './logic.ts'
import { testLevelPhysics } from '../../../../tests/fixtures/eliminateLevels.ts'

test('twenty 4×4 stars sit centered on individual 2×1 ledges in a four-by-five grid', () => {
  assert.equal(level.blocks.length, 20)
  assert.equal(level.platforms.length, 20)
  assert.equal(new Set(level.blocks.map(b => b.x)).size, 5)
  assert.equal(new Set(level.blocks.map(b => b.y)).size, 4)
  for (const [i, block] of level.blocks.entries()) {
    const platform = level.platforms[i]
    assert.deepEqual([block.width, block.height, platform.width, platform.height], [4, 4, 2, 1])
    assert.equal(block.x, platform.x)
    assert.equal(block.y + 2, platform.y - 0.5)
  }
})
testLevelPhysics(createSetup, points, [10, 15, 25])
