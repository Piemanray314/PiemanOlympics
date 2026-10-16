import { testLevelRecords } from '../../../../tests/fixtures/eliminateLevels.ts'
import { metadata } from './metadata.ts'
import { createSetup, points } from './logic.ts'
import { records } from './records.ts'

testLevelRecords(metadata, createSetup, points, records)
