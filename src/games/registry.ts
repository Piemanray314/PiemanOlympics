import type { GameMetadata } from '../types/game.ts'
import { metadata as simple } from './reaction/simple/metadata.ts'
import { metadata as grid } from './reaction/grid/metadata.ts'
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
import { metadata as memory } from './memory/placeholder/metadata.ts'
import { metadata as basic } from './timing/basic/metadata.ts'
import { metadata as stopwatch } from './timing/stopwatch/metadata.ts'
import { metadata as metronome } from './timing/metronome/metadata.ts'
import { metadata as typing } from './typing/placeholder/metadata.ts'
import { metadata as puzzle } from './puzzle/placeholder/metadata.ts'
import { metadata as random } from './random/placeholder/metadata.ts'

// Metadata only: implementations are imported separately by loaders.ts.
export const gameRegistry: readonly GameMetadata[] = [
  simple,
  grid,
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
  memory,
  basic,
  stopwatch,
  metronome,
  typing,
  puzzle,
  random,
]
