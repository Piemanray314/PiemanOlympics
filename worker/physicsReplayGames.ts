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
import { assert } from './security.ts'

export const defaultPhysicsGameId = basic.id
export const physicsReplayGames = [
  { metadata: basic, createSetup: basicSetup, validateRecord: basicRecord, recordPoints: basicPoints, currentRecord: basicCurrent, currentVersion: basicVersion },
  { metadata: tower, createSetup: towerSetup, ...towerRecords },
  { metadata: stars, createSetup: starsSetup, ...starsRecords },
  { metadata: arch, createSetup: archSetup, ...archRecords },
]
export function physicsReplayGame(id: unknown) {
  const game = physicsReplayGames.find(game => game.metadata.id === id)
  assert(game, 400, 'Invalid physics game')
  return game
}
