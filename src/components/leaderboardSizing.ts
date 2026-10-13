// A shared scale keeps every row at the same height, including rows with flags.
export function leaderboardScale(width: number, lineWidth: number, rankWidth = 0, fixedWidth = 0, minimumRankWidth = 0) {
  const available = Math.max(0, width - fixedWidth - 2)
  if (lineWidth === 0 && rankWidth === 0) return 1
  return Math.max(0, Math.min(1,
    available / (lineWidth + rankWidth),
    lineWidth === 0 ? 1 : Math.max(0, available - minimumRankWidth) / lineWidth,
  ))
}
