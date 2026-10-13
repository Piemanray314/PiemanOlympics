import { DatabaseSync } from 'node:sqlite'
import type { Database, Statement } from '../worker/platform.ts'

class SqliteStatement implements Statement {
  readonly database: DatabaseSync
  readonly sql: string
  private values: (string | number | null)[] = []
  constructor(database: DatabaseSync, sql: string) {
    this.database = database
    this.sql = sql
  }
  bind(...values: unknown[]) {
    this.values = values.map(value => value === null ? null : typeof value === 'number' ? value : String(value))
    return this
  }
  async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
    const row = this.database.prepare(this.sql).get(...this.values)
    return (column && row ? row[column] : row ?? null) as T | null
  }
  async all<T = Record<string, unknown>>() { return { results: this.database.prepare(this.sql).all(...this.values) as T[] } }
  execute() {
    if (/^\s*SELECT\b/i.test(this.sql)) return { results: this.database.prepare(this.sql).all(...this.values), meta: { changes: 0 } }
    const result = this.database.prepare(this.sql).run(...this.values)
    return { meta: { changes: Number(result.changes) } }
  }
  async run() { return this.execute() }
}

export class LocalDatabase implements Database {
  readonly database: DatabaseSync
  constructor(path = ':memory:') {
    this.database = new DatabaseSync(path)
    this.database.exec('PRAGMA foreign_keys = ON')
  }
  prepare(sql: string) { return new SqliteStatement(this.database, sql) }
  async batch(statements: Statement[]) {
    this.database.exec('BEGIN IMMEDIATE')
    try {
      const results = []
      // Keep the transaction synchronous, as SQLite/D1 serializes each batch.
      for (const statement of statements) results.push((statement as SqliteStatement).execute())
      this.database.exec('COMMIT')
      return results
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
  }
  close() { this.database.close() }
}
