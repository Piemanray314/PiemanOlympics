// Local, headless replay of exported prototype attempts. Never calls an API.
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { ENGINE_VERSION, PHYSICS_REVISION } from '../src/games/physics/shared/eliminateLogic.ts'
import { replay } from '../src/games/physics/shared/eliminatePhysics.ts'
import { recordCost } from '../src/games/physics/shared/eliminateRecords.ts'
import { validateRecord as basic } from '../src/games/physics/eliminate-basic/records.ts'
import { validateRecord as tower } from '../src/games/physics/eliminate-tower/records.ts'
import { validateRecord as stars } from '../src/games/physics/eliminate-stars/records.ts'
import { validateRecord as arch } from '../src/games/physics/eliminate-arch/records.ts'
import { validateRecord as level0 } from '../src/games/physics/eliminate-pillars/records.ts'
import { validateRecord as level1 } from '../src/games/physics/eliminate-chungus/records.ts'
import { validateRecord as level2 } from '../src/games/physics/eliminate-control/records.ts'
import { validateRecord as level3 } from '../src/games/physics/eliminate-office-building/records.ts'
import type { GameRecord } from '../src/games/physics/shared/eliminateRecords.ts'

const validateRecord = (value: unknown): value is GameRecord => [basic, tower, stars, arch, level0, level1, level2, level3].some(validate => validate(value))

const [file, ...args] = process.argv.slice(2)
if (!file) throw Error('Usage: node tooling/eliminateReplay.ts archive.json [--offset 0] [--limit 25]')
const options: Record<string, number> = { '--offset': 0, '--limit': 25 }
for (let i = 0; i < args.length; i += 2) {
  const key = args[i]
  const value = Number(args[i + 1])
  if (!Object.hasOwn(options, key) || !Number.isSafeInteger(value) || value < 0) throw Error('Invalid replay chunk option')
  options[key] = value
}
if (options['--limit'] < 1 || options['--limit'] > 100) throw Error('Replay chunks must contain 1–100 attempts')
const archive = JSON.parse(readFileSync(file, 'utf8')) as { schemaVersion: number; records: unknown[] }
if (archive.schemaVersion !== 1 || !Array.isArray(archive.records)) throw Error('Unsupported archive format')
const results = []
for (const record of archive.records.slice(options['--offset'], options['--offset'] + options['--limit'])) {
  const started = performance.now()
  try {
    if (!validateRecord(record)) throw Error('Invalid input archive record')
    if (record.details.engineVersion !== ENGINE_VERSION || (record.details.physicsRevision ?? 1) !== PHYSICS_REVISION) throw Error('Original engine version is required')
    const result = await replay(record.details.setup, record.details.shots, record.details.tick)
    if (result.cost !== recordCost(record) || result.cleared !== record.details.cleared) throw Error('Physics outcome differs')
    results.push({ runId: record.runId, matches: true, tick: result.tick, cost: result.cost, cleared: result.cleared, replayMs: performance.now() - started })
  } catch (error) {
    process.exitCode = 1
    results.push({ matches: false, error: error instanceof Error ? error.message : 'Replay failed' })
  }
}
console.log(JSON.stringify({ offset: options['--offset'], total: archive.records.length, results }, null, 2))
