import assert from 'node:assert/strict'
import test from 'node:test'
import {
  LOCAL_PLAYER_STORAGE_KEY,
  loadLocalPlayerData,
  saveLocalPlayerData,
  type PlayerStorage,
} from '../src/data/localPlayerStorage.ts'
import type { LocalPlayerData } from '../src/types/player.ts'

function memoryStorage(raw?: string): PlayerStorage & { values: Map<string, string> } {
  const values = new Map<string, string>()
  if (raw !== undefined) values.set(LOCAL_PLAYER_STORAGE_KEY, raw)
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
  }
}

const sample: LocalPlayerData = {
  version: 1,
  scores: [{ gameId: 'example-game', score: 12.5, recordedAt: '2026-10-09T12:00:00.000Z' }],
}

test('missing data returns a fresh empty record without writing to storage', () => {
  const storage = memoryStorage()
  const first = loadLocalPlayerData(storage)
  first.scores.push(sample.scores[0]!)
  assert.deepEqual(loadLocalPlayerData(storage), { version: 1, scores: [] })
  assert.equal(storage.values.size, 0)
})

test('scores round-trip through the namespaced storage key', () => {
  const storage = memoryStorage()
  assert.equal(saveLocalPlayerData(sample, storage), true)
  assert.deepEqual(loadLocalPlayerData(storage), sample)
  assert.deepEqual([...storage.values.keys()], [LOCAL_PLAYER_STORAGE_KEY])
})

test('malformed, incompatible, or invalid stored data falls back without overwriting it', () => {
  for (const raw of [
    '{broken', 'null', '[]',
    '{"version":2,"scores":[]}',
    '{"version":1,"scores":{}}',
    '{"version":1,"scores":[null]}',
    '{"version":1,"scores":[{"gameId":"","score":1,"recordedAt":"2026-10-09"}]}',
    '{"version":1,"scores":[{"gameId":"g","score":"1","recordedAt":"2026-10-09"}]}',
    '{"version":1,"scores":[{"gameId":"g","score":1,"recordedAt":"invalid"}]}',
  ]) {
    const storage = memoryStorage(raw)
    assert.deepEqual(loadLocalPlayerData(storage), { version: 1, scores: [] })
    assert.equal(storage.values.get(LOCAL_PLAYER_STORAGE_KEY), raw)
  }
})

test('storage access and quota failures are handled explicitly', () => {
  const storage: PlayerStorage = {
    getItem() { throw new Error('Access denied') },
    setItem() { throw new Error('Quota exceeded') },
  }
  assert.deepEqual(loadLocalPlayerData(storage), { version: 1, scores: [] })
  assert.equal(saveLocalPlayerData(sample, storage), false)
})

test('nonfinite scores are rejected without writing', () => {
  const storage = memoryStorage()
  for (const score of [NaN, Infinity, -Infinity]) {
    assert.equal(saveLocalPlayerData({
      version: 1,
      scores: [{ ...sample.scores[0]!, score }],
    }, storage), false)
  }
  assert.equal(storage.values.size, 0)
})

test('loading and saving are safe when no browser storage exists', () => {
  assert.deepEqual(loadLocalPlayerData(), { version: 1, scores: [] })
  assert.equal(saveLocalPlayerData(sample), false)
})
