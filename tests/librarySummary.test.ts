import assert from 'node:assert/strict'
import test from 'node:test'
import { gameRegistry } from '../src/games/registry.ts'
import { onlineGames } from '../worker/games.ts'
import { bestGameRecord } from '../src/data/gameRecords.ts'
import { percentileLabel } from '../src/types/percentiles.ts'
import { usernameError } from '../src/types/username.ts'

test('Library labels use the best tied rank, handle missing populations and display whole percentages', () => {
  assert.equal(percentileLabel(undefined), 'N/A')
  assert.equal(percentileLabel({ gameId: 'x', total: 0, above: 0, tied: 0 }), 'N/A')
  assert.equal(percentileLabel({ gameId: 'x', total: 5, above: 0, tied: 3 }), 'Top 0%')
  assert.equal(percentileLabel({ gameId: 'x', total: 5, above: 1, tied: 2 }), 'Top 25%')
  assert.equal(percentileLabel({ gameId: 'x', total: 10, above: 0, tied: 10 }), 'Top 0%')
  assert.equal(percentileLabel({ gameId: 'x', total: 4, above: 1, tied: 1 }), 'Top 33%')
  assert.equal(percentileLabel({ gameId: 'x', total: 100, above: 70, tied: 4 }), 'Bottom 29%')
  assert.equal(percentileLabel({ gameId: 'x', total: 1, above: 0, tied: 1 }), 'Top 0%')
  assert.equal(percentileLabel({ gameId: 'x', total: 1, above: 1, tied: 0 }), 'Bottom 0%')
  assert.equal(percentileLabel({ gameId: 'x', total: 5, above: 5, tied: 0 }), 'Bottom 0%')
})

test('Library highlight thresholds match game caps or approved softcaps without loading gameplay into metadata', () => {
  for (const game of onlineGames) {
    const expected = game.metadata.id === 'focus-counting' ? [60, 80, 120] : game.metadata.id === 'focus-cups' ? [50, 80, 120] : game.metadata.id === 'color-imposter' ? [50, 80, 100] : game.maxPoints
    assert.deepEqual(gameRegistry.find(value => value.id === game.metadata.id)!.scoreHighlight ?? null, expected)
  }
})

test('Best record summaries retain the winning difficulty and preserve incompatible storage', () => {
  const records = [{ runId: 'library-best-run1', gameId: 'memory-position', difficultyId: 'normal', scoringVersion: 3, score: 50, completedAt: '2026-10-13T00:00:00.000Z', details: {} },
    { runId: 'library-best-run2', gameId: 'memory-position', difficultyId: 'hard', scoringVersion: 3, score: 60, completedAt: '2026-10-13T00:00:00.000Z', details: {} },
    { runId: 'library-best-run3', gameId: 'memory-position', difficultyId: 'pieman', scoringVersion: 2, score: 150, completedAt: '2026-10-13T00:00:00.000Z', details: {} }]
  const storage = { getItem: () => JSON.stringify({ version: 1, records }), setItem: () => assert.fail('Summary must not write') }
  assert.equal(bestGameRecord('memory-position', 3, storage)?.difficultyId, 'hard')
  assert.equal(bestGameRecord('memory-position', 3, { ...storage, getItem: () => 'invalid' }), null)
})

test('Username inline rules give the owner copy and enforce the twenty-character boundary', () => {
  assert.equal(usernameError('Player 123'), 'Player-number names are reserved.')
  assert.equal(usernameError('hello-1'), 'Only alphanumeric, underscores, and periods are allowed.')
  assert.equal(usernameError('a'.repeat(20)), null)
  assert.equal(usernameError('a'.repeat(21)), 'Use 2–20 characters.')
})
