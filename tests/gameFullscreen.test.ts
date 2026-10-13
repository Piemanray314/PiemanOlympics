import assert from 'node:assert/strict'
import test from 'node:test'
import { GameFullscreen } from '../src/data/gameFullscreen.ts'
import type { FullscreenHost } from '../src/data/gameFullscreen.ts'
import { GameSettings } from '../src/data/gameSettings.ts'

function fixture() {
  let raw: string | null = null
  const settings = new GameSettings({ getItem: () => raw, setItem: (_key, value) => { raw = value } })
  let native = false
  let requests = 0
  let exits = 0
  let listener = () => {}
  let resolve = () => {}
  let reject = () => {}
  const host: FullscreenHost = {
    isFullscreen: () => native,
    request: () => {
      requests++
      return new Promise<void>((yes, no) => { resolve = () => { native = true; listener(); yes() }; reject = () => no(new Error('Unsupported')) })
    },
    exit: async () => { native = false; exits++; listener() },
    listen: next => { listener = next; return () => { listener = () => {} } },
  }
  const screen = new GameFullscreen(settings, host)
  const dispose = screen.connect()
  return { settings, screen, dispose, resolve: () => resolve(), reject: () => reject(), escape: () => { native = false; listener() }, native: () => native, requests: () => requests, exits: () => exits }
}
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

test('reconnecting after effect cleanup reapplies the same game preference on refresh', () => {
  const f = fixture()
  f.settings.setGame('memory-numbers', true)
  f.screen.navigate('memory-numbers')
  f.dispose()
  f.screen.connect()
  f.screen.navigate('memory-numbers')
  assert.equal(f.screen.snapshot().active, true)
  assert.equal(f.requests(), 0)
})

test('unmount cancels pending fullscreen and cleans up a late native transition', async () => {
  const f = fixture()
  f.screen.toggle('memory-numbers')
  f.dispose()
  f.resolve()
  await flush()
  assert.equal(f.native(), false)
  assert.equal(f.screen.snapshot().active, false)
  assert.equal(f.settings.enabled('memory-numbers'), true)
})

test('Library click requests fullscreen immediately and Return keeps the stable fullscreen host', async () => {
  const f = fixture()
  f.settings.setGame('memory-numbers', true)
  f.screen.openGame('memory-numbers')
  assert.equal(f.requests(), 1)
  assert.equal(f.screen.snapshot().pending, true)
  f.screen.navigate('memory-numbers')
  f.resolve()
  await flush()
  f.screen.navigate(null, true)
  assert.equal(f.native(), true)
  assert.equal(f.exits(), 0)
  f.settings.setGame('color-lightness', false)
  f.screen.openGame('color-lightness')
  assert.equal(f.native(), false)
  assert.equal(f.screen.snapshot().active, false)
})

test('unsupported native fullscreen falls back; direct links use local preferences without automatic requests', async () => {
  const f = fixture()
  f.settings.setDefault(true)
  f.screen.navigate('memory-numbers')
  assert.equal(f.requests(), 0)
  assert.equal(f.screen.snapshot().active, true)
  f.screen.toggle('memory-numbers')
  assert.equal(f.settings.enabled('memory-numbers'), false)
  f.screen.toggle('memory-numbers')
  f.reject()
  await flush()
  assert.deepEqual(f.screen.snapshot(), { active: true, pending: false })
  assert.equal(f.native(), false)
})

test('Escape exits presentation without changing the preference and never re-enters automatically', async () => {
  const f = fixture()
  f.screen.toggle('memory-numbers')
  f.resolve()
  await flush()
  f.escape()
  assert.equal(f.screen.snapshot().active, false)
  assert.equal(f.settings.enabled('memory-numbers'), true)
  f.screen.navigate('memory-numbers')
  assert.equal(f.screen.snapshot().active, false)
  assert.equal(f.requests(), 1)
})

test('a late request cannot restore fullscreen after navigating away or selecting an opted-out game', async () => {
  for (const next of [null, 'color-lightness']) {
    const f = fixture()
    f.screen.toggle('memory-numbers')
    f.screen.navigate(next)
    f.resolve()
    await flush()
    assert.equal(f.native(), false)
    assert.deepEqual(f.screen.snapshot(), { active: false, pending: false })
  }
})

test('cross-tab and global preferences never resize an already running game', () => {
  const f = fixture()
  f.settings.setDefault(true)
  f.screen.navigate('memory-numbers')
  f.settings.setDefault(false)
  f.screen.navigate('memory-numbers')
  assert.equal(f.screen.snapshot().active, true)
  f.screen.navigate(null, true)
  f.screen.navigate('memory-numbers')
  assert.equal(f.screen.snapshot().active, false)
})
