import assert from 'node:assert/strict'
import test from 'node:test'
import { gameBoardIdentity, pageForBoard } from '../src/data/boardPagination.ts'

test('pagination belongs to the complete board identity and resets on every filter/context change', () => {
  const original = ['speed-unity', 'normal', 2, 'all-time', 0, 'player-a', 'target:1'] as const
  const identity = gameBoardIdentity(...original)
  const page = { identity, cursor: '20', focused: false }
  assert.equal(pageForBoard(page, gameBoardIdentity(...original)), page)
  const changes = ['speed-unique', 'hard', 1, 'daily', 1, 'player-b', 'target:2'] as const
  changes.forEach((value, index) => {
    const changed = [...original] as Parameters<typeof gameBoardIdentity>
    // Change one typed identity field at a time, including repeated-search revision.
    Object.assign(changed, { [index]: value })
    const reset = pageForBoard(page, gameBoardIdentity(...changed))
    assert.equal(reset.cursor, '0')
    assert.equal(reset.focused, true)
    // Returning to an earlier identity cannot revive its old page offset.
    assert.equal(pageForBoard(reset, identity).cursor, '0')
  })
  const next = gameBoardIdentity('speed-unity', 'hard', 2, 'all-time', 0, 'player-a', 'target:1')
  assert.equal(pageForBoard({ identity: next, cursor: '10', focused: false }, next).cursor, '10')
  assert.equal(pageForBoard({ identity: next, cursor: '10', focused: false }, identity).cursor, '0')
})
