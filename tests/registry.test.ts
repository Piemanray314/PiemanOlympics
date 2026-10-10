import assert from 'node:assert/strict'
import test from 'node:test'
import { gameCategories } from '../src/games/categories.ts'
import { gameRegistry } from '../src/games/registry.ts'

test('registry IDs are nonempty, stable URL-safe strings, and unique', () => {
  const ids = gameRegistry.map((game) => game.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
})

test('all entries have valid display metadata and no playable placeholders', () => {
  assert.ok(gameRegistry.length > 0)
  for (const game of gameRegistry) {
    assert.ok(game.name.trim())
    assert.ok(game.description.trim())
    assert.ok(game.icon.trim())
    assert.ok(Object.hasOwn(gameCategories, game.category))
    assert.equal(game.status, ['reaction-simple', 'reaction-grid', 'reaction-circles', 'reaction-sound'].includes(game.id) ? 'available' : 'coming-soon')
  }
})

test('reaction games share a category icon and expose scoring metadata', () => {
  const simple = gameRegistry.find((game) => game.id === 'reaction-simple')!
  const grid = gameRegistry.find((game) => game.id === 'reaction-grid')!
  const circles = gameRegistry.find((game) => game.id === 'reaction-circles')!
  const sound = gameRegistry.find((game) => game.id === 'reaction-sound')!
  assert.equal(sound.icon, simple.icon)
  assert.equal(sound.category, simple.category)
  assert.equal(sound.scoringVersion, 1)
  assert.equal(circles.icon, simple.icon)
  assert.equal(circles.category, simple.category)
  assert.equal(circles.scoringVersion, 2)
  assert.equal(grid.icon, simple.icon)
  assert.equal(grid.category, simple.category)
  assert.equal(grid.scoringVersion, 3)
  assert.equal(simple.scoringVersion, 4)
  assert.equal(grid.scorePrecision, 1)
})

test('placeholder library covers the intended categories', () => {
  assert.deepEqual(
    new Set(gameRegistry.map((game) => game.category)),
    new Set(Object.keys(gameCategories)),
  )
})
