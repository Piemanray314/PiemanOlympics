import { useRef } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { grayCss, hsvToRgb, rgbCss } from './colors.ts'
import type { RGB } from './colors.ts'
import { controlMaxima, controlValues } from './controls.ts'
import type { Controls } from './controls.ts'

export function ColorSlider({ label, value, maximum, step = 0, gradient, locked = false, onBegin, onChange, onCommit }: {
  label: string; value: number; maximum: number; step?: number; gradient: string; locked?: boolean
  onBegin?: () => void; onChange: (value: number) => void; onCommit?: () => void
}) {
  const drag = useRef<{ pointer: number; last: number } | null>(null)
  const update = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current
    if (!active || active.pointer !== event.pointerId) return
    const box = event.currentTarget.getBoundingClientRect()
    let next = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * maximum
    if (step) next = Math.round(next / step) * step
    next = Math.min(maximum, Math.max(0, next))
    if (next !== active.last) {
      active.last = next
      onChange(next)
    }
  }
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current
    if (!active || active.pointer !== event.pointerId) return
    drag.current = null
    // End every gesture, even one that did not move; the game decides whether it locks.
    onCommit?.()
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  return <div className="color-slider-row"><span className="color-slider-label">{label}</span>
    <div className="color-slider" role="slider" aria-label={label} aria-disabled={locked} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.round(value / maximum * 100)} aria-valuetext={locked ? 'Locked color control' : 'Color control'} tabIndex={-1}
      style={{ '--color-slider-gradient': gradient } as CSSProperties} onPointerDown={event => {
        if (locked || !event.isPrimary || event.button !== 0) return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { pointer: event.pointerId, last: value }
        onBegin?.()
        update(event)
      }} onPointerMove={update} onPointerUp={event => { update(event); finish(event) }} onPointerCancel={finish} onLostPointerCapture={finish}>
      <span className="color-slider-thumb" style={{ left: `${value / maximum * 100}%` }} />
    </div><span className="color-slider-lock" aria-hidden="true">{locked ? '×' : ''}</span>
  </div>
}
export function ColorSliders({ controls, locks, onBegin, onChange, onCommit }: {
  controls: Controls; locks: readonly boolean[]; onBegin?: (index: number) => void; onChange: (index: number, value: number) => void; onCommit?: (index: number) => void
}) {
  const rgbMode = controls.mode === 'rgb'
  const labels = rgbMode ? ['R', 'G', 'B'] : ['H', 'S', 'V']
  const gradients = labels.map((_, index) => {
    if (rgbMode) {
      const at = (value: number) => rgbCss(controls.rgb.map((c, i) => i === index ? value : c) as unknown as RGB)
      return `linear-gradient(to right in srgb, ${at(0)}, ${at(255)})`
    }
    if (index === 0) return `linear-gradient(to right in srgb, ${[0, 60, 120, 180, 240, 300, 360].map(h => rgbCss(hsvToRgb([h, 1, 1]))).join(', ')})`
    const [h, s, v] = controls.hsv
    return `linear-gradient(to right in srgb, ${rgbCss(hsvToRgb([h, index === 1 ? 0 : s, index === 2 ? 0 : v]))}, ${rgbCss(hsvToRgb([h, index === 1 ? 1 : s, index === 2 ? 1 : v]))})`
  })
  return <div className="color-sliders">{labels.map((label, index) => <ColorSlider key={index} label={label}
    value={controlValues(controls)[index]} maximum={controlMaxima[controls.mode][index]} step={rgbMode ? 1 : index === 0 ? 0.1 : 0.001}
    gradient={gradients[index]} locked={locks[index]} onBegin={() => onBegin?.(index)} onChange={value => onChange(index, value)} onCommit={() => onCommit?.(index)} />)}</div>
}
export const grayscaleGradient = `linear-gradient(to right in srgb, ${grayCss(0)}, ${grayCss(255)})`
