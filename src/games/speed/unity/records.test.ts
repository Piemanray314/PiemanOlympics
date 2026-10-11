import assert from 'node:assert/strict'
import test from 'node:test'
import { bestGameScore, loadGameRecords, personalTopTen, recordsKey, saveGameRecord } from '../../../data/gameRecords.ts'
import type { PlayerStorage } from '../../../data/localPlayerStorage.ts'
import type { Difficulty } from '../shared/grid.ts'
import { unityScore } from './logic.ts'
import { recordRules, validateRecord, type UnityRecord } from './records.ts'

function record(runId = 'run', boardsCompleted = 5, difficulty: Difficulty = 'normal', version = 2): UnityRecord {
  return {
    runId, gameId: 'speed-unity', difficultyId: difficulty, completedAt: '2026-10-10T15:00:00.000Z', scoringVersion: version,
    score: unityScore(boardsCompleted, difficulty, version), details: { boardsCompleted, squaresToggled: boardsCompleted + 3, durationMs: 40_000 }
  }
}
function storage(): PlayerStorage {
  const data = new Map<string, string>()
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value) } }
}

test('Unity validates complete 40-second results and recomputes game-local scoring', () => {
  const valid = record()
  assert.ok(validateRecord(valid))
  for (const difficulty of ['normal', 'hard', 'pieman'] as Difficulty[]) assert.ok(validateRecord(record('mode', 9, difficulty)))
  for (const bad of [
    { ...valid, gameId: 'other-game' }, { ...valid, difficultyId: 'unknown' }, { ...valid, scoringVersion: 3 },
    { ...valid, score: valid.score + 1 }, { ...valid, score: Infinity }, { ...valid, details: null },
    { ...valid, details: { ...valid.details, durationMs: 39_999 } },
    { ...valid, details: { ...valid.details, boardsCompleted: -1 } },
    { ...valid, details: { ...valid.details, boardsCompleted: 1.5 } },
    { ...valid, details: { ...valid.details, squaresToggled: valid.details.boardsCompleted - 1 } },
  ]) assert.equal(validateRecord(bad), false)
})

test('Unity stores Top 10 per difficulty, deduplicates, updates Best and isolates games', () => {
  const local = storage()
  for (let i = 0; i < 15; i++) assert.equal(saveGameRecord(record('run-' + i, i + 1), recordRules, local), 'saved')
  const loaded = loadGameRecords(recordRules, local)
  assert.equal(loaded.records.length, 10)
  assert.deepEqual(personalTopTen(loaded.records, 'normal', 2, recordRules).map((r) => r.details.boardsCompleted), [15, 14, 13, 12, 11, 10, 9, 8, 7, 6])
  assert.equal(saveGameRecord(record('run-14', 15), recordRules, local), 'duplicate')
  const before = local.getItem(recordsKey('speed-unity'))
  assert.equal(saveGameRecord(record('low', 1), recordRules, local), 'not-qualified')
  assert.equal(local.getItem(recordsKey('speed-unity')), before)
  const hard = record('hard', 20, 'hard')
  assert.equal(saveGameRecord(hard, recordRules, local), 'saved')
  assert.equal(bestGameScore('speed-unity', 2, local), hard.score)
  assert.equal(bestGameScore('speed-unity', 3, local), null)
  assert.equal(loadGameRecords(recordRules, local).records.length, 11)
  assert.equal(local.getItem(recordsKey('reaction-simple')), null)
})

test('Unity ties use earlier UTC completion then stable run ID', () => {
  const first = record('a')
  const second = record('b')
  assert.ok(recordRules.compare(first, second) < 0)
  const later = { ...first, completedAt: '2026-10-10T15:01:00.000Z' }
  assert.ok(recordRules.compare(first, later) < 0)
  assert.equal(recordRules.compare(first, first), 0)
})

test('Unity preserves malformed/incompatible data and handles read/write failures honestly', () => {
  for (const raw of ['{bad', JSON.stringify({ version: 2, records: [] }), JSON.stringify({ version: 1, records: [{ ...record(), score: 999 }] })]) {
    const local = storage()
    local.setItem(recordsKey('speed-unity'), raw)
    assert.equal(loadGameRecords(recordRules, local).available, false)
    assert.equal(saveGameRecord(record(), recordRules, local), 'failed')
    assert.equal(local.getItem(recordsKey('speed-unity')), raw)
  }
  const blocked: PlayerStorage = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  const full: PlayerStorage = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  assert.equal(loadGameRecords(recordRules, blocked).available, false)
  assert.equal(saveGameRecord(record(), recordRules, blocked), 'failed')
  assert.equal(saveGameRecord(record(), recordRules, full), 'failed')
})

test('unity preserves original scores and ranks current version separately', () => {
  const local = storage()
  const originals = (['normal', 'hard', 'pieman'] as Difficulty[]).map((mode) => record('old-' + mode, 5, mode, 1))
  assert.deepEqual(originals.map((r) => r.score), [5, 7, 10])
  for (const original of originals) assert.equal(saveGameRecord(original, recordRules, local), 'saved')
  const before = local.getItem(recordsKey('speed-unity'))
  assert.deepEqual(loadGameRecords(recordRules, local).records, originals)
  assert.equal(local.getItem(recordsKey('speed-unity')), before)
  assert.equal(bestGameScore('speed-unity', 2, local), null)
  const current = record('new', 5, 'normal')
  assert.equal(saveGameRecord(current, recordRules, local), 'saved')
  const loaded = loadGameRecords(recordRules, local).records
  assert.deepEqual(loaded.filter((r) => r.scoringVersion === 1), originals)
  assert.deepEqual(personalTopTen(loaded, 'normal', 1, recordRules), [originals[0]])
  assert.deepEqual(personalTopTen(loaded, 'normal', 2, recordRules), [current])
  assert.equal(bestGameScore('speed-unity', 2, local), current.score)
  assert.equal(validateRecord({ ...originals[0], scoringVersion: 2 }), false)
})
