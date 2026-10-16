import type { CSSProperties } from 'react'
import { colorHex, colorInk, colorName } from './colors.ts'
import type { GameColor } from './colors.ts'
import { textSymbol } from './symbols.ts'
import { gridGeometry, gridPosition } from './grid.ts'
import './tileGrid.css'

export interface GridTile {
  id: number
  color: GameColor
  symbol?: string
  label?: string
  disabled?: boolean
  selected?: boolean
  position?: { x: number; y: number }
  className?: string
  style?: CSSProperties
  key?: string | number
  fontSize?: number
  symbolColor?: string
}

// Passive presentation only. Games own cell identities, animation, rules and clocks.
// Omit a tile from the array to leave its location empty.
export function TileGrid({ columns, rows = columns, tiles, onInput, label, className = '' }: {
  columns: number
  rows?: number
  tiles: readonly GridTile[]
  onInput: (id: number, point?: readonly [number, number]) => void
  label?: string
  className?: string
}) {
  const { width, height } = gridGeometry(columns, rows)
  return <svg className={`tile-grid ${className}`} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" aria-label={label ?? `${columns} by ${rows} board`}>
    {tiles.map(tile => {
      const { x, y } = tile.position ?? gridPosition(tile.id, columns)
      return <g key={tile.key ?? tile.id} data-cell={tile.id} data-color={tile.color} data-symbol={tile.symbol}>
        <rect x={x} y={y} width="1" height="1" fill={colorHex(tile.color)} stroke={tile.selected ? '#102b40' : 'none'} strokeWidth="0.07"
          className={tile.className} style={tile.style} data-cell={tile.id} data-color={tile.color} data-grid-input
          role="button" tabIndex={tile.disabled ? -1 : 0} aria-disabled={!!tile.disabled} aria-pressed={tile.selected}
          aria-label={tile.label ?? `${colorName(tile.color)} ${tile.symbol ?? 'square'}, row ${Math.floor(tile.id / columns) + 1}, column ${tile.id % columns + 1}`}
          onPointerDown={event => {
            if (tile.disabled || !event.isPrimary || event.button !== 0) return
            event.preventDefault()
            const bounds = event.currentTarget.getBoundingClientRect()
            onInput(tile.id, bounds.width > 0 && bounds.height > 0
              ? [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height] : undefined)
          }}
          onKeyDown={event => {
            if (event.key !== ' ' && event.key !== 'Enter') return
            event.preventDefault()
            if (!tile.disabled && !event.repeat) onInput(tile.id)
          }}
          onClick={event => { if (!tile.disabled && event.detail === 0) onInput(tile.id) }} />
        {tile.symbol && <text x={x + 0.5} y={y + 0.52} dominantBaseline="middle" textAnchor="middle" fontSize={tile.fontSize ?? 0.55}
          fill={tile.symbolColor ?? colorInk(tile.color)} pointerEvents="none" aria-hidden="true">{textSymbol(tile.symbol)}</text>}
      </g>
    })}
  </svg>
}
