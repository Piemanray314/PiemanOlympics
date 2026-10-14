import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { fitArea } from '../shared/geometry.ts'
import type { Area, Point } from '../shared/geometry.ts'

export function ShotField({ area, children, enabled, onCharge, onShoot, onCancel, onResize }: {
  area: Area; children: ReactNode; enabled: boolean; onCharge: (drag: Point) => void; onShoot: (drag: Point) => void; onCancel: () => void; onResize: () => void
}) {
  const region = useRef<HTMLDivElement>(null)
  const field = useRef<SVGSVGElement>(null)
  const gesture = useRef<{ id: number; origin: Point } | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const element = region.current!
    let previous: { width: number; height: number } | null = null
    const measure = () => {
      const next = { width: element.clientWidth, height: element.clientHeight }
      if (previous && (next.width !== previous.width || next.height !== previous.height)) onResize()
      previous = next
      setSize(fitArea(next.width, next.height, area))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [area, onResize])
  useEffect(() => {
    const element = field.current!
    const cancel = () => {
      const id = gesture.current?.id
      gesture.current = null
      if (id !== undefined && element.hasPointerCapture(id)) element.releasePointerCapture(id)
      onCancel()
    }
    const visibility = () => { if (document.hidden) cancel() }
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', visibility)
      const id = gesture.current?.id
      gesture.current = null
      if (id !== undefined && element.hasPointerCapture(id)) element.releasePointerCapture(id)
    }
  }, [onCancel])
  const locate = (x: number, y: number): Point => {
    const bounds = field.current!.getBoundingClientRect()
    return { x: (x - bounds.left) * area.width / bounds.width, y: (y - bounds.top) * area.height / bounds.height }
  }
  const drag = (x: number, y: number) => {
    const p = locate(x, y)
    return { x: p.x - gesture.current!.origin.x, y: p.y - gesture.current!.origin.y }
  }
  return <div className="aim-field-region" ref={region}>
    <svg ref={field} className="aim-field" role="img" aria-label="Shot play area" viewBox={`0 0 ${area.width} ${area.height}`} style={size}
      onContextMenu={event => event.preventDefault()}
      onPointerDown={event => {
        if (!enabled || !event.isPrimary || event.button !== 0 || gesture.current) return
        event.preventDefault()
        gesture.current = { id: event.pointerId, origin: locate(event.clientX, event.clientY) }
        event.currentTarget.setPointerCapture(event.pointerId)
        onCharge({ x: 0, y: 0 })
      }}
      onPointerMove={event => {
        if (gesture.current?.id !== event.pointerId || !enabled) return
        event.preventDefault()
        onCharge(drag(event.clientX, event.clientY))
      }}
      onPointerUp={event => {
        if (gesture.current?.id !== event.pointerId) return
        event.preventDefault()
        const charge = drag(event.clientX, event.clientY)
        gesture.current = null
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
        if (enabled) onShoot(charge)
      }}
      onPointerCancel={() => { gesture.current = null; onCancel() }}
      onLostPointerCapture={() => { if (gesture.current) { gesture.current = null; onCancel() } }}>
      <rect className="aim-field-background" width={area.width} height={area.height} />
      {children}
    </svg>
  </div>
}
