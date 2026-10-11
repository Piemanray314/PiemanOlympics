import type { ReactNode } from 'react'
import './gameHud.css'

/** Passive overlays keep the playfield itself responsible for game input. */
export function GameHud({ top, left, right }: { top: ReactNode; left: ReactNode; right: ReactNode }) {
  return <>
    <div className="game-hud-top">{top}</div>
    <div className="game-hud-bottom"><span>{left}</span><span>{right}</span></div>
  </>
}
