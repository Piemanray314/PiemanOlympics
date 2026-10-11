import { colorHex, colorInk, colorName, type GameColor } from '../../shared/colors.ts'
import { cellGeometry } from './grid.ts'

export interface BoardSquare { cell: number; color: GameColor }

export function SpeedBoard({ size, squares, boardNumber, onInput, frozen = false, wrongCell, correctCell }: {
  size: number
  squares: readonly BoardSquare[]
  boardNumber: number
  onInput: (cell: number, boardNumber: number) => void
  frozen?: boolean
  wrongCell?: number | null
  correctCell?: number
}) {
  return <div className="speed-board-region">
    <svg className="speed-board" viewBox="0 0 1 1" preserveAspectRatio="xMidYMid meet" aria-label={`${size} by ${size} board`}>
      {squares.map(({ cell, color }) => {
        const { x, y, cell: edge } = cellGeometry(cell, size)
        const mark = cell === wrongCell ? '×' : frozen && cell === correctCell ? '✓' : null
        return <g key={`${boardNumber}-${cell}`}>
          <rect x={x} y={y} width={edge} height={edge} fill={colorHex(color)}
            data-cell={cell} data-color={color} role="button" tabIndex={frozen ? -1 : 0} aria-disabled={frozen}
            aria-label={`${colorName(color)} square, row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}${mark ? `, ${mark === '✓' ? 'correct' : 'incorrect'}` : ''}`}
            onPointerDown={(event) => {
              if (frozen || !event.isPrimary || event.button !== 0) return
              event.preventDefault()
              onInput(cell, boardNumber)
            }}
            onKeyDown={(event) => {
              if (event.key !== ' ' && event.key !== 'Enter') return
              event.preventDefault()
              if (!frozen && !event.repeat) onInput(cell, boardNumber)
            }} />
          {mark && <text x={x + edge / 2} y={y + edge / 2} dy=".35em" textAnchor="middle"
            fontSize={edge * 0.8} fill={colorInk(color)} className="speed-feedback-mark" aria-hidden="true">{mark}</text>}
        </g>
      })}
    </svg>
  </div>
}
