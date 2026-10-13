import assert from 'node:assert/strict'
import test from 'node:test'
import { grayFor, hsvToRgb, isRgb888, linearToSrgb, oklabDistance, oklabToRgb, rgbToHsv, rgbToOklab, srgbToLinear, uniformLightnessRgb } from '../src/games/color/shared/colors.ts'
import type { RGB } from '../src/games/color/shared/colors.ts'

const near = (actual: number, expected: number, tolerance = 1e-6) => assert(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
test('sRGB transfer is decoded before OKLab and round-trips both transfer branches', () => {
  for (const value of [0, 0.001, 0.04045, 0.5, 1]) near(linearToSrgb(srgbToLinear(value)), value)
  near(rgbToOklab([0, 0, 0])[0], 0)
  near(rgbToOklab([255, 255, 255])[0], 1)
  const red = rgbToOklab([255, 0, 0])
  near(red[0], 0.62795536)
  near(red[1], 0.22486306)
  near(red[2], 0.12584630)
  near(grayFor([255, 0, 0]), 136.35968, 0.0001)
  assert.notEqual(grayFor([255, 0, 0]), 255 / 3)
})
test('RGB/HSV and OKLab round-trips preserve colors and handle achromatic endpoints', () => {
  const colors: RGB[] = [[0, 0, 0], [255, 255, 255], [255, 0, 0], [0, 255, 0], [0, 0, 255], [128, 128, 128], [2, 253, 31], [120, 5, 242]]
  for (const rgb of colors) {
    hsvToRgb(rgbToHsv(rgb)).forEach((c, i) => near(c, rgb[i]))
    oklabToRgb(rgbToOklab(rgb)).forEach((c, i) => near(c, rgb[i], 0.0005))
    near(oklabDistance(rgb, rgb), 0)
  }
  near(grayFor([128, 128, 128]), 128, 0.0001)
  assert.deepEqual(hsvToRgb([360, 1, 1]), [255, 0, 0])
})
test('hard references cover lightness uniformly and remain valid RGB888 colors', () => {
  let seed = 314
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
  const buckets = Array(10).fill(0) as number[]
  for (let i = 0; i < 10000; i++) {
    const rgb = uniformLightnessRgb(random)
    assert(isRgb888(rgb))
    buckets[Math.min(9, Math.floor(rgbToOklab(rgb)[0] * 10))]++
  }
  for (const count of buckets) assert(count > 850 && count < 1150, String(buckets))
  assert.deepEqual(uniformLightnessRgb(() => 0), [0, 0, 0])
})

test('Lightness neutral conversion equals encoded cube of OKLab L for chromatic and gray colors', () => {
  for (let r = 0; r <= 255; r += 17) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 17) {
    const rgb: RGB = [r, g, b]
    const L = rgbToOklab(rgb)[0]
    const analyticGray = 255 * linearToSrgb(L ** 3)
    near(grayFor(rgb), analyticGray, 1e-7)
    near(rgbToOklab([analyticGray, analyticGray, analyticGray])[0], L, 1e-7)
  }
})
