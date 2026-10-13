import { useRef } from 'react'
import type { PointerEvent } from 'react'
import { ColorSlider } from './ColorSlider'
import { clamp, hsvToRgb, rgbCss, rgb888Css } from './colors.ts'
import type { Controls } from './controls.ts'

export function ColorPicker({ label, controls, onChange }: { label: string; controls: Controls; onChange: (index: number, value: number) => void }) {
  const pointer = useRef<number | null>(null)
  const update = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    onChange(1, clamp((event.clientX - box.left) / box.width))
    onChange(2, 1 - clamp((event.clientY - box.top) / box.height))
  }
  return <div className="color-picker" aria-label={`${label} picker`}>
    <div className="color-picker-heading"><strong>{label}</strong><span className="color-swatch" aria-label={`${label} preview`} style={{ background: rgb888Css(controls.rgb) }} /></div>
    <div className="color-sv" role="slider" tabIndex={-1} aria-label={`${label} saturation and value`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(controls.hsv[1] * 100)} aria-valuetext="Color control"
      style={{ backgroundColor: rgbCss(hsvToRgb([controls.hsv[0], 1, 1])) }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0 || pointer.current !== null) return
        event.preventDefault()
        pointer.current = event.pointerId
        event.currentTarget.setPointerCapture(event.pointerId)
        update(event)
      }} onPointerMove={event => { if (pointer.current === event.pointerId) update(event) }}
      onPointerUp={event => {
        if (pointer.current !== event.pointerId) return
        update(event)
        pointer.current = null
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
      }} onPointerCancel={event => { if (pointer.current === event.pointerId) pointer.current = null }} onLostPointerCapture={() => { pointer.current = null }}>
      <span className="color-sv-thumb" style={{ left: `${controls.hsv[1] * 100}%`, top: `${(1 - controls.hsv[2]) * 100}%` }} />
    </div>
    <ColorSlider label="H" value={controls.hsv[0]} maximum={360} step={0.1}
      gradient="linear-gradient(to right in srgb, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" onChange={value => onChange(0, value)} />
  </div>
}
