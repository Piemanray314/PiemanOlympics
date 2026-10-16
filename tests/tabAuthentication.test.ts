import assert from 'node:assert/strict'
import test from 'node:test'
import { TabAuthentication } from '../src/data/tabAuthentication.ts'
import { tabAuthenticationProof, verifyTabAuthentication } from '../worker/tabAuthentication.ts'

function browser() {
  const items = new Map<string, string>()
  const location = { hash: '#profile', pathname: '/', search: '' }
  const history = { state: null, replaceState(_data: unknown, _unused: string, url?: string | URL | null) {
    location.hash = new URL(String(url), 'https://example.test').hash
  } }
  const sessionStorage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value) },
    removeItem: (key: string) => { items.delete(key) },
  }
  return { location, history, sessionStorage, items }
}

test('server grants are bound to the login session and authentication generation', async () => {
  const proof = await tabAuthenticationProof('a'.repeat(64), 1000)
  assert(await verifyTabAuthentication(proof, 'a'.repeat(64), 1000))
  assert(!await verifyTabAuthentication(proof, 'b'.repeat(64), 1000))
  assert(!await verifyTabAuthentication(proof, 'a'.repeat(64), 1001))
  assert(!await verifyTabAuthentication('f'.repeat(64), 'a'.repeat(64), 1000))
  assert(!await verifyTabAuthentication('', 'a'.repeat(64), 1000))
})

test('callback proof leaves the URL, survives same-tab reloads and is absent from a newly opened tab', () => {
  const tab = browser()
  const proof = 'a'.repeat(64)
  tab.location.hash = `#profile?reauth=${proof}&view=account`
  const first = new TabAuthentication(() => tab)
  assert.equal(first.read(), proof)
  assert.equal(tab.location.hash, '#profile?view=account')
  assert.equal(new TabAuthentication(() => tab).read(), proof)
  assert.equal(new TabAuthentication(() => browser()).read(), '')
  first.clear()
  assert.equal(first.read(), '')
  assert.equal(new TabAuthentication(() => tab).read(), '')
})

test('blocked tab storage permits the callback page only and malformed grants fail closed', () => {
  const tab = browser()
  tab.sessionStorage.getItem = () => { throw new Error('Blocked') }
  tab.sessionStorage.setItem = () => { throw new Error('Blocked') }
  tab.sessionStorage.removeItem = () => { throw new Error('Blocked') }
  tab.location.hash = `#profile?reauth=${'a'.repeat(64)}`
  const auth = new TabAuthentication(() => tab)
  assert.equal(auth.read(), 'a'.repeat(64))
  assert.equal(tab.location.hash, '#profile')
  assert.equal(new TabAuthentication(() => tab).read(), '')
  auth.clear()
  assert.equal(auth.read(), '')
  tab.location.hash = '#profile?reauth=invalid'
  assert.equal(auth.read(), '')
  assert.equal(tab.location.hash, '#profile')
})
