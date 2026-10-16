import assert from 'node:assert/strict'
import test from 'node:test'
import { categoryAppearance, gameCategories } from '../src/games/categories.ts'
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
    assert.equal(game.status, ['reaction-simple', 'reaction-grid', 'reaction-circles', 'reaction-sound', 'speed-unity', 'speed-unique', 'speed-match-pairs', 'speed-match-remove', 'speed-spam', 'speed-rotation', 'speed-alternate', 'speed-compare', 'aim-speed-aim', 'aim-tracking', 'aim-precision', 'aim-range', 'aim-shot', 'physics-shot-advanced', 'physics-eliminate-basic', 'physics-eliminate-tower', 'physics-eliminate-stars', 'physics-eliminate-arch', 'physics-eliminate-pillars', 'physics-eliminate-chungus', 'physics-eliminate-control', 'physics-eliminate-office-building', 'timing-basic', 'timing-stopwatch', 'timing-metronome', 'memory-numbers', 'memory-position', 'memory-grid', 'memory-absolution', 'focus-jumble', 'focus-cups', 'focus-counting', 'focus-flexibility', 'color-imposter', 'color-replicate', 'color-lightness', 'color-mixing'].includes(game.id) ? 'available' : 'coming-soon')
  }
})

test('reaction games share a category icon and expose scoring metadata', () => {
  const simple = gameRegistry.find((game) => game.id === 'reaction-simple')!
  const quadrant = gameRegistry.find((game) => game.id === 'reaction-grid')!
  const circles = gameRegistry.find((game) => game.id === 'reaction-circles')!
  const sound = gameRegistry.find((game) => game.id === 'reaction-sound')!
  assert.equal(sound.icon, simple.icon)
  assert.equal(sound.category, simple.category)
  assert.equal(sound.scoringVersion, 1)
  assert.equal(circles.icon, simple.icon)
  assert.equal(circles.category, simple.category)
  assert.equal(circles.scoringVersion, 2)
  assert.equal(quadrant.icon, simple.icon)
  assert.equal(quadrant.category, simple.category)
  assert.equal(quadrant.scoringVersion, 3)
  assert.equal(simple.scoringVersion, 4)
  assert.equal(quadrant.scorePrecision, 1)
})

test('all library entries use an approved skill type', () => {
  assert.ok(gameRegistry.every((game) => Object.hasOwn(gameCategories, game.category)))
})

test('Memory exposes four complete games; Quadrant preserves its original ID and version', () => {
  assert.deepEqual(gameRegistry.filter(game => game.category === 'memory').map(game => game.id), ['memory-numbers', 'memory-position', 'memory-grid', 'memory-absolution'])
  const quadrant = gameRegistry.find(game => game.id === 'reaction-grid')!
  assert.equal(quadrant.name, 'Quadrant')
  assert.equal(quadrant.scoringVersion, 3)
})

test('Speed exposes all eight approved games with a shared icon and game-specific precision', () => {
  const speed = gameRegistry.filter((game) => game.category === 'speed')
  assert.deepEqual(speed.map((game) => game.id), ['speed-unity', 'speed-unique', 'speed-match-pairs', 'speed-match-remove', 'speed-spam', 'speed-rotation', 'speed-alternate', 'speed-compare'])
  assert.equal(new Set(speed.map((game) => game.icon)).size, 1)
  assert.deepEqual(speed.map((game) => game.scorePrecision), [0, 1, 1, 1, 1, 1, 1, 1])
  assert.ok(speed.every((game) => game.status === 'available' && game.scoringVersion === (['speed-unity', 'speed-unique', 'speed-match-pairs', 'speed-spam', 'speed-rotation', 'speed-compare'].includes(game.id) ? 2 : 1)))
})


test('the thirteen skill types have the approved names and category-wide icons', () => {
 assert.deepEqual(Object.values(gameCategories), ['Reaction', 'Speed', 'Aim', 'Memory', 'Timing', 'Color', 'Audio', 'Multitask', 'Typing', 'Focus', 'Calculation', 'Estimate', 'Physics'])
 assert.deepEqual(Object.values(categoryAppearance).map((type) => type.icon), ['↯', '»', '⌖', '🂡', '⛣', '❀', '♬', '☷', 'Aa', '🞛', '±', '≈', '⚖︎'])
 for (const game of gameRegistry) {
  assert.equal(game.icon, categoryAppearance[game.category].icon)
  assert.ok(!/^(Reaction|Speed) - /.test(game.name))
 }
 const alternate = gameRegistry.find((game) => game.id === 'speed-alternate')!
 assert.match(alternate.flashingWarning ?? '', /Flashing screen warning/)
})

test('Aim exposes four independent games with category icons and tenths precision', () => {
  const aim = gameRegistry.filter(game => game.category === 'aim')
  assert.deepEqual(aim.map(game => game.id), ['aim-speed-aim', 'aim-tracking', 'aim-precision', 'aim-range'])
  assert.ok(aim.every(game => game.status === 'available' && game.scoringVersion === (['aim-precision', 'aim-range', 'timing-basic', 'timing-stopwatch', 'timing-metronome'].includes(game.id) ? 2 : 1) && game.scorePrecision === 1 && game.icon === categoryAppearance.aim.icon))
})

test('Timing exposes three independently loaded games with shared icons and tenths precision', () => {
  const timing = gameRegistry.filter(game => game.category === 'timing')
  assert.deepEqual(timing.map(game => game.id), ['timing-basic', 'timing-stopwatch', 'timing-metronome'])
  assert.ok(timing.every(game => game.status === 'available' && game.scoringVersion === (game.id === 'timing-stopwatch' ? 1 : 2) && game.scorePrecision === 1 && game.icon === categoryAppearance.timing.icon))
})

test('Color exposes the four approved games with their caps or softcaps', () => {
  const color = gameRegistry.filter(game => game.category === 'color')
  assert.deepEqual(color.map(game => game.id), ['color-imposter', 'color-replicate', 'color-lightness', 'color-mixing'])
  assert.ok(color.every(game => game.status === 'available' && game.scoringVersion === (game.id === 'color-imposter' ? 2 : 1) && game.scorePrecision === 1 && game.icon === categoryAppearance.color.icon))
  assert.deepEqual(color.map(game => game.scoreHighlight), [[50, 80, 100], [75, 125, 175], [75, 125, 160], [75, 125, 175]])
})

test('Physics exposes both Shot games and eight Eliminate games while preserving Shot Basic identity', () => {
  const games = gameRegistry.filter(game => game.category === 'physics')
  assert.deepEqual(games.map(game => game.id), ['aim-shot', 'physics-shot-advanced', 'physics-eliminate-basic', 'physics-eliminate-tower', 'physics-eliminate-stars', 'physics-eliminate-arch', 'physics-eliminate-pillars', 'physics-eliminate-chungus', 'physics-eliminate-control', 'physics-eliminate-office-building'])
  assert.equal(games[0].name, 'Shot Basic')
  assert.equal(games[0].scoringVersion, 1)
  assert(games.slice(2).every(game => game.replaySubmission === true && !game.localOnly))
  assert.equal(categoryAppearance.physics.icon, '⚖︎')
  assert.equal(categoryAppearance.focus.icon, '🞛')
})
