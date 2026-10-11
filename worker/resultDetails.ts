// Retain only approved raw scoring fields; extra client text/metadata is discarded.
const fields: Record<string, string[]> = {
  'speed-unity': ['boardsCompleted', 'squaresToggled', 'durationMs'],
  'speed-unique': ['boardsCompleted', 'wrongAnswers', 'durationMs'],
  'speed-match-pairs': ['elapsedMs', 'mistakes', 'pairsMatched'],
  'speed-match-remove': ['elapsedMs', 'mistakes', 'removed'],
  'speed-spam': ['inputs', 'durationMs'],
  'speed-rotation': ['rotations', 'penaltyMs', 'durationMs'],
  'speed-alternate': ['correct', 'wrong', 'durationMs'],
  'speed-compare': ['correct', 'wrong', 'durationMs'],
  'aim-speed-aim': ['hits', 'misses', 'durationMs'],
  'aim-tracking': ['onTargetMs', 'durationMs'],
  'aim-precision': ['hits', 'misses', 'durationMs'],
  'aim-range': ['hitTargets', 'attempts', 'durationMs'],
  'timing-basic': ['hits', 'spawns', 'averageErrorMs'],
  'timing-stopwatch': ['attempts'],
  'timing-metronome': ['bpm', 'clicks', 'averageErrorMs'],
}
function pick(value: unknown, keys: string[]) {
  const source = value as Record<string, unknown>
  return Object.fromEntries(keys.map(key => [key, source[key]]))
}
export function resultDetails(gameId: string, value: unknown) {
  const source = value as Record<string, unknown>
  if (gameId.startsWith('reaction-')) {
    const extras = { 'reaction-grid': ['targetQuadrant'], 'reaction-circles': ['targetCircle'], 'reaction-sound': ['timingMethod'] }[gameId as 'reaction-grid'] ?? []
    return { averageMs: source.averageMs, rounds: (source.rounds as unknown[]).map(round => pick(round, ['reactionMs', 'awardTenths', 'penaltyPoints', ...extras])) }
  }
  const result = pick(value, fields[gameId])
  if (gameId === 'aim-range') result.hitTargets = (source.hitTargets as unknown[]).map(hit => pick(hit, ['travelMs', 'radius']))
  if (gameId === 'timing-stopwatch') result.attempts = (source.attempts as unknown[]).map(attempt => pick(attempt, ['stoppedMs', 'speed', 'errorMs']))
  return result
}
