import { colorHex, colorInk, colorName, type PrimaryColor } from '../../shared/colors.ts'
import { textSymbol } from '../../shared/symbols.ts'
import { rectangularGeometry } from './grid.ts'

export interface SymbolCell { id: number; symbol: string; color: PrimaryColor }
export function SymbolBoard({ columns, rows, cells, selected, onInput }: {
  columns: number; rows: number; cells: SymbolCell[]; selected?: number | null; onInput: (id: number) => void
}) {
  const { width, height } = rectangularGeometry(columns, rows)
  return <div className="speed-board-region symbol-board-region"><svg className="speed-board" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" aria-label={`${columns} by ${rows} symbol board`}>
    {cells.map((cell) => {
      const x = 0.1 + cell.id % columns * 1.1
      const y = 0.1 + Math.floor(cell.id / columns) * 1.1
      return <g key={cell.id} data-cell={cell.id} data-symbol={cell.symbol} data-color={cell.color}>
        <rect x={x} y={y} width="1" height="1" fill={colorHex(cell.color)} stroke={cell.id === selected ? '#102b40' : 'none'} strokeWidth="0.07"
          role="button" tabIndex={0} aria-pressed={cell.id === selected} aria-label={`${colorName(cell.color)} ${cell.symbol}, square ${cell.id + 1}`}
          onPointerDown={(event) => { if (!event.isPrimary || event.button !== 0) return; event.preventDefault(); onInput(cell.id) }}
          onKeyDown={(event) => { if (!event.repeat && (event.key === ' ' || event.key === 'Enter')) { event.preventDefault(); onInput(cell.id) } }} />
        <text x={x + 0.5} y={y + 0.52} dominantBaseline="middle" textAnchor="middle" fontSize="0.55" fill={colorInk(cell.color)} pointerEvents="none">{textSymbol(cell.symbol)}</text>
      </g>
    })}
  </svg></div>
}
