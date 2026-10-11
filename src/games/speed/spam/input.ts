// IME pre-edit updates may contain the whole composing word. Count only a single
// appended character, never replacements, deletions or a bulk paste/suggestion.
export function appendedCharacter(previous: string, next: string): string | null {
  if (!next.startsWith(previous)) return null
  const suffix = next.slice(previous.length)
  return Array.from(suffix).length === 1 ? suffix : null
}
