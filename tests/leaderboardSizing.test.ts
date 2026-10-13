import assert from 'node:assert/strict'
import { test } from 'node:test'
import { leaderboardScale } from '../src/components/leaderboardSizing.ts'

test('fits the longest row without enlarging shorter content', () => {
  assert.equal(leaderboardScale(400, 200, 36, 84, 36), 1)
  const scale = leaderboardScale(300, 260, 40, 84, 36)
  assert(scale < 1)
  assert(260 * scale + Math.max(36, 40 * scale) + 84 <= 298)
})

test('reserves space for large ranking positions and fixed avatars', () => {
  const scale = leaderboardScale(300, 150, 180, 84, 36)
  assert(150 * scale + Math.max(36, 180 * scale) + 84 <= 298)
  assert.equal(leaderboardScale(30, 200, 40, 84, 36), 0)
})

test('personal scores and dates share a scale and wide layouts restore full size', () => {
  assert.equal(leaderboardScale(202, 250), 0.8)
  assert.equal(leaderboardScale(400, 250), 1)
  assert.equal(leaderboardScale(200, 0), 1)
})
