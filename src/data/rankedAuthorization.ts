// Menu authorization lifetime is separate from the completion lifetime.
export const AUTHORIZATION_VERSION = 1
export const AUTHORIZATION_READY_MS = 120000
export const RUN_COMPLETION_MS = 86400000
export interface RankedAuthorization {
  ticketId: string
  expiresAt: number
  authorizationVersion: number
  readyForMs: number
  antiCheatVersion?: number
}
