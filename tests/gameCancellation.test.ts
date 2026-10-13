import assert from 'node:assert/strict'
import { globSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import test from 'node:test'
import { gameRegistry } from '../src/games/registry.ts'

test('every game discards partial runs, preserves difficulty and ignores late callbacks on return to the menu', async () => {
  const files = globSync('src/games/*/*/logic.ts')
  assert.equal(files.length, gameRegistry.filter(game => game.status === 'available').length)
  for (const file of files) {
    const logic = await import(pathToFileURL(resolve(file)).href)
    const initial = typeof logic.initialState === 'function' ? logic.initialState('hard') : { ...logic.initialState, difficulty: 'hard' }
    let seed = 314
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
    const metronome = file.includes('metronome')
    const run = logic.transition(initial, { type: metronome ? 'prepare' : 'start', now: 0, area: { width: 1.5, height: 1 }, random }, random)
    assert.notEqual(run.phase, 'title', file)
    const canceled = logic.transition(run, { type: 'menu' })
    assert.deepEqual(canceled, initial, file)
    const callback = file.includes('reaction') ? file.includes('sound') ? 'ready' : 'red' : 'tick'
    assert.equal(logic.transition(canceled, { type: callback, now: 1000000 }).phase, 'title', file)
  }
})
