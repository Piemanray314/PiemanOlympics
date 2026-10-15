import assert from 'node:assert/strict'
import test from 'node:test'
import { createSetup, level, points } from './logic.ts'
import { testLevelPhysics } from '../../../../tests/fixtures/eliminateLevels.ts'

test('six floors have four 8×2 decks and five 2×6 pillars on a lower-right platform', () => {
  assert.equal(level.blocks.length, 54)
  assert(level.platforms[0].x > 75 && level.platforms[0].y > 75)
  for (let floor = 0; floor < 6; floor++) {
    const pieces = level.blocks.slice(floor * 9, floor * 9 + 9)
    assert.equal(pieces.filter(b => b.width === 8 && b.height === 2).length, 4)
    assert.equal(pieces.filter(b => b.width === 2 && b.height === 6).length, 5)
    assert.deepEqual(pieces.slice(0, 5).map(b => b.x), [87, 94, 102, 110, 117])
    assert.equal(pieces[0].x - pieces[0].width / 2, pieces[5].x - pieces[5].width / 2)
    assert.equal(pieces[4].x + pieces[4].width / 2, pieces[8].x + pieces[8].width / 2)
  }
})
testLevelPhysics(createSetup, points, [25, 45, 65])
