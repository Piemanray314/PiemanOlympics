import assert from 'node:assert/strict'
import test from 'node:test'
import { bestGameScore, loadGameRecords, personalTopTen, recordsKey, saveGameRecord } from '../../data/gameRecords.ts'
import { averageReaction, finalScore, reactionAwardTenths, SCORING_VERSION, type Difficulty, type CirclesRecord, type CircleIndex } from './logic.ts'
import { circlesRecordRules, validateCirclesRecord } from './records.ts'

function record(id = 'run', ms = 229.123456, difficulty: Difficulty = 'normal', scoringVersion = SCORING_VERSION): CirclesRecord {
  const rounds = Array.from({ length: 5 }, (_, i) => ({ reactionMs: ms, awardTenths: reactionAwardTenths(ms, difficulty, scoringVersion), penaltyPoints: 0, targetCircle: (difficulty === 'pieman' ? i % 2 : 0) as CircleIndex }))
  return { runId: id, gameId: 'reaction-circles', difficultyId: difficulty, scoringVersion, completedAt: '2026-10-10T12:00:00Z', score: finalScore(rounds), details: { rounds, averageMs: averageReaction(rounds) } }
}
function memoryStorage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
}

test('Circles preserves original t=300 records separately from current t=360 scores', () => {
  const storage = memoryStorage()
  const legacy = record('legacy', 360, 'normal', 1)
  const current = record('current', 360)
  assert.equal(saveGameRecord(legacy, circlesRecordRules, storage), 'saved')
  assert.equal(saveGameRecord(current, circlesRecordRules, storage), 'saved')
  const loaded = loadGameRecords(circlesRecordRules, storage)
  assert.equal(loaded.available, true)
  assert.deepEqual(loaded.records.find((r) => r.runId === 'legacy'), legacy)
  assert.equal(personalTopTen(loaded.records, 'normal', SCORING_VERSION, circlesRecordRules)[0].runId, 'current')
  assert.equal(bestGameScore('reaction-circles', SCORING_VERSION, storage), 25)
  assert.notEqual(legacy.score, current.score)
})

test('Circles retains 10 per mode, prevents duplicates, shows best across modes, and isolates other games', () => {
  const storage = memoryStorage()
  storage.setItem(recordsKey('reaction-simple'), 'untouched-simple-records')
  storage.setItem('piemanolympics:player:v1', 'untouched-legacy-player')
  for (const mode of ['normal', 'hard', 'pieman'] as Difficulty[]) {
    for (let i = 0; i < 15; i++) assert.equal(saveGameRecord(record(`${mode}-${i}`, 200 - i, mode), circlesRecordRules, storage), 'saved')
  }
  const loaded = loadGameRecords(circlesRecordRules, storage)
  assert.equal(loaded.records.length, 30)
  assert.equal(personalTopTen(loaded.records, 'normal', SCORING_VERSION, circlesRecordRules).length, 10)
  assert.equal(personalTopTen(loaded.records, 'normal', SCORING_VERSION, circlesRecordRules)[0].runId, 'normal-14')
  assert.equal(saveGameRecord(record('normal-14'), circlesRecordRules, storage), 'duplicate')
  const before = storage.getItem(recordsKey('reaction-circles'))
  assert.equal(saveGameRecord(record('slow', 1000), circlesRecordRules, storage), 'not-qualified')
  assert.equal(storage.getItem(recordsKey('reaction-circles')), before)
  assert.equal(bestGameScore('reaction-circles', SCORING_VERSION, storage), loaded.records.find((r) => r.runId === 'pieman-14')?.score)
  assert.equal(storage.getItem(recordsKey('reaction-simple')), 'untouched-simple-records')
  assert.equal(storage.getItem('piemanolympics:player:v1'), 'untouched-legacy-player')
})

test('raw Circles times and target indices survive storage; only valid complete results qualify', () => {
  const r = record()
  const storage = memoryStorage()
  assert.equal(saveGameRecord(r, circlesRecordRules, storage), 'saved')
  assert.deepEqual(loadGameRecords(circlesRecordRules, storage).records[0], r)
  assert.equal(validateCirclesRecord({ ...r, details: { ...r.details, rounds: r.details.rounds.map((round) => ({ ...round, targetCircle: 1 })) } }), false)
  for (const invalid of [
    { ...r, gameId: 'reaction-simple' }, { ...r, scoringVersion: 3 }, { ...r, difficultyId: 'other' }, { ...r, score: NaN },
    { ...r, details: { ...r.details, averageMs: 0 } },
    { ...r, details: { ...r.details, rounds: r.details.rounds.slice(0, 4) } },
    ...[{ targetCircle: 4 }, { targetCircle: 0.5 }, { targetCircle: '0' }, { awardTenths: 1000 }, { penaltyPoints: -1 }, { reactionMs: Infinity }].map((change) => ({ ...r, details: { ...r.details, rounds: r.details.rounds.map((round) => ({ ...round, ...change })) } })),
  ]) assert.equal(validateCirclesRecord(invalid), false)
  const pieman = record('pieman', 100, 'pieman')
  assert.equal(validateCirclesRecord({ ...pieman, details: { ...pieman.details, rounds: pieman.details.rounds.map((round) => ({ ...round, penaltyPoints: 1 })) } }), false)
})


test('Circles ties are deterministic and malformed, blocked, or full storage is preserved honestly', () => {
  assert.ok(circlesRecordRules.compare(record('fast', 80), record('slow', 90)) < 0)
  assert.ok(circlesRecordRules.compare({ ...record('early'), completedAt: '2026-10-09T12:00:00Z' }, record('late')) < 0)
  assert.ok(circlesRecordRules.compare(record('a'), record('b')) < 0)
  const storage = memoryStorage()
  for (const raw of ['bad-json', '{}', '{"version":2,"records":[]}', JSON.stringify({ version: 1, records: [{ ...record(), scoringVersion: 3 }] })]) {
    storage.setItem(recordsKey('reaction-circles'), raw)
    assert.equal(loadGameRecords(circlesRecordRules, storage).available, false)
    assert.equal(saveGameRecord(record(), circlesRecordRules, storage), 'failed')
    assert.equal(storage.getItem(recordsKey('reaction-circles')), raw)
  }
  const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  assert.equal(saveGameRecord(record(), circlesRecordRules, blocked), 'failed')
  const full = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  assert.equal(saveGameRecord(record(), circlesRecordRules, full), 'failed')
  assert.equal(saveGameRecord(record(), circlesRecordRules), 'failed')
})
