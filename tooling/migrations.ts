import { readFileSync, readdirSync } from 'node:fs'

export function applyMigrations(database: { exec(sql: string): unknown }) {
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(name => /^\d{4}_[a-z_]+\.sql$/.test(name)).sort()) {
    database.exec(readFileSync(new URL(name, directory), 'utf8'))
  }
}
