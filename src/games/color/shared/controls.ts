import { hsvToRgb, rgbToHsv } from './colors.ts'
import type { HSV, RGB } from './colors.ts'

export type ColorMode = 'hsv' | 'rgb'
export interface Controls { rgb: RGB; hsv: HSV; mode: ColorMode }
export const controlMaxima = { hsv: [360, 1, 1], rgb: [255, 255, 255] } as const
export const controlValues = (controls: Controls) => controls[controls.mode]
export function createControls(rgb: RGB, mode: ColorMode = 'hsv'): Controls {
  return { rgb, hsv: rgbToHsv(rgb), mode }
}
export function changeControl(controls: Controls, index: number, value: number): Controls {
  if (!Number.isInteger(index) || index < 0 || index > 2 || !Number.isFinite(value) || value < 0 || value > controlMaxima[controls.mode][index]) return controls
  if (controls.mode === 'hsv') {
    const hsv = controls.hsv.map((c, i) => i === index ? value : c) as unknown as HSV
    return { ...controls, hsv, rgb: hsvToRgb(hsv) }
  }
  const rgb = controls.rgb.map((c, i) => i === index ? value : c) as unknown as RGB
  const converted = rgbToHsv(rgb)
  // Hue is undefined for gray, and saturation is undefined for black. Preserve
  // these coordinates so a later HSV adjustment can bring the color back.
  const hsv: HSV = [converted[1] === 0 ? controls.hsv[0] : converted[0], converted[2] === 0 ? controls.hsv[1] : converted[1], converted[2]]
  return { ...controls, rgb, hsv }
}
