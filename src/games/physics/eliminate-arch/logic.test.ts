import assert from 'node:assert/strict'
import test from 'node:test'
import { createSetup, level, points } from './logic.ts'
import { testLevelPhysics } from '../../../../tests/fixtures/eliminateLevels.ts'

test('split gray base leaves a 30-unit hole and seven mirrored split-deck tiers close the arch', () => {
  assert.deepEqual(level.platforms, [{ x: 30, y: 82, width: 60, height: 4 }, { x: 120, y: 82, width: 60, height: 4 }])
  assert.equal(level.platforms[1].x - level.platforms[1].width / 2 - (level.platforms[0].x + level.platforms[0].width / 2), 30)
  assert.equal(level.blocks.length, 69)
  assert.equal(level.blocks.filter(b => b.width === 2 && b.height === 6).length, 42)
  const decks = level.blocks.filter(b => b.height === 2)
  assert.equal(new Set(decks.map(b => b.y)).size, 7)
  assert(decks.some(b => b.x === 75 && b.width === 38))
  for (let floor = 0; floor < 7; floor++) {
    const leftPillars = level.blocks.filter(b => b.height === 6 && b.y === 77 - floor * 8 && b.x < 75).map(b => b.x).sort((a, b) => a - b)
    assert.deepEqual(leftPillars, [38 + floor, 46 + floor, 54 + floor])
    if (floor < 6) {
      const widths = decks.filter(b => b.y === 73 - floor * 8 && b.x < 75).map(b => b.width).sort((a, b) => a - b)
      assert.deepEqual(widths, [16 - floor, 16 - floor])
    }
  }
  for (const block of level.blocks) assert(level.blocks.some(b => b.x === 150 - block.x && b.y === block.y && b.width === block.width && b.height === block.height))
})
testLevelPhysics(createSetup, points, [45, 65, 85])
