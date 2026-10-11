import type { SaveOutcome } from '../types/records.ts'

// Shared wording only; games still own submission, validation, and save outcomes.
export const saveMessages: Record<SaveOutcome, string> = {
  saved: 'Saved to your personal Top 10.',
  'not-qualified': 'Run complete. Your existing Top 10 scores are higher ranked.',
  duplicate: 'This run is already in your personal records.',
  failed: 'Run complete, but records could not be saved. Browser storage may be blocked, full, damaged, or incompatible.',
}
