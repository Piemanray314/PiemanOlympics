import { metadata } from './metadata.ts'

export const SCORING_VERSION: number = metadata.scoringVersion

// Add approved difficulty configuration, state/actions, transitions and scoring.
// Keep this module independent of React, the DOM, timers and browser storage.
// Timing helpers accept a clock/RNG where needed, so behavior can be tested.
export function score(): number {
  throw new Error('Implement the owner-approved scoring rules before enabling this game.')
}

