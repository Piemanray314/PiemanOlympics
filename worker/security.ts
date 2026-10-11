import type { Env } from './platform.ts'

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
export function assert(condition: unknown, status: number, message: string): asserts condition {
  if (!condition) throw new HttpError(status, message)
}
export function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, '0')).join('')
}
export async function hash(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('')
}
export function cookieName(env: Env, kind = 'session') {
  return `${env.LOCAL_DEVELOPMENT === 'true' && env.PUBLIC_ORIGIN.startsWith('http://localhost:') ? 'po_local_' : '__Host-po_'}${kind}`
}
export function cookie(request: Request, name: string) {
  return request.headers.get('Cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1) ?? ''
}
export function setCookie(env: Env, kind: string, token: string, seconds: number) {
  const secure = cookieName(env).startsWith('__Host-') ? '; Secure' : ''
  return `${cookieName(env, kind)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`
}
export function sameOrigin(request: Request, env: Env) {
  assert(request.headers.get('Origin') === env.PUBLIC_ORIGIN, 403, 'Request origin is not allowed')
  assert(request.headers.get('Sec-Fetch-Site') !== 'cross-site', 403, 'Cross-site request is not allowed')
}
export function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}
export async function body(request: Request): Promise<Record<string, unknown>> {
  assert(request.headers.get('Content-Type')?.split(';')[0] === 'application/json', 415, 'Expected JSON')
  const reader = request.body?.getReader()
  assert(reader, 400, 'Missing request body')
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      length += value.byteLength
      assert(length <= 65536, 413, 'Request body is too large')
      chunks.push(value)
    }
  } finally { await reader.cancel() }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  let value: unknown
  try { value = JSON.parse(new TextDecoder().decode(bytes)) } catch { throw new HttpError(400, 'Invalid JSON') }
  assert(value && typeof value === 'object' && !Array.isArray(value), 400, 'Expected JSON object')
  return value as Record<string, unknown>
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>
    return `{${Object.keys(object).sort().map(key => `${JSON.stringify(key)}:${canonical(object[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}
export async function rateLimit(env: Env, key: string, limit: number, now: number) {
  const window = Math.floor(now / 60000) * 60000
  const row = await env.DB.prepare(`INSERT INTO rate_counters(bucket_key, window_start, count) VALUES (?, ?, 1)
    ON CONFLICT(bucket_key, window_start) DO UPDATE SET count = count + 1
    WHERE count < ? RETURNING count`).bind(key, window, limit).first()
  assert(row, 429, 'Too many requests. Try again shortly.')
}
