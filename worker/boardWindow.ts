import { assert } from './security.ts'

export function boardRequest(url: URL) {
  const size = Number(url.searchParams.get('limit') ?? 50)
  const offset = Number(url.searchParams.get('cursor') ?? 0)
  const focus = url.searchParams.get('focus')
  assert(size === 10 || size === 50, 400, 'Unsupported page size')
  assert(Number.isSafeInteger(offset) && offset >= 0, 400, 'Invalid cursor')
  assert(!focus || /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(focus), 400, 'Invalid player')
  return { size, offset, focus }
}

// The first/last window takes priority; otherwise the target is fifth of ten.
export function focusedOffset(rank: number, total: number, size: number) {
  if (rank <= size || total <= size) return 0
  if (rank > total - size) return Math.max(0, total - size)
  return rank - Math.ceil(size / 2)
}

export function boardCursors(offset: number, size: number, hasNext: boolean) {
  return { previousCursor: offset > 0 ? String(Math.max(0, offset - size)) : null,
    nextCursor: hasNext ? String(offset + size) : null }
}
