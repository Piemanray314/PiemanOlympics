// Permanent SQLite account numbers remain strings, including beyond JS precision.
export function isAccountNumber(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n
}

export function publicProfileHref(accountNumber: string | null | undefined) {
  return isAccountNumber(accountNumber) ? `#profile/user/${accountNumber}` : null
}

export function publicProfileEndpoint(path: string) {
  return path.startsWith('user/')
    ? `/api/v1/players/user/${encodeURIComponent(path.slice(5))}`
    : `/api/v1/players/${encodeURIComponent(path)}`
}
