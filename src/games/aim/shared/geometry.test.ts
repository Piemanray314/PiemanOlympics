import assert from 'node:assert/strict'
import test from 'node:test'
import { contains, fitArea, hits, landscape, portrait, spawn } from './geometry.ts'

test('Aim fits exactly 3:2 or 2:3 without distortion/clipping across resolutions', () => {
  for (const area of [landscape, portrait]) for (const [width, height] of [[300, 420], [1040, 520], [180, 150], [2000, 900]]) {
    const fitted = fitArea(width, height, area)
    assert.ok(fitted.width <= width + 1e-10 && fitted.height <= height + 1e-10)
    assert.ok(Math.abs(fitted.width / fitted.height - area.width / area.height) < 1e-10)
    assert.ok(Math.abs(fitted.width / area.width - fitted.height / area.height) < 1e-10)
  }
})
test('spawn radius scales from the shorter side, remains enclosed at RNG boundaries, and hit tests respect edges', () => {
  for (const area of [landscape, portrait]) for (const radius of [1 / 6, 1 / 8, 1 / 16, 1 / 40, 1 / 75, 1 / 125]) for (const random of [0, .5, 1]) {
    const c = spawn(radius, area, () => random)
    assert.ok(c.x >= radius && c.y >= radius && c.x + radius <= area.width + 1e-10 && c.y + radius <= area.height + 1e-10)
    assert.ok(hits(c, c))
    assert.equal(hits({ x: c.x + radius * 1.01, y: c.y }, c), false)
  }
  assert.equal(contains({ x: NaN, y: 0 }, landscape), false)
  assert.equal(contains({ x: -1, y: 0 }, landscape), false)
})
