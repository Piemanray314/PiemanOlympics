import assert from 'node:assert/strict'
import test from 'node:test'
import { GameSettings, GAME_SETTINGS_KEY } from '../src/data/gameSettings.ts'

function storage(initial: string | null = null) {
  let value = initial
  return { getItem: () => value, setItem: (_key: string, next: string) => { value = next } }
}

test('per-game fullscreen overrides survive reload; changing the default overwrites every override', () => {
  const disk = storage()
  const settings = new GameSettings(disk)
  settings.setGame('memory-numbers', true)
  settings.setGame('color-lightness', false)
  let reloaded = new GameSettings(disk)
  assert.equal(reloaded.enabled('memory-numbers'), true)
  assert.equal(reloaded.enabled('color-lightness'), false)
  assert.equal(reloaded.enabled('future-game'), false)
  reloaded.setDefault(true)
  reloaded = new GameSettings(disk)
  assert.deepEqual(reloaded.snapshot().preferences.games, {})
  assert.equal(reloaded.enabled('color-lightness'), true)
  assert.equal(reloaded.enabled('future-game'), true)
  reloaded.setGame('memory-numbers', false)
  reloaded.setDefault(false)
  assert.deepEqual(new GameSettings(disk).snapshot().preferences, { version: 1, fullscreen: false, games: {} })
})

test('malformed and future-version preferences are preserved while session changes still work', () => {
  for (const raw of ['{broken', '{"version":2,"fullscreen":true,"games":{}}', '{"version":1,"fullscreen":true,"games":{"game":42}}']) {
    const disk = storage(raw)
    const settings = new GameSettings(disk)
    settings.setDefault(true)
    settings.setGame('memory-numbers', false)
    assert.equal(disk.getItem(), raw)
    assert.equal(settings.enabled('color-lightness'), true)
    assert.equal(settings.enabled('memory-numbers'), false)
    assert.match(settings.snapshot().error, /session only/)
  }
})

test('failed writes never claim persistence or erase existing preferences', () => {
  const raw = '{"version":1,"fullscreen":false,"games":{}}'
  const disk = { getItem: () => raw, setItem: () => { throw new Error('quota') } }
  const settings = new GameSettings(disk)
  settings.setGame('memory-numbers', true)
  settings.setGame('color-lightness', true)
  assert.equal(settings.enabled('memory-numbers'), true)
  assert.equal(settings.enabled('color-lightness'), true)
  assert.match(settings.snapshot().error, /could not be saved/)
  assert.equal(new GameSettings(disk).enabled('memory-numbers'), false)
})

test('other-tab changes are read before writes and refresh synchronizes the global reset', () => {
  const disk = storage()
  const first = new GameSettings(disk)
  const second = new GameSettings(disk)
  first.setGame('memory-numbers', true)
  second.setGame('color-lightness', true)
  assert.equal(new GameSettings(disk).enabled('memory-numbers'), true)
  disk.setItem(GAME_SETTINGS_KEY, '{"version":1,"fullscreen":false,"games":{}}')
  first.refresh()
  assert.equal(first.enabled('memory-numbers'), false)
})
