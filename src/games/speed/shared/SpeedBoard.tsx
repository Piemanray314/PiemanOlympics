import { colorName } from '../../shared/colors.ts'
import type { GameColor } from '../../shared/colors.ts'
import { TileGrid } from '../../shared/TileGrid'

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
  return <div className="speed-board-region"><TileGrid columns={size} className="speed-board" onInput={cell => onInput(cell, boardNumber)} tiles={squares.map(({ cell, color }) => {
    const mark = cell === wrongCell ? '×' : frozen && cell === correctCell ? '✓' : ''
    return { id: cell, color, key: `${boardNumber}-${cell}`, disabled: frozen, symbol: mark, fontSize: 0.8,
      label: `${colorName(color)} square, row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}${mark ? `, ${mark === '✓' ? 'correct' : 'incorrect'}` : ''}` }
  })} /></div>
}
