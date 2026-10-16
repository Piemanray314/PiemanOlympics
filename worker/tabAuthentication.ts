const context = new TextEncoder().encode('pieman-olympics:tab-reauthentication:v1:')

async function key(tokenHash: string) {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(tokenHash), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

function message(authenticatedAt: number) {
  return new Uint8Array([...context, ...new TextEncoder().encode(String(authenticatedAt))])
}

// The signing key is derived from the HttpOnly login cookie's server-only hash.
// /me and the CSRF token cannot mint a grant for a newly opened tab.
export async function tabAuthenticationProof(tokenHash: string, authenticatedAt: number) {
  const signature = await crypto.subtle.sign('HMAC', await key(tokenHash), message(authenticatedAt))
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function verifyTabAuthentication(proof: string, tokenHash: string, authenticatedAt: number) {
  if (!/^[a-f0-9]{64}$/.test(proof)) return false
  const signature = Uint8Array.from(proof.match(/../g)!, byte => parseInt(byte, 16))
  return crypto.subtle.verify('HMAC', await key(tokenHash), signature, message(authenticatedAt))
}
