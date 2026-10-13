export interface GamePercentile { gameId: string; total: number; above: number; tied: number }

export function percentileLabel(value: GamePercentile | undefined): string {
  if (!value || value.total === 0) return 'N/A'
  // Only strictly higher scores precede a tie. Map first/last rank to 0/100.
  const upper = Math.min(100, 100 * value.above / Math.max(1, value.total - 1))
  return `${upper <= 50 ? 'Top' : 'Bottom'} ${Math.round(upper <= 50 ? upper : 100 - upper)}%`
}
