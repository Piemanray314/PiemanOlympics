import { gridGeometry } from '../../shared/grid.ts'

export type Difficulty = 'normal' | 'hard' | 'pieman'
export const difficultyNames = { normal: 'Normal', hard: 'Hard', pieman: 'Pieman' } as const
export const RUN_DURATION_MS = 40_000

export function rectangularGeometry(columns: number, rows: number) {
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1 || columns > 10 || rows > 10) throw new Error('Invalid rectangular grid')
  return gridGeometry(columns, rows)
}

// Normalized square geometry: gaps and outer padding are 1/10 of a cell.
// The SVG's square viewBox fits the available region with uniform scaling.
export function cellGeometry(index: number, size: number) {
  if (!Number.isInteger(size) || size < 1 || size > 10 || !Number.isInteger(index) || index < 0 || index >= size * size) throw new Error('Invalid grid cell')
  const cell = 1 / gridGeometry(size, size).width
  const gap = cell * 0.1
  return { x: gap + (index % size) * (cell + gap), y: gap + Math.floor(index / size) * (cell + gap), cell, gap }
}

export function shuffle<T>(values: readonly T[], random: () => number = Math.random): T[] {
  const result = [...values]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const value = result[i]
    result[i] = result[j]
    result[j] = value
  }
  return result
}

export function randomCells(size: number, count: number, random: () => number = Math.random): number[] {
  if (!Number.isInteger(count) || count < 1 || count > size * size) throw new Error('Invalid square count')
  return shuffle(Array.from({ length: size * size }, (_, i) => i), random).slice(0, count)
}
