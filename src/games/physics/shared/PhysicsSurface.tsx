import { useRef, type ReactNode } from 'react'

export function PhysicsSurface({ phase, children }: { phase: string; children: ReactNode }) {
  const gameplayGesture = useRef(false)
  return <div className="physics-surface" data-phase={phase} onPointerDownCapture={event => {
    gameplayGesture.current = ['active', 'ready'].includes(phase) && event.isPrimary && event.button === 0
    if (gameplayGesture.current) event.currentTarget.setPointerCapture(event.pointerId)
  }} onClickCapture={event => {
    if (!gameplayGesture.current) return
    gameplayGesture.current = false
    event.preventDefault()
    event.stopPropagation()
  }}>{children}</div>
}
