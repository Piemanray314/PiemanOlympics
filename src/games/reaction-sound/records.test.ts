import assert from 'node:assert/strict'
import test from 'node:test'
import { loadGameRecords, personalTopTen, recordsKey, saveGameRecord } from '../../data/gameRecords.ts'
import { averageReaction, finalScore, reactionAwardTenths, SCORING_VERSION, type Difficulty, type SoundRecord } from './logic.ts'
import { soundRecordRules, validateSoundRecord } from './records.ts'
import { formatScore, type RecordRules, type RunRecord } from '../../types/records.ts'

function record(id = 'run-1', ms = 100, mode: Difficulty = 'normal', completedAt = '2026-10-10T12:00:00.000Z', scoringVersion = SCORING_VERSION): SoundRecord {
  const rounds = Array.from({ length: 5 }, () => ({ reactionMs: ms, awardTenths: reactionAwardTenths(ms, mode), penaltyPoints: 0, timingMethod: 'output-timestamp' as const }))
  return { runId: id, gameId: 'reaction-sound', difficultyId: mode, scoringVersion, completedAt, score: finalScore(rounds), details: { rounds, averageMs: averageReaction(rounds) } }
}
function memoryStorage() {
  const values = new Map<string, string>()
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
}
test('best 10 per difficulty, duplicate prevention, and no storage rewrite for nonqualifying runs', () => {
  const storage = memoryStorage()
  for (let i = 0; i < 15; i++) assert.equal(saveGameRecord(record(`r${i}`, 200 - i), soundRecordRules, storage), 'saved')
  assert.equal(saveGameRecord(record('hard', 100, 'hard'), soundRecordRules, storage), 'saved')
  const data = loadGameRecords(soundRecordRules, storage)
  const top = personalTopTen(data.records, 'normal', SCORING_VERSION, soundRecordRules)
  assert.equal(top.length, 10)
  assert.equal(top[0].runId, 'r14')
  assert.equal(top.at(-1)?.runId, 'r5')
  assert.equal(data.records.length, 11)
  assert.equal(saveGameRecord(record('r14', 100), soundRecordRules, storage), 'duplicate')
  const before = storage.getItem(recordsKey('reaction-sound'))
  assert.equal(saveGameRecord(record('slow', 1000), soundRecordRules, storage), 'not-qualified')
  assert.equal(storage.getItem(recordsKey('reaction-sound')), before)
})
test('tie order: score, raw average, earlier timestamp, then stable run ID', () => {
  const fast = record('fast', 80), slow = record('slow', 90)
  assert.equal(fast.score, slow.score)
  assert.ok(soundRecordRules.compare(fast, slow) < 0)
  const early = record('early', 80, 'normal', '2026-10-09T00:00:00.000Z')
  assert.ok(soundRecordRules.compare(early, fast) < 0)
  assert.ok(soundRecordRules.compare(record('a'), record('b')) < 0)
  assert.equal(soundRecordRules.compare(fast, fast), 0)
})
test('complete valid records only; raw reaction measurements round-trip unchanged', () => {
  const r = record('raw', 156.123456789)
  assert.ok(validateSoundRecord(r))
  const storage = memoryStorage()
  saveGameRecord(r, soundRecordRules, storage)
  assert.deepEqual(loadGameRecords(soundRecordRules, storage).records[0], r)
  for (const invalid of [
    { ...r, score: NaN }, { ...r, score: -1 }, { ...r, scoringVersion: 2 }, { ...r, gameId: 'other' },
    { ...r, details: { ...r.details, rounds: r.details.rounds.slice(0, 4) } },
    { ...r, details: { ...r.details, averageMs: 0 } },
    { ...r, details: { ...r.details, rounds: r.details.rounds.map((round) => ({ ...round, awardTenths: 999 })) } },
    { ...r, details: { ...r.details, rounds: r.details.rounds.map((round) => ({ ...round, timingMethod: 'unknown' })) } },
    { ...r, details: { ...r.details, rounds: r.details.rounds.map((round) => ({ ...round, penaltyPoints: -1 })) } },
  ]) assert.equal(validateSoundRecord(invalid), false)
})
test('corrupted, incompatible, missing, unavailable, and quota-failed storage', () => {
  const storage = memoryStorage()
  assert.deepEqual(loadGameRecords(soundRecordRules, storage), { available: true, records: [] })
  for (const raw of ['bad-json', '{}', '{"version":2,"records":[]}', JSON.stringify({ version: 1, records: [{ ...record(), scoringVersion: 2 }] })]) {
    storage.setItem(recordsKey('reaction-sound'), raw)
    assert.equal(loadGameRecords(soundRecordRules, storage).available, false)
    assert.equal(saveGameRecord(record(), soundRecordRules, storage), 'failed')
    assert.equal(storage.getItem(recordsKey('reaction-sound')), raw)
  }
  const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  assert.equal(loadGameRecords(soundRecordRules, blocked).available, false)
  assert.equal(saveGameRecord(record(), soundRecordRules, blocked), 'failed')
  const full = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  assert.equal(saveGameRecord(record(), soundRecordRules, full), 'failed')
  assert.equal(saveGameRecord(record(), soundRecordRules), 'failed')
})
test('shared ranking supports lower-is-better, preserves version partitions, and formats 0–2 decimals', () => {
  const rules: RecordRules<RunRecord> = { gameId: 'future', validate: (r): r is RunRecord => typeof r === 'object' && r !== null, compare: (a, b) => a.score - b.score }
  const storage = memoryStorage()
  const base = { ...record(), gameId: 'future', scoringVersion: 1, details: {} }
  saveGameRecord({ ...base, runId: 'v1', score: 20 }, rules, storage)
  saveGameRecord({ ...base, runId: 'v2', score: 5, scoringVersion: 2 }, rules, storage)
  saveGameRecord({ ...base, runId: 'v1-better', score: 10 }, rules, storage)
  const data = loadGameRecords(rules, storage)
  assert.equal(data.records.length, 3)
  assert.deepEqual(personalTopTen(data.records, 'normal', 1, rules).map((r) => r.runId), ['v1-better', 'v1'])
  assert.equal(formatScore(7, 0), '7')
  assert.equal(formatScore(7, 1), '7.0')
  assert.equal(formatScore(7, 2), '7.00')
})

