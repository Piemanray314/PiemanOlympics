// Unit cells, with gaps and outer padding equal to 10% of a cell.
export const gridGeometry = (columns: number, rows: number) => ({ width: columns * 1.1 + 0.1, height: rows * 1.1 + 0.1 })
export const gridPosition = (cell: number, columns: number) => ({ x: 0.1 + cell % columns * 1.1, y: 0.1 + Math.floor(cell / columns) * 1.1 })
