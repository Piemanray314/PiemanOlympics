import type { Difficulty } from './logic.ts'

export const distractorSounds = ['brew', 'door', 'piston', 'gate', 'click'] as const
export type SoundId = 'pop' | typeof distractorSounds[number]
export interface SoundEvent { atMs: number; sound: SoundId }
export interface SoundSchedule { events: SoundEvent[]; targetIndex: number }

export function generateSchedule(mode: Difficulty, random: () => number = Math.random): SoundSchedule {
  if (mode === 'normal') return { events: [{ atMs: 1000 + random() * 5000, sound: 'pop' }], targetIndex: 0 }
  let firstPop: number, secondPop: number
  if (mode === 'hard') firstPop = secondPop = Math.floor(random() * 5)
  else {
    const a = Math.floor(random() * 10)
    const b = Math.floor(random() * 9)
    firstPop = Math.min(a, b >= a ? b + 1 : b)
    secondPop = Math.max(a, b >= a ? b + 1 : b)
  }
  let atMs = 0
  const events = Array.from({ length: secondPop + 1 }, (_, i) => {
    atMs += mode === 'hard' ? 800 + random() * 1200 : 500 + random() * 1000
    const sound: SoundId = i === firstPop || i === secondPop ? 'pop' : distractorSounds[Math.floor(random() * distractorSounds.length)]
    return { atMs, sound }
  })
  return { events, targetIndex: secondPop }
}
