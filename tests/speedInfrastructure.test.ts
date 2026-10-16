import assert from 'node:assert/strict'
import test from 'node:test'
import { colorHex, colorInk, gameColors, secondaryColors, standardColors } from '../src/games/shared/colors.ts'
import { distractorColors, reactionColorHex, stimulusRed } from '../src/games/reaction/shared/colors.ts'
import { cellGeometry, rectangularGeometry } from '../src/games/speed/shared/grid.ts'
import { gameSymbols, letterNumberSymbols, textSymbol } from '../src/games/shared/symbols.ts'
import { cappedScore, tenth } from '../src/games/speed/shared/run.ts'
import { executeTimer, type TimerClock } from '../src/games/speed/shared/timer.ts'

test('game palette has ten normalized colors and ten distinct darker counterparts, excluding stimulus red', () => {
  assert.equal(standardColors.length, 10)
  assert.equal(secondaryColors.length, 10)
  const colors = [...standardColors, ...secondaryColors]
  assert.equal(new Set(colors.map(colorHex)).size, 20)
  assert.ok(colors.every((color) => colorHex(color) !== stimulusRed))
  const lightness = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)).reduce((sum, value) => sum + value, 0)
  for (const value of Object.values(gameColors)) assert.ok(lightness(value.secondary) < lightness(value.primary))
  assert.deepEqual(distractorColors, standardColors.filter(color => color !== 'light-red'))
  for (const color of colors) assert.match(colorInk(color), /^#[a-f0-9]{6}$/)
  for (const color of standardColors) assert.equal(reactionColorHex(color), colorHex(color))
  assert.equal(reactionColorHex('red'), stimulusRed)
  assert.notEqual(reactionColorHex('blue'), colorHex('sky-blue'))
})

test('grid cells and margins scale uniformly inside the same square footprint', () => {
  for (let size = 4; size <= 10; size++) {
    const first = cellGeometry(0, size)
    const last = cellGeometry(size * size - 1, size)
    assert.ok(Math.abs(first.gap / first.cell - 0.1) < 1e-12)
    assert.ok(Math.abs(last.x + last.cell + last.gap - 1) < 1e-12)
    assert.ok(Math.abs(last.y + last.cell + last.gap - 1) < 1e-12)
    for (const [width, height] of [[1000, 350], [280, 600], [320, 320]]) {
      const scale = Math.min(width, height)
      assert.ok(first.cell * scale * size < scale)
      assert.equal(first.cell * scale, last.cell * scale)
    }
  }
  assert.throws(() => cellGeometry(-1, 4))
  assert.throws(() => cellGeometry(16, 4))
  assert.throws(() => cellGeometry(0, 11))
})

test('Speed timer keeps its deadline under delayed ticks and catch-up, and cancels without callbacks', () => {
  let time = 0
  let id = 0
  const callbacks = new Map<number, () => void>()
  const clock: TimerClock = { now: () => time, schedule: (callback) => { callbacks.set(++id, callback); return id }, cancel: (key) => { callbacks.delete(key) } }
  const ticks: number[] = []
  const timer = executeTimer(40_000, clock, (now) => ticks.push(now))
  assert.deepEqual(ticks, [0])
  time = 20_000
  timer.check()
  assert.equal(callbacks.size, 1)
  time = 45_000
  timer.check()
  timer.check()
  assert.deepEqual(ticks, [0, 20_000, 45_000])
  assert.equal(callbacks.size, 0)
  time = 0
  const stopped = executeTimer(40_000, clock, (now) => ticks.push(now))
  const stale = [...callbacks.values()][0]
  stopped.stop()
  stale()
  stopped.check()
  assert.equal(callbacks.size, 0)
  assert.deepEqual(ticks, [0, 20_000, 45_000, 0])
})

test('rectangular boards preserve square cells and full padding across aspect ratios', () => {
  for (const [columns, rows] of [[5, 4], [6, 5], [8, 6], [3, 4], [6, 5]]) {
    const geometry = rectangularGeometry(columns, rows)
    for (const [width, height] of [[1000, 350], [280, 600], [320, 320]]) {
      const scale = Math.min(width / geometry.width, height / geometry.height)
      assert.ok(geometry.width * scale <= width + 1e-9)
      assert.ok(geometry.height * scale <= height + 1e-9)
      assert.ok(Math.abs((columns - 1) * 1.1 + 0.1 + 1.1 - geometry.width) < 1e-9)
      assert.ok(Math.abs((rows - 1) * 1.1 + 0.1 + 1.1 - geometry.height) < 1e-9)
    }
  }
  assert.throws(() => rectangularGeometry(0, 4))
  assert.throws(() => rectangularGeometry(4, 11))
})

test('shared symbols are deduplicated text glyphs; capitals and digits extend the pool', () => {
  assert.equal(new Set(gameSymbols).size, gameSymbols.length)
  assert.ok(gameSymbols.length >= 24)
  assert.ok(gameSymbols.includes('㍿') && gameSymbols.includes('♬'))
  assert.equal(textSymbol('☀'), '☀\uFE0E')
  assert.equal(letterNumberSymbols.join(''), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
})

test('new Speed scoring rounds only the final score to tenths, with caps before penalties', () => {
  assert.equal(tenth(0.25), 0.3)
  assert.equal(tenth(1.05), 1.1)
  assert.equal(cappedScore(1000, 50, 0.5), 49.5)
  assert.equal(cappedScore(0, 50, 1), 0)
})

test('shared game symbols omit the removed delta glyph', () => { assert.ok(!gameSymbols.includes('∆')) })
