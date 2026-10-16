import type { GameMetadata } from '../types/game.ts'
import { metadata as flexibility } from './focus/flexibility/metadata.ts'
import { metadata as shot } from './physics/shot-basic/metadata.ts'
import { metadata as shotAdvanced } from './physics/shot-advanced/metadata.ts'
import { metadata as eliminateBasic } from './physics/eliminate-basic/metadata.ts'
import { metadata as eliminateTower } from './physics/eliminate-tower/metadata.ts'
import { metadata as eliminateStars } from './physics/eliminate-stars/metadata.ts'
import { metadata as eliminateArch } from './physics/eliminate-arch/metadata.ts'
import { metadata as pillars } from './physics/eliminate-pillars/metadata.ts'
import { metadata as chungus } from './physics/eliminate-chungus/metadata.ts'
import { metadata as control } from './physics/eliminate-control/metadata.ts'
import { metadata as officeBuilding } from './physics/eliminate-office-building/metadata.ts'
import { metadata as simple } from './reaction/simple/metadata.ts'
import { metadata as quadrant } from './reaction/quadrant/metadata.ts'
import { metadata as circles } from './reaction/circles/metadata.ts'
import { metadata as sound } from './reaction/sound/metadata.ts'
import { metadata as unity } from './speed/unity/metadata.ts'
import { metadata as unique } from './speed/unique/metadata.ts'
import { metadata as matchPairs } from './speed/match-pairs/metadata.ts'
import { metadata as matchRemove } from './speed/match-remove/metadata.ts'
import { metadata as spam } from './speed/spam/metadata.ts'
import { metadata as rotation } from './speed/rotation/metadata.ts'
import { metadata as alternate } from './speed/alternate/metadata.ts'
import { metadata as compare } from './speed/compare/metadata.ts'
import { metadata as speedAim } from './aim/speed-aim/metadata.ts'
import { metadata as tracking } from './aim/tracking/metadata.ts'
import { metadata as precision } from './aim/precision/metadata.ts'
import { metadata as range } from './aim/range/metadata.ts'
import { metadata as numbers } from './memory/numbers/metadata.ts'
import { metadata as position } from './memory/position/metadata.ts'
import { metadata as grid } from './memory/grid/metadata.ts'
import { metadata as absolution } from './memory/absolution/metadata.ts'
import { metadata as jumble } from './focus/jumble/metadata.ts'
import { metadata as cups } from './focus/cups/metadata.ts'
import { metadata as counting } from './focus/counting/metadata.ts'
import { metadata as imposter } from './color/imposter/metadata.ts'
import { metadata as replicate } from './color/replicate/metadata.ts'
import { metadata as mixing } from './color/mixing/metadata.ts'
import { metadata as lightness } from './color/lightness/metadata.ts'
import { metadata as basic } from './timing/basic/metadata.ts'
import { metadata as stopwatch } from './timing/stopwatch/metadata.ts'
import { metadata as metronome } from './timing/metronome/metadata.ts'

// Metadata only: implementations are imported separately by loaders.ts.
export const gameRegistry: readonly GameMetadata[] = [
  simple,
  quadrant,
  circles,
  sound,
  unity,
  unique,
  matchPairs,
  matchRemove,
  spam,
  rotation,
  alternate,
  compare,
  speedAim,
  tracking,
  precision,
  range,
  numbers,
  position,
  grid,
  absolution,
  jumble,
  cups,
  counting,
  flexibility,
  imposter,
  replicate,
  lightness,
  mixing,
  basic,
  stopwatch,
  metronome,
  shot,
  shotAdvanced,
  eliminateBasic,
  eliminateTower,
  eliminateStars,
  eliminateArch,
  pillars,
  chungus,
  control,
  officeBuilding,
]
