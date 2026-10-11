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
