import assert from 'node:assert/strict'
import test from 'node:test'
import { gameBaseline, gameFieldSizeChanged, gamePointer, gamePresentation } from '../src/components/gamePresentation.ts'
import { circleAtPoint } from '../src/games/reaction/circles/schedule.ts'
import { initialState, transition } from '../src/games/speed/rotation/logic.ts'

test('1920 by 1080 is unchanged and smaller screens never shrink existing controls', () => {
  for (const [width, height] of [[1920, 1080], [1366, 768], [390, 844], [2560, 1080], [1080, 1920]]) {
    assert.equal(gamePresentation(width, height, false).scale, 1)
  }
})

test('larger screens scale proportionally while preserving the virtual layout and scrollbar clearance', () => {
  const qhd = gamePresentation(2560, 1440, false, 2545)
  assert.equal(qhd.scale, 4 / 3)
  assert.equal(qhd.width * qhd.scale, 2545)
  assert.equal(qhd.height, 1080)
  const uhd = gamePresentation(3840, 2160, false)
  assert.equal(uhd.scale, 2)
  assert.equal(uhd.width, 1920)
  assert.equal(uhd.height, 1080)
  assert.equal(gamePresentation(3440, 1440, false).scale, 4 / 3)
  assert.equal(gamePresentation(3440, 1440, false).width, 1920)
  assert.equal(gamePresentation(2560, 1080, false).width, 1920)
})

test('fullscreen scales relative to the normal playfield and reserves its scaled eligibility bar', () => {
  for (const [width, height] of [[1920, 1080], [2560, 1440], [3840, 2160]]) {
    const result = gamePresentation(width, height, true)
    assert(result.scale > gamePresentation(width, height, false).scale)
    assert(result.width >= gameBaseline.playWidth)
    assert(result.height >= gameBaseline.playHeight + gameBaseline.fullscreenBarHeight)
    assert.equal(result.height * result.scale, height)
  }
  assert.equal(gamePresentation(390, 844, true).scale, 1)
  assert.equal(gamePresentation(844, 390, true).scale, 1)
})

test('invalid viewport measurements cannot produce a non-finite zoom', () => {
  for (const value of [0, -1, NaN, Infinity]) {
    const result = gamePresentation(value, value, false)
    assert.equal(result.scale, 1)
    assert(Number.isFinite(result.width) && Number.isFinite(result.height))
  }
})

test('zoom-only field changes preserve existing resize interruption while ignoring subpixel noise', () => {
  const baseline = { width: 800, height: 600, displayWidth: 800, displayHeight: 600 }
  assert.equal(gameFieldSizeChanged(baseline, baseline), false)
  assert.equal(gameFieldSizeChanged(baseline, { ...baseline, displayWidth: 800.001 }), false)
  assert.equal(gameFieldSizeChanged(baseline, { ...baseline, displayWidth: 800 * 4 / 3, displayHeight: 800 }), true)
  assert.equal(gameFieldSizeChanged(baseline, { ...baseline, width: 801 }), true)
})

test('spinner rotations and unsafe-time penalties do not change with presentation scale', () => {
  const run = (scale: number) => {
    const bounds = { left: 120, top: 80, width: 800 * scale, height: 600 * scale }
    const point = (x: number, y: number) => gamePointer(120 + x * scale, 80 + y * scale, bounds, 800, 600)
    let state = transition({ ...initialState, difficulty: 'hard' }, { type: 'start' })
    state = transition(state, { type: 'hold', now: 0, point: point(600, 300), width: 800, height: 600 })
    for (const [i, [x, y]] of [[400, 500], [200, 300], [400, 100], [600, 300], [400, 300]].entries()) {
      state = transition(state, { type: 'move', now: (i + 1) * 50, point: point(x, y) })
    }
    return state
  }
  const baseline = run(1)
  for (const scale of [4 / 3, 1080 / 688, 2, 1440 / 688]) {
    const scaled = run(scale)
    assert(Math.abs(scaled.rotations - baseline.rotations) < 1e-9)
    assert(Math.abs(scaled.penaltyMs - baseline.penaltyMs) < 1e-9)
    assert.equal(scaled.elapsedMs, baseline.elapsedMs)
  }
})

test('scaled pointer coordinates retain the same circle hit and spinner center at fractional zoom', () => {
  const circle = { x: 200, y: 150, radius: 25, color: 'red' as const }
  for (const scale of [1, 4 / 3, 1080 / 688, 2, 1440 / 688]) {
    const bounds = { left: 120, top: 80, width: 800 * scale, height: 600 * scale }
    const hit = gamePointer(120 + circle.x * scale, 80 + circle.y * scale, bounds, 800, 600)
    assert.equal(circleAtPoint(hit.x, hit.y, [circle]), 0)
    const center = gamePointer(120 + bounds.width / 2, 80 + bounds.height / 2, bounds, 800, 600)
    assert(Math.abs(center.x - 400) < 1e-9)
    assert(Math.abs(center.y - 300) < 1e-9)
    const miss = gamePointer(120 + 300 * scale, 80 + 300 * scale, bounds, 800, 600)
    assert.equal(circleAtPoint(miss.x, miss.y, [circle]), null)
  }
})
