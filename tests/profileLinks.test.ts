import assert from 'node:assert/strict'
import test from 'node:test'
import { isAccountNumber, publicProfileEndpoint, publicProfileHref } from '../src/types/profile.ts'

test('public profile URLs use canonical permanent account numbers without losing integer precision', () => {
  for (const value of ['1', '15', '9007199254740993', '9223372036854775807']) {
    assert(isAccountNumber(value))
    assert.equal(publicProfileHref(value), `#profile/user/${value}`)
    assert.equal(publicProfileEndpoint(`user/${value}`), `/api/v1/players/user/${value}`)
  }
  for (const value of [null, undefined, 1, '', '0', '01', '-1', '+1', '1.0', '1e2', ' 1', '9223372036854775808', '1'.repeat(100), 'internal-player-id']) {
    assert.equal(isAccountNumber(value), false)
    if (typeof value !== 'number') assert.equal(publicProfileHref(value), null)
  }
  assert.equal(publicProfileEndpoint('legacy-player-id'), '/api/v1/players/legacy-player-id')
  assert.equal(publicProfileEndpoint('user/1/../../me'), '/api/v1/players/user/1%2F..%2F..%2Fme')
})
