export interface BoardPage { identity: string; cursor: string; focused: boolean }

export function gameBoardIdentity(gameId: string, difficulty: string, version: number, period: string, scope: number, playerId: string, focus: string) {
  return JSON.stringify([gameId, difficulty, version, period, scope, playerId, focus])
}

export function pageForBoard(page: BoardPage, identity: string): BoardPage {
  return page.identity === identity ? page : { identity, cursor: '0', focused: true }
}
