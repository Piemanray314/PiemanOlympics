import { metadata } from './metadata.ts'
import { createSetup, points } from './logic.ts'
import { createEliminateRecords } from '../shared/eliminateRecords.ts'

export const records = createEliminateRecords(metadata, createSetup, points)
export const { ARCHIVE_KEY, loadArchive, recordPoints, saveAttempt, validateRecord, recordRules, currentRecord, replayMatches } = records
export { recordCost } from '../shared/eliminateRecords.ts'
export type { GameRecord } from '../shared/eliminateRecords.ts'
