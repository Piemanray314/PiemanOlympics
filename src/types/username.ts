const reserved = new Set(['admin', 'administrator', 'moderator', 'support', 'system', 'api', 'auth', 'privacy', 'terms', 'leaderboards'])

export function usernameError(value: string): string | null {
  if (/^player ?\d+$/i.test(value)) return 'Player-number names are reserved.'
  if (/[^a-z0-9._]/i.test(value)) return 'Only alphanumeric, underscores, and periods are allowed.'
  if (value.length < 2 || value.length > 20) return 'Use 2–20 characters.'
  if (value.includes('..')) return 'Consecutive periods are not allowed.'
  if (reserved.has(value.toLowerCase())) return 'That username is reserved.'
  return null
}
