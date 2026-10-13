export interface GamePercentile { gameId: string; total: number; above: number; tied: number }

export function percentileLabel(value: GamePercentile | undefined): string {
  if (!value || value.total === 0) return 'N/A'
  const upper = 100 * (value.above + value.tied / 2) / value.total
  return `${upper <= 50 ? 'Top' : 'Bottom'} ${Math.round(upper <= 50 ? upper : 100 - upper)}%`
}
