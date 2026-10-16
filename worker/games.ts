import { behavioralFlags } from '../src/data/antiCheatFlags.ts'
import { physicsReplayGames } from './physicsReplayGames.ts'
import { metadata as flexibility } from '../src/games/focus/flexibility/metadata.ts'
import { validateRecord as flexibilityValidate } from '../src/games/focus/flexibility/records.ts'
import { metadata as shot } from '../src/games/physics/shot-basic/metadata.ts'
import { validateRecord as shotValidate } from '../src/games/physics/shot-basic/records.ts'
import { metadata as shotAdvanced } from '../src/games/physics/shot-advanced/metadata.ts'
import { validateRecord as shotAdvancedValidate } from '../src/games/physics/shot-advanced/records.ts'
import type { RunRecord } from '../src/types/records.ts'
import { assert } from './security.ts'
import { resultDetails } from './resultDetails.ts'
import { scoreFlags } from '../src/data/runFlags.ts'
import { metadata as imposter } from '../src/games/color/imposter/metadata.ts'
import { validateRecord as imposterValidate } from '../src/games/color/imposter/records.ts'
import { metadata as replicate } from '../src/games/color/replicate/metadata.ts'
import { validateRecord as replicateValidate } from '../src/games/color/replicate/records.ts'
import { metadata as mixing } from '../src/games/color/mixing/metadata.ts'
import { validateRecord as mixingValidate } from '../src/games/color/mixing/records.ts'
import { metadata as lightness } from '../src/games/color/lightness/metadata.ts'
import { validateRecord as lightnessValidate } from '../src/games/color/lightness/records.ts'
import { metadata as jumble } from '../src/games/focus/jumble/metadata.ts'
import { validateRecord as jumbleValidate } from '../src/games/focus/jumble/records.ts'
import { metadata as cups } from '../src/games/focus/cups/metadata.ts'
import { validateRecord as cupsValidate } from '../src/games/focus/cups/records.ts'
import { metadata as counting } from '../src/games/focus/counting/metadata.ts'
import { validateRecord as countingValidate } from '../src/games/focus/counting/records.ts'
import { metadata as numbers } from '../src/games/memory/numbers/metadata.ts'
import { validateRecord as numbersValidate } from '../src/games/memory/numbers/records.ts'
import { metadata as position } from '../src/games/memory/position/metadata.ts'
import { validateRecord as positionValidate } from '../src/games/memory/position/records.ts'
import { metadata as memoryGrid } from '../src/games/memory/grid/metadata.ts'
import { validateRecord as memoryGridValidate } from '../src/games/memory/grid/records.ts'
import { metadata as absolution } from '../src/games/memory/absolution/metadata.ts'
import { validateRecord as absolutionValidate } from '../src/games/memory/absolution/records.ts'
import { metadata as simple } from '../src/games/reaction/simple/metadata.ts'
import { validateRecord as simpleValidate } from '../src/games/reaction/simple/records.ts'
import { metadata as quadrant } from '../src/games/reaction/quadrant/metadata.ts'
import { validateRecord as quadrantValidate } from '../src/games/reaction/quadrant/records.ts'
import { metadata as circles } from '../src/games/reaction/circles/metadata.ts'
import { validateRecord as circlesValidate } from '../src/games/reaction/circles/records.ts'
import { metadata as sound } from '../src/games/reaction/sound/metadata.ts'
import { validateRecord as soundValidate } from '../src/games/reaction/sound/records.ts'
import { metadata as unity } from '../src/games/speed/unity/metadata.ts'
import { validateRecord as unityValidate } from '../src/games/speed/unity/records.ts'
import { metadata as unique } from '../src/games/speed/unique/metadata.ts'
import { validateRecord as uniqueValidate } from '../src/games/speed/unique/records.ts'
import { metadata as matchPairs } from '../src/games/speed/match-pairs/metadata.ts'
import { validateRecord as matchPairsValidate } from '../src/games/speed/match-pairs/records.ts'
import { metadata as matchRemove } from '../src/games/speed/match-remove/metadata.ts'
import { validateRecord as matchRemoveValidate } from '../src/games/speed/match-remove/records.ts'
import { metadata as spam } from '../src/games/speed/spam/metadata.ts'
import { validateRecord as spamValidate } from '../src/games/speed/spam/records.ts'
import { metadata as rotation } from '../src/games/speed/rotation/metadata.ts'
import { validateRecord as rotationValidate } from '../src/games/speed/rotation/records.ts'
import { metadata as alternate } from '../src/games/speed/alternate/metadata.ts'
import { validateRecord as alternateValidate } from '../src/games/speed/alternate/records.ts'
import { metadata as compare } from '../src/games/speed/compare/metadata.ts'
import { validateRecord as compareValidate } from '../src/games/speed/compare/records.ts'
import { metadata as speedAim } from '../src/games/aim/speed-aim/metadata.ts'
import { validateRecord as speedAimValidate } from '../src/games/aim/speed-aim/records.ts'
import { metadata as tracking } from '../src/games/aim/tracking/metadata.ts'
import { validateRecord as trackingValidate } from '../src/games/aim/tracking/records.ts'
import { metadata as precision } from '../src/games/aim/precision/metadata.ts'
import { validateRecord as precisionValidate } from '../src/games/aim/precision/records.ts'
import { metadata as range } from '../src/games/aim/range/metadata.ts'
import { validateRecord as rangeValidate } from '../src/games/aim/range/records.ts'
import { metadata as basic } from '../src/games/timing/basic/metadata.ts'
import { validateRecord as basicValidate } from '../src/games/timing/basic/records.ts'
import { metadata as stopwatch } from '../src/games/timing/stopwatch/metadata.ts'
import { validateRecord as stopwatchValidate } from '../src/games/timing/stopwatch/records.ts'
import { metadata as metronome } from '../src/games/timing/metronome/metadata.ts'
import { validateRecord as metronomeValidate } from '../src/games/timing/metronome/records.ts'

export const onlineGames = [
  ...physicsReplayGames.map(game => ({ metadata: game.metadata, validate: game.validateRecord, maxPoints: game.maxPoints })),
  { metadata: flexibility, validate: flexibilityValidate, maxPoints: [50, 75, 120] },
  { metadata: shot, validate: shotValidate, maxPoints: [80, 96, 120] },
  { metadata: shotAdvanced, validate: shotAdvancedValidate, maxPoints: [60, 100, 125] },
  { metadata: mixing, validate: mixingValidate, maxPoints: [75,125,175] },
  { metadata: imposter, validate: imposterValidate, maxPoints: null },
  { metadata: replicate, validate: replicateValidate, maxPoints: [75,125,175] },
  { metadata: lightness, validate: lightnessValidate, maxPoints: [75,125,160] },
  { metadata: jumble, validate: jumbleValidate, maxPoints: [75,100,175] },
  { metadata: cups, validate: cupsValidate, maxPoints: [60, 100, 150] },
  { metadata: counting, validate: countingValidate, maxPoints: [78.6,98.8,145.2] },
  { metadata: numbers, validate: numbersValidate, maxPoints: [109, 132, 165] },
  { metadata: position, validate: positionValidate, maxPoints: [50,100,150] },
  { metadata: memoryGrid, validate: memoryGridValidate, maxPoints: [96,128,192] },
  { metadata: absolution, validate: absolutionValidate, maxPoints: [75,125,200] },
  { metadata: simple, validate: simpleValidate, maxPoints: [55,65,75] },
  { metadata: quadrant, validate: quadrantValidate, maxPoints: [55,65,75] },
  { metadata: circles, validate: circlesValidate, maxPoints: [55,65,75] },
  { metadata: sound, validate: soundValidate, maxPoints: [55,65,75] },
  { metadata: unity, validate: unityValidate, maxPoints: null },
  { metadata: unique, validate: uniqueValidate, maxPoints: null },
  { metadata: matchPairs, validate: matchPairsValidate, maxPoints: [50,75,100] },
  { metadata: matchRemove, validate: matchRemoveValidate, maxPoints: [50,80,100] },
  { metadata: spam, validate: spamValidate, maxPoints: [50,60,100] },
  { metadata: rotation, validate: rotationValidate, maxPoints: [50,75,100] },
  { metadata: alternate, validate: alternateValidate, maxPoints: [50,75,100] },
  { metadata: compare, validate: compareValidate, maxPoints: [50,75,100] },
  { metadata: speedAim, validate: speedAimValidate, maxPoints: [50,75,100] },
  { metadata: tracking, validate: trackingValidate, maxPoints: [45,65,85] },
  { metadata: precision, validate: precisionValidate, maxPoints: [50,80,120] },
  { metadata: range, validate: rangeValidate, maxPoints: [60,100,120] },
  { metadata: basic, validate: basicValidate, maxPoints: [100,120,150] },
  { metadata: stopwatch, validate: stopwatchValidate, maxPoints: [50,100,150] },
  { metadata: metronome, validate: metronomeValidate, maxPoints: [60,100,150] },
] as const

export function gameConfig(id: unknown, difficulty: unknown, version: unknown, currentOnly = false) {
  const config = onlineGames.find(game => game.metadata.id === id)
  assert(!currentOnly || !config || !('replaySubmission' in config.metadata), 400, 'Physics clears use replay submissions')
  assert(config && ['normal', 'hard', 'pieman'].includes(String(difficulty)) && typeof version === 'number' && Number.isInteger(version)
    && version >= 1 && version <= config.metadata.scoringVersion && (!currentOnly || version === config.metadata.scoringVersion), 400, 'Unsupported game, difficulty or scoring version')
  return config
}

export function validateSubmission(value: unknown): RunRecord {
  assert(value && typeof value === 'object', 400, 'Missing run result')
  const r = value as RunRecord
  const config = gameConfig(r.gameId, r.difficultyId, r.scoringVersion)
  assert(!('replaySubmission' in config.metadata), 400, 'Physics clears use replay submissions')
  assert(!Object.hasOwn(r, 'tags'), 400, 'Public tags are not client supplied')
  assert(typeof r.runId === 'string' && /^[a-zA-Z0-9-]{16,80}$/.test(r.runId), 400, 'Invalid run ID')
  assert(typeof r.completedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.completedAt), 400, 'Expected UTC completion timestamp')
  // Historical caps/formulas stay owned by the historical game validator.
  const maximum = r.scoringVersion === config.metadata.scoringVersion ? config.maxPoints?.[['normal', 'hard', 'pieman'].indexOf(r.difficultyId)] : undefined
  const scale = 10 ** config.metadata.scorePrecision
  assert(Number.isFinite(r.score) && r.score >= 0 && (maximum === undefined || r.score <= maximum)
    && Number.isSafeInteger(Math.round(r.score * scale)) && Math.abs(r.score * scale - Math.round(r.score * scale)) < 1e-7, 400, 'Invalid points bounds or precision')
  assert(config.validate(r), 400, 'Run is incomplete or inconsistent with game scoring')
  return { runId: r.runId, gameId: r.gameId, difficultyId: r.difficultyId, scoringVersion: r.scoringVersion, completedAt: r.completedAt, score: r.score, details: resultDetails(r.gameId, r.details), ...(r.antiCheatVersion === 1 ? { antiCheatVersion: 1 as const } : {}), ...(r.telemetry ? { telemetry: r.telemetry } : {}), ...(r.impure === undefined ? {} : { impure: r.impure }) }
}

export function reviewStatus(record: RunRecord) {
  void record
  return 'accepted' as const
}

export function submissionFlags(record: RunRecord) {
  const config = gameConfig(record.gameId, record.difficultyId, record.scoringVersion)
  const maximum = record.scoringVersion === config.metadata.scoringVersion ? config.maxPoints?.[['normal', 'hard', 'pieman'].indexOf(record.difficultyId)] : undefined
  return [...scoreFlags(record, maximum, record.antiCheatVersion ?? 0), ...(record.antiCheatVersion === 1 && config.validate(record) ? behavioralFlags(record) : []), ...(record.impure === true ? ['impure' as const] : [])]
}
