import { useEffect, useRef, useState } from 'react'

const shapes = ['△', '□', '⬡', '╳', '☆']
const cards = ['♤', '♧', '♡', '♢']

export function SideDecorations() {
  const measuredSide = useRef<HTMLDivElement>(null)
  const [counts, setCounts] = useState({ cards: 4, shapes: 5 })
  useEffect(() => {
    const element = measuredSide.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      const height = entry.contentRect.height
      // Fixed rhythm matches the owner's preferred 1920×1080 Home layout.
      // Only full cards fit; the rail retains one circle at either page end.
      const next = {
        cards: Math.max(0, Math.floor((height - 24 - 190 - 110) / 217) + 1),
        shapes: Math.max(0, Math.floor((height - 94 - 24 - 68) / 156)),
      }
      setCounts((previous) => previous.cards === next.cards && previous.shapes === next.shapes ? previous : next)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return <>{(['left', 'right'] as const).map((side) => (
    <div className={`side-decoration side-decoration-${side}`} key={side} ref={side === 'left' ? measuredSide : undefined} aria-hidden="true">
      <div className="margin-rail">
        <span className="rail-end" />
        {Array.from({ length: counts.shapes }, (_, index) => <span className="rail-shape" key={index}
          style={{ top: 12 + (index + 1) * 156 - 16 }}>{shapes[index % shapes.length]}</span>)}
        <span className="rail-end" />
      </div>
      {Array.from({ length: counts.cards }, (_, index) => <span className="decoration-card" key={index}
        style={{ top: 190 + index * 217 }}>{cards[side === 'left' ? index % cards.length : cards.length - 1 - index % cards.length]}</span>)}
    </div>
  ))}</>
}
