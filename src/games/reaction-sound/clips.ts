import brew from './assets/Brewing_Stand_brew1.ogg?url'
import brewFallback from './assets/Brewing_Stand_brew1.wav?url'
import door from './assets/Door_close.ogg?url'
import doorFallback from './assets/Door_close.wav?url'
import piston from './assets/Piston_contract_JE2.mp3?url'
import gate from './assets/Fence_Gate_close1.mp3?url'
import click from './assets/Click.mp3?url'
import pop from './assets/Pop.mp3?url'
import type { SoundId } from './schedule.ts'

export const clips: Record<SoundId, readonly string[]> = {
  brew: [brew, brewFallback], door: [door, doorFallback], piston: [piston], gate: [gate], click: [click], pop: [pop],
}
