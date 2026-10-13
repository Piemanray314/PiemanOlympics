export type RGB = readonly [number, number, number]
export type HSV = readonly [number, number, number]
export type OKLab = readonly [number, number, number]
export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))
export const randomRgb = (random = Math.random): RGB => [0, 0, 0].map(() => Math.floor(random() * 256)) as unknown as RGB
export const rgb888Css = (rgb: RGB) => rgbCss(rgb.map(c => Math.round(clamp(c, 0, 255))) as unknown as RGB)
export const rgbCss = (rgb: RGB) => `rgb(${rgb.join(' ')})`
export const isRgb = (value: unknown): value is RGB => Array.isArray(value) && value.length === 3 && value.every(c => typeof c === 'number' && Number.isFinite(c) && c >= 0 && c <= 255)
export const isRgb888 = (value: unknown): value is RGB => isRgb(value) && value.every(Number.isInteger)

// sRGB transfer functions and D65 OKLab matrices. RGB stays encoded in 0–255;
// linear RGB and OKLab use 0–1. See https://bottosson.github.io/posts/oklab/
export function srgbToLinear(encoded: number) {
  const magnitude = Math.abs(encoded)
  return Math.sign(encoded) * (magnitude <= 0.04045 ? magnitude / 12.92 : ((magnitude + 0.055) / 1.055) ** 2.4)
}
export function linearToSrgb(linear: number) {
  const magnitude = Math.abs(linear)
  return Math.sign(linear) * (magnitude <= 0.0031308 ? 12.92 * magnitude : 1.055 * magnitude ** (1 / 2.4) - 0.055)
}
export function rgbToOklab(rgb: RGB): OKLab {
  const [r, g, b] = rgb.map(c => srgbToLinear(c / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
export function oklabToRgb([L, a, b]: OKLab): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(c => 255 * linearToSrgb(c)) as unknown as RGB
}
export function oklabDistance(a: RGB, b: RGB) {
  const first = rgbToOklab(a)
  const second = rgbToOklab(b)
  return Math.hypot(...first.map((c, i) => c - second[i]))
}
export function grayFor(rgb: RGB) {
  const neutral = oklabToRgb([rgbToOklab(rgb)[0], 0, 0])
  return clamp(neutral.reduce((sum, c) => sum + c, 0) / 3, 0, 255)
}
export const grayCss = (value: number) => rgbCss([value, value, value])
export const colorInk = (rgb: RGB) => rgbToOklab(rgb)[0] > 0.6 ? '#000' : '#fff'

// HSV uses encoded sRGB, rather than linear RGB or OKLab coordinates.
export function rgbToHsv(rgb: RGB): HSV {
  const [r, g, b] = rgb.map(c => c / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const hue = delta === 0 ? 0 : max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  return [((hue * 60) % 360 + 360) % 360, max === 0 ? 0 : delta / max, max]
}
export function hsvToRgb([h, s, v]: HSV): RGB {
  const sector = ((h % 360 + 360) % 360) / 60
  const chroma = v * s
  const x = chroma * (1 - Math.abs(sector % 2 - 1))
  const components = sector < 1 ? [chroma, x, 0] : sector < 2 ? [x, chroma, 0] : sector < 3 ? [0, chroma, x]
    : sector < 4 ? [0, x, chroma] : sector < 5 ? [x, 0, chroma] : [chroma, 0, x]
  return components.map(c => 255 * clamp(c + v - chroma)) as unknown as RGB
}

export function uniformLightnessRgb(random = Math.random): RGB {
  const L = random()
  const hue = 2 * Math.PI * random()
  const chroma = 0.4 * Math.sqrt(random())
  const at = (c: number) => oklabToRgb([L, c * Math.cos(hue), c * Math.sin(hue)])
  let low = 0
  let high = chroma
  // Reduce chroma instead of clipping channels, preserving the sampled lightness.
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2
    if (isRgb(at(mid))) low = mid
    else high = mid
  }
  return at(low).map(c => Math.round(clamp(c, 0, 255))) as unknown as RGB
}
