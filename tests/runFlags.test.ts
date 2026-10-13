import assert from 'node:assert/strict'
import test from 'node:test'
import { displayFlag, recordFlags, scoreFlags } from '../src/data/runFlags.ts'
import { isRunRecord } from '../src/types/records.ts'
import { saveGameRecord, loadGameRecords } from '../src/data/gameRecords.ts'
import { recordRules } from '../src/games/speed/unity/records.ts'
import type { UnityRecord } from '../src/games/speed/unity/records.ts'
import { unityScore } from '../src/games/speed/unity/logic.ts'

test('flag boundaries are strict; all flags remain saved but only the highest priority displays', () => {
  for (const [gameId, suspicious, likely] of [['speed-unity',80,100],['speed-unique',150,250],['memory-numbers',90,120]] as const) {
    const flags = (score: number) => scoreFlags({ gameId, difficultyId: 'normal', score })
    assert.deepEqual(flags(suspicious), [])
    assert.deepEqual(flags(suspicious + 0.1), ['suspicious'])
    assert.deepEqual(flags(likely), ['suspicious'])
    assert.deepEqual(flags(likely + 0.1), ['likely-cheated', 'suspicious'])
  }
  for (const [difficultyId, suspicious, likely] of [['hard',120,160],['pieman',150,200]] as const) {
    assert.deepEqual(scoreFlags({ gameId: 'memory-numbers', difficultyId, score: suspicious }), [])
    assert.deepEqual(scoreFlags({ gameId: 'memory-numbers', difficultyId, score: likely + 1 }), ['likely-cheated', 'suspicious'])
  }
  assert.deepEqual(scoreFlags({ gameId: 'memory-grid', difficultyId: 'normal', score: -1 }, 96), ['likely-cheated'])
  assert.deepEqual(scoreFlags({ gameId: 'memory-grid', difficultyId: 'normal', score: 97 }, 96), ['likely-cheated'])
  assert.deepEqual(scoreFlags({ gameId: 'memory-grid', difficultyId: 'normal', score: 96 }, 96), [])
  assert.equal(displayFlag(['impure', 'suspicious', 'likely-cheated']), 'Likely Cheated')
  assert.equal(displayFlag(['impure', 'suspicious']), 'Suspicious')
  assert.equal(displayFlag(['impure']), 'Impure')
  assert.equal(displayFlag([]), null)
})
test('multiple flags do not change scores or ranking; legacy Impure and unknown-field storage checks remain compatible', () => {
  const record: UnityRecord = { runId: 'high-score', gameId: 'speed-unity', difficultyId: 'normal', scoringVersion: 2, score: unityScore(100, 'normal', 2), completedAt: '2026-10-12T00:00:00.000Z', impure: true,
    details: { boardsCompleted: 100, squaresToggled: 10000, durationMs: 40000 } }
  const map = new Map<string, string>()
  const storage = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value) } }
  assert.equal(saveGameRecord(record, recordRules, storage), 'saved')
  const loaded = loadGameRecords(recordRules, storage).records[0]
  assert.deepEqual(loaded.flags, ['likely-cheated', 'suspicious', 'impure'])
  assert.equal(loaded.score, record.score)
  assert.equal(recordRules.compare(record, loaded), 0)
  assert.deepEqual(recordFlags({ ...record, score: 0 }), ['impure'])
  assert.equal(isRunRecord({ ...record, flags: ['impure', 'unknown'] }), false)
  assert.equal(isRunRecord({ ...record, flags: ['impure', 'impure'] }), false)
})
