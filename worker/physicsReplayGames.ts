import { metadata as basic } from '../src/games/physics/eliminate-basic/metadata.ts'
import { createSetup as basicSetup } from '../src/games/physics/eliminate-basic/logic.ts'
import { validateRecord as basicRecord, recordPoints as basicPoints } from '../src/games/physics/eliminate-basic/records.ts'
import { currentRecord as basicCurrent, currentVersion as basicVersion } from '../src/games/physics/eliminate-basic/verification.ts'
import { metadata as tower } from '../src/games/physics/eliminate-tower/metadata.ts'
import { createSetup as towerSetup } from '../src/games/physics/eliminate-tower/logic.ts'
import { records as towerRecords } from '../src/games/physics/eliminate-tower/records.ts'
import { metadata as stars } from '../src/games/physics/eliminate-stars/metadata.ts'
import { createSetup as starsSetup } from '../src/games/physics/eliminate-stars/logic.ts'
import { records as starsRecords } from '../src/games/physics/eliminate-stars/records.ts'
import { metadata as arch } from '../src/games/physics/eliminate-arch/metadata.ts'
import { createSetup as archSetup } from '../src/games/physics/eliminate-arch/logic.ts'
import { records as archRecords } from '../src/games/physics/eliminate-arch/records.ts'
import { metadata as pillars } from '../src/games/physics/eliminate-pillars/metadata.ts'
import { createSetup as pillarsSetup } from '../src/games/physics/eliminate-pillars/logic.ts'
import { records as pillarsRecords } from '../src/games/physics/eliminate-pillars/records.ts'
import { metadata as chungus } from '../src/games/physics/eliminate-chungus/metadata.ts'
import { createSetup as chungusSetup } from '../src/games/physics/eliminate-chungus/logic.ts'
import { records as chungusRecords } from '../src/games/physics/eliminate-chungus/records.ts'
import { metadata as control } from '../src/games/physics/eliminate-control/metadata.ts'
import { createSetup as controlSetup } from '../src/games/physics/eliminate-control/logic.ts'
import { records as controlRecords } from '../src/games/physics/eliminate-control/records.ts'
import { metadata as officeBuilding } from '../src/games/physics/eliminate-office-building/metadata.ts'
import { createSetup as officeBuildingSetup } from '../src/games/physics/eliminate-office-building/logic.ts'
import { records as officeBuildingRecords } from '../src/games/physics/eliminate-office-building/records.ts'
import { assert } from './security.ts'

export const defaultPhysicsGameId = basic.id
export const physicsReplayGames = [
  { metadata: basic, maxPoints: basic.scoreHighlight, createSetup: basicSetup, validateRecord: basicRecord, recordPoints: basicPoints, currentRecord: basicCurrent, currentVersion: basicVersion },
  { metadata: tower, maxPoints: tower.scoreHighlight, createSetup: towerSetup, ...towerRecords },
  { metadata: stars, maxPoints: stars.scoreHighlight, createSetup: starsSetup, ...starsRecords },
  { metadata: arch, maxPoints: arch.scoreHighlight, createSetup: archSetup, ...archRecords },
  { metadata: pillars, maxPoints: pillars.scoreHighlight, createSetup: pillarsSetup, ...pillarsRecords },
  { metadata: chungus, maxPoints: chungus.scoreHighlight, createSetup: chungusSetup, ...chungusRecords },
  { metadata: control, maxPoints: control.scoreHighlight, createSetup: controlSetup, ...controlRecords },
  { metadata: officeBuilding, maxPoints: officeBuilding.scoreHighlight, createSetup: officeBuildingSetup, ...officeBuildingRecords },
]
export function physicsReplayGame(id: unknown) {
  const game = physicsReplayGames.find(game => game.metadata.id === id)
  assert(game, 400, 'Invalid physics game')
  return game
}
