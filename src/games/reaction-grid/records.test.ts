import assert from 'node:assert/strict'
import test from 'node:test'
import { bestGameScore, loadGameRecords, personalTopTen, recordsKey, saveGameRecord } from '../../data/gameRecords.ts'
import { averageReaction, finalScore, reactionAwardTenths, SCORING_VERSION, type Difficulty, type GridRecord, type Quadrant } from './logic.ts'
import { gridRecordRules, validateGridRecord } from './records.ts'

function record(id = 'run', ms = 229.123456, difficulty: Difficulty = 'normal', scoringVersion = SCORING_VERSION): GridRecord {
  const rounds = Array.from({ length: 5 }, (_, i) => ({ reactionMs: ms, awardTenths: reactionAwardTenths(ms, difficulty, scoringVersion), penaltyPoints: 0, targetQuadrant: i % 4 as Quadrant }))
  return { runId: id, gameId: 'reaction-grid', difficultyId: difficulty, scoringVersion, completedAt: '2026-10-10T12:00:00Z', score: finalScore(rounds), details: { rounds, averageMs: averageReaction(rounds) } }
}
function memoryStorage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
}

test('Grid retains 10 per mode, prevents duplicates, shows best across modes, and isolates other games', () => {
  const storage = memoryStorage()
  storage.setItem(recordsKey('reaction-simple'), 'untouched-simple-records')
  storage.setItem('piemanolympics:player:v1', 'untouched-legacy-player')
  for (const mode of ['normal', 'hard', 'pieman'] as Difficulty[]) {
    for (let i = 0; i < 15; i++) assert.equal(saveGameRecord(record(`${mode}-${i}`, 200 - i, mode), gridRecordRules, storage), 'saved')
  }
  const loaded = loadGameRecords(gridRecordRules, storage)
  assert.equal(loaded.records.length, 30)
  assert.equal(personalTopTen(loaded.records, 'normal', SCORING_VERSION, gridRecordRules).length, 10)
  assert.equal(personalTopTen(loaded.records, 'normal', SCORING_VERSION, gridRecordRules)[0].runId, 'normal-14')
  assert.equal(saveGameRecord(record('normal-14'), gridRecordRules, storage), 'duplicate')
  const before = storage.getItem(recordsKey('reaction-grid'))
  assert.equal(saveGameRecord(record('slow', 1000), gridRecordRules, storage), 'not-qualified')
  assert.equal(storage.getItem(recordsKey('reaction-grid')), before)
  assert.equal(bestGameScore('reaction-grid', SCORING_VERSION, storage), loaded.records.find((r) => r.runId === 'pieman-14')?.score)
  assert.equal(storage.getItem(recordsKey('reaction-simple')), 'untouched-simple-records')
  assert.equal(storage.getItem('piemanolympics:player:v1'), 'untouched-legacy-player')
})

test('raw Grid times and target quadrants survive storage; only valid complete results qualify', () => {
  const r = record()
  const storage = memoryStorage()
  assert.equal(saveGameRecord(r, gridRecordRules, storage), 'saved')
  assert.deepEqual(loadGameRecords(gridRecordRules, storage).records[0], r)
  for (const invalid of [
    { ...r, gameId: 'reaction-simple' }, { ...r, scoringVersion: 4 }, { ...r, difficultyId: 'other' }, { ...r, score: NaN },
    { ...r, details: { ...r.details, averageMs: 0 } },
    { ...r, details: { ...r.details, rounds: r.details.rounds.slice(0, 4) } },
    ...[{ targetQuadrant: 4 }, { targetQuadrant: 0.5 }, { targetQuadrant: '0' }, { awardTenths: 1000 }, { penaltyPoints: -1 }, { reactionMs: Infinity }].map((change) => ({ ...r, details: { ...r.details, rounds: r.details.rounds.map((round) => ({ ...round, ...change })) } })),
  ]) assert.equal(validateGridRecord(invalid), false)
  const pieman = record('pieman', 100, 'pieman')
  assert.equal(validateGridRecord({ ...pieman, details: { ...pieman.details, rounds: pieman.details.rounds.map((round) => ({ ...round, penaltyPoints: 1 })) } }), false)
})

test('Grid preserves legacy scoring records and ranks new scores separately', () => {
  const storage = memoryStorage()
  const legacy = record('legacy', 250, 'normal', 1)
  const previous = record('previous', 250, 'normal', 2)
  const current = record('current', 300)
  assert.equal(saveGameRecord(legacy, gridRecordRules, storage), 'saved')
  assert.equal(saveGameRecord(previous, gridRecordRules, storage), 'saved')
  assert.equal(saveGameRecord(current, gridRecordRules, storage), 'saved')
  const loaded = loadGameRecords(gridRecordRules, storage)
  assert.equal(loaded.available, true)
  assert.deepEqual(loaded.records.find((r) => r.runId === 'legacy'), legacy)
  assert.deepEqual(loaded.records.find((r) => r.runId === 'previous'), previous)
  assert.equal(personalTopTen(loaded.records, 'normal', SCORING_VERSION, gridRecordRules)[0].runId, 'current')
  assert.equal(bestGameScore('reaction-grid', SCORING_VERSION, storage), 25)
  assert.notEqual(legacy.score, current.score)
})

test('Grid ties are deterministic and malformed, blocked, or full storage is preserved honestly', () => {
  assert.ok(gridRecordRules.compare(record('fast', 80), record('slow', 90)) < 0)
  assert.ok(gridRecordRules.compare({ ...record('early'), completedAt: '2026-10-09T12:00:00Z' }, record('late')) < 0)
  assert.ok(gridRecordRules.compare(record('a'), record('b')) < 0)
  const storage = memoryStorage()
  for (const raw of ['bad-json', '{}', '{"version":2,"records":[]}', JSON.stringify({ version: 1, records: [{ ...record(), scoringVersion: 4 }] })]) {
    storage.setItem(recordsKey('reaction-grid'), raw)
    assert.equal(loadGameRecords(gridRecordRules, storage).available, false)
    assert.equal(saveGameRecord(record(), gridRecordRules, storage), 'failed')
    assert.equal(storage.getItem(recordsKey('reaction-grid')), raw)
  }
  const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  assert.equal(saveGameRecord(record(), gridRecordRules, blocked), 'failed')
  const full = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  assert.equal(saveGameRecord(record(), gridRecordRules, full), 'failed')
  assert.equal(saveGameRecord(record(), gridRecordRules), 'failed')
})
