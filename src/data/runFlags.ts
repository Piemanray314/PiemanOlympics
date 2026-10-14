import { behavioralFlags } from './antiCheatFlags.ts'
import type { RunRecord } from '../types/records.ts'

export const flagNames = {
  'likely-cheated': 'Likely Cheated',
  suspicious: 'Suspicious',
  impure: 'Impure',
} as const
export type RunFlag = keyof typeof flagNames
const priority: RunFlag[] = ['likely-cheated', 'suspicious', 'impure']

export function scoreFlags(record: Pick<RunRecord, 'gameId' | 'difficultyId' | 'score'>, maximum?: number, policy = 0): RunFlag[] {
  const mode = ['normal', 'hard', 'pieman'].indexOf(record.difficultyId)
  const bounds = record.gameId === 'speed-unity' ? [80, 100]
    : record.gameId === 'speed-unique' ? [150, 250]
      : record.gameId === 'memory-numbers' && mode >= 0 ? [[90, 120], [120, 160], [150, 200]][mode] : null
  const modern = record.gameId === 'speed-unity' ? [[80, 100], [100, 120], [120, 150]][mode] : record.gameId === 'speed-unique' ? [[75, 95], [100, 120], [120, 160]][mode] : null
  const cups = record.gameId === 'focus-cups' && mode >= 0 ? [[52, 54], [84, 88], [126, 132]][mode] : null
  const imposter = record.gameId === 'color-imposter' && mode >= 0 ? [[60, 65], [95, 100], [110, 120]][mode] : null
  const flags: RunFlag[] = []
  if (record.score < 0 || (maximum !== undefined && record.score > maximum) || (bounds && record.score > bounds[1]) || (cups && record.score >= cups[1]) || (imposter && record.score >= imposter[1])) flags.push('likely-cheated')
  if ((bounds && record.score > bounds[0]) || (cups && record.score >= cups[0]) || (imposter && record.score >= imposter[0])) flags.push('suspicious')
  if (policy === 1) {
    const next: RunFlag[] = []
    if (record.score < 0 || maximum !== undefined && record.score > maximum || modern && record.score > modern[1]) next.push('likely-cheated')
    if (modern && record.score > modern[0]) next.push('suspicious')
    return next
  }
  return flags
}

export function recordFlags(record: Pick<RunRecord, 'gameId' | 'difficultyId' | 'score' | 'impure' | 'flags'> & Partial<Pick<RunRecord, 'antiCheatVersion' | 'telemetry' | 'details'>>, maximum?: number): RunFlag[] {
  if (record.antiCheatVersion === 1 && record.flags !== undefined) return priority.filter(flag => record.flags!.includes(flag) || flag === 'impure' && record.impure)
  const flags = new Set([...scoreFlags(record, maximum, record.antiCheatVersion ?? 0), ...(record.antiCheatVersion === 1 && record.details ? behavioralFlags(record as RunRecord) : []), ...(record.flags ?? []), ...(record.impure ? ['impure' as const] : [])])
  return priority.filter(flag => flags.has(flag))
}

export function displayFlag(flags: readonly RunFlag[]): string | null {
  const flag = priority.find(flag => flags.includes(flag))
  return flag ? flagNames[flag] : null
}
