// The small structural contract is also implemented by the local SQLite harness.
export interface Statement {
  bind(...values: unknown[]): Statement
  first<T = Record<string, unknown>>(column?: string): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
  run(): Promise<{ meta: { changes: number } }>
}
export interface Database {
  prepare(sql: string): Statement
  batch(statements: Statement[]): Promise<unknown[]>
}
export interface Env {
  RECORD_ANNOUNCEMENTS_ENABLED?: string
  DISCORD_RECORD_WEBHOOK_URL?: string
  DISCORD_RECORD_WEBHOOK_ID?: string
  APP_ENV?: 'local' | 'staging' | 'production' | 'preview'
  DB: Database
  ASSETS?: { fetch(request: Request): Promise<Response> }
  PUBLIC_ORIGIN: string
  DISCORD_CLIENT_ID?: string
  DISCORD_CLIENT_SECRET?: string
  SUBMISSIONS_ENABLED?: string
  LOCAL_DEVELOPMENT?: string
  AUTH_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> }
  READ_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> }
}
export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void
}
