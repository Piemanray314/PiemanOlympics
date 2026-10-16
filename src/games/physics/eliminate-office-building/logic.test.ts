import assert from 'node:assert/strict'
import test from 'node:test'
import { createSetup, level, points } from './logic.ts'
import { testLevelPhysics } from '../../../../tests/fixtures/eliminateLevels.ts'

testLevelPhysics(createSetup, points, [50, 75, 100])

test('ten centered office floors have skinny outside window columns and four split decks each', () => {
  const decks = level.blocks.filter(block => block.height === 2)
  const columns = level.blocks.filter(block => block.height === 6)
  assert.equal(new Set(decks.map(block => block.y)).size, 10)
  assert.equal(decks.length, 40)
  assert(decks.every(block => block.width <= 30))
  assert(columns.every(block => block.width === 2))
  assert.equal(columns.filter(block => [36, 44, 106, 114].includes(block.x)).length, 40)
  assert.equal(Math.min(...decks.map(block => block.x - block.width / 2)), 35)
  assert.equal(Math.max(...decks.map(block => block.x + block.width / 2)), 115)
})
