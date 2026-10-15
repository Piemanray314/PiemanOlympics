// Retain only approved raw scoring fields; extra client text/metadata is discarded.
const fields: Record<string, string[]> = {
  'focus-flexibility': ['attempts', 'elapsedMs'],
  'aim-shot': ['area', 'shots', 'elapsedMs'],
  'physics-shot-advanced': ['area', 'initialBalls', 'shots', 'wins', 'lives', 'reason', 'elapsedMs'],
  'color-imposter': ['cleared', 'wrong', 'elapsedMs', 'board', 'selected', 'wrongCell'],
  'color-replicate': ['attempts', 'elapsedMs'],
  'color-mixing': ['attempts', 'elapsedMs'],
  'color-lightness': ['attempts', 'elapsedMs'],
  'focus-jumble': ['cleared', 'tiles', 'selected', 'wrong', 'elapsedMs'],
  'focus-cups': ['wins', 'swaps', 'gray', 'red', 'asked', 'selected', 'elapsedMs'],
  'focus-counting': ['cleared', 'colors', 'asked', 'attempted', 'reason', 'elapsedMs'],
  'memory-numbers': ['completedRounds', 'attempted', 'correct', 'reason', 'elapsedMs'],
  'memory-position': ['area', 'targets', 'guesses', 'elapsedMs'],
  'memory-grid': ['cleared', 'board', 'inputs', 'reason', 'elapsedMs'],
  'memory-absolution': ['elapsedMs', 'mistakes', 'tiles', 'attempts'],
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
  if (gameId === 'focus-flexibility') result.attempts = (source.attempts as unknown[]).map(attempt => {
    const clean = pick(attempt, ['card', 'answer', 'atMs', 'responseMs', 'position'])
    clean.card = pick(clean.card, ['topWord', 'topColor', 'bottomWord', 'bottomColor'])
    return clean
  })
  if (gameId === 'aim-shot') {
    result.area = pick(source.area, ['width', 'height'])
    result.shots = (source.shots as unknown[]).map(shot => {
      const clean = pick(shot, ['start', 'goal', 'drag', 'stop', 'walls', 'flightMs'])
      for (const key of ['start', 'goal', 'drag', 'stop']) clean[key] = pick(clean[key], ['x', 'y'])
      return clean
    })
  }
  if (gameId === 'physics-shot-advanced') {
    result.area = pick(source.area, ['width', 'height'])
    result.initialBalls = (source.initialBalls as unknown[]).map(ball => pick(ball, ['x', 'y']))
    result.shots = (source.shots as unknown[]).map(shot => {
      const clean = pick(shot, ['drag', 'atMs'])
      clean.drag = pick(clean.drag, ['x', 'y'])
      return clean
    })
  }
  if (gameId === 'color-imposter') {
    if (Object.hasOwn(source, 'identified')) result.identified = source.identified
    const board = pick(source.board, ['number', 'base', 'targets'])
    board.targets = (board.targets as unknown[]).map(target => pick(target, ['cell', 'rgb']))
    result.board = board
  }
  if (gameId === 'color-replicate') result.attempts = (source.attempts as unknown[]).map(attempt => {
    const clean = pick(attempt, ['references', 'asked', 'initial', 'guess', 'edits', 'elapsedMs'])
    if (Object.hasOwn(attempt as object, 'reviewMs')) clean.reviewMs = (attempt as Record<string, unknown>).reviewMs
    clean.edits = (clean.edits as unknown[]).map(edit => pick(edit, ['index', 'mode', 'value']))
    return clean
  })
  if (gameId === 'color-mixing') result.attempts = (source.attempts as unknown[]).map(attempt => {
    const clean = pick(attempt, ['puzzle', 'guesses', 'elapsedMs', 'reviewMs'])
    clean.puzzle = pick(clean.puzzle, ['originals', 'colors'])
    return clean
  })
  if (gameId === 'color-lightness') result.attempts = (source.attempts as unknown[]).map(attempt => {
    const clean = pick(attempt, ['reference', 'lockedChannel', 'guess', 'elapsedMs'])
    if (Object.hasOwn(attempt as object, 'reviewMs')) clean.reviewMs = (attempt as Record<string, unknown>).reviewMs
    return clean
  })
  if (['focus-counting', 'memory-numbers'].includes(gameId) && Object.hasOwn(source, 'automaticRounds')) {
    result.automaticRounds = source.automaticRounds
    result.delayMs = source.delayMs
  }
  if (gameId === 'focus-jumble') result.tiles = (source.tiles as unknown[]).map(tile => pick(tile, ['id', 'from', 'to', 'blue']))
  if (gameId === 'focus-cups') result.swaps = (source.swaps as unknown[]).map(swap => pick(swap, ['a', 'b', 'up']))
  if (gameId === 'memory-position') {
    result.area = pick(source.area, ['width', 'height'])
    for (const key of ['targets', 'guesses']) result[key] = (source[key] as unknown[]).map(point => pick(point, ['x', 'y']))
  }
  if (gameId === 'memory-grid') result.board = pick(source.board, ['targets', 'green', 'start', 'end', 'size'])
  if (gameId === 'memory-absolution') {
    result.tiles = (source.tiles as unknown[]).map(tile => pick(tile, ['color', 'symbol']))
    result.attempts = (source.attempts as unknown[]).map(attempt => pick(attempt, ['cell', 'target']))
  }
  if (gameId === 'aim-range') result.hitTargets = (source.hitTargets as unknown[]).map(hit => pick(hit, ['travelMs', 'radius']))
  if (gameId === 'timing-stopwatch') result.attempts = (source.attempts as unknown[]).map(attempt => pick(attempt, ['stoppedMs', 'speed', 'errorMs']))
  return result
}
