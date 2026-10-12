import { colorName } from '../../shared/colors.ts'
import type { PrimaryColor } from '../../shared/colors.ts'
import { TileGrid } from '../../shared/TileGrid'

export interface SymbolCell { id: number; symbol: string; color: PrimaryColor }
export function SymbolBoard({ columns, rows, cells, selected, onInput }: {
  columns: number; rows: number; cells: SymbolCell[]; selected?: number | null; onInput: (id: number) => void
}) {
  return <div className="speed-board-region symbol-board-region"><TileGrid columns={columns} rows={rows} className="speed-board"
    label={`${columns} by ${rows} symbol board`} onInput={onInput} tiles={cells.map(cell => ({ ...cell, selected: cell.id === selected,
      label: `${colorName(cell.color)} ${cell.symbol}, square ${cell.id + 1}` }))} /></div>
}
