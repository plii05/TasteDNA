import { CLOUD_LIMIT, validateCloud, type CloudData } from '../lib/cloudData'
import type { Database } from './study'

const maxRequest = CLOUD_LIMIT + 256 // room for the revision and owner envelope
const encoder = new TextEncoder()

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  })
}

const reject = (status: number) => reply({ error: status }, status)

// Sites strips user-supplied identity headers and supplies the authenticated visitor.
// The browser's owner field detects a changed account. It is never an authorization key.
async function identity(headers: Headers) {
  const id = headers.get('oai-authenticated-user-id')?.trim()
  const email = headers.get('oai-authenticated-user-email')?.trim()
  if (!id || !email) return null
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode('tastedna-vault/v1/' + id))
  const owner = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  const at = email.lastIndexOf('@')
  const name = at > 0 ? email.slice(0, Math.min(2, at)) + '•••' + email.slice(at) : 'ChatGPT'
  return { owner, name }
}

// Count the bytes actually received, including for chunked requests.
async function readBody(req: Request) {
  const reader = req.body?.getReader()
  if (!reader) throw Error()
  const bytes = new Uint8Array(maxRequest)
  let size = 0
  for (;;) {
    const part = await reader.read()
    if (part.done) break
    if (size + part.value.byteLength > maxRequest) {
      await reader.cancel().catch(() => {})
      throw new RangeError()
    }
    bytes.set(part.value, size)
    size += part.value.byteLength
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
}

// One D1 statement compares the revision and rotates both copies atomically.
// Clearing leaves a revision tombstone so a stale first upload cannot recreate deleted data.
function commit(db: Database, owner: string, revision: number, payload: string | null) {
  if (revision === 0)
    return db
      .prepare(
        `INSERT INTO cloud_vaults(owner, revision, payload, updated_at)
         VALUES(?, 1, NULLIF(?, ''), NULLIF(?, 0))
         ON CONFLICT(owner) DO NOTHING
         RETURNING revision, updated_at, prior_at`,
      )
      .bind(owner, payload ?? '', payload ? Date.now() : 0)
  if (payload === null)
    return db
      .prepare(
        `UPDATE cloud_vaults SET revision=revision+1, payload=NULL, updated_at=NULL,
         prior_payload=NULL, prior_at=NULL WHERE owner=? AND revision=?
         RETURNING revision, updated_at, prior_at`,
      )
      .bind(owner, revision)
  return db
    .prepare(
      `UPDATE cloud_vaults SET revision=revision+1, prior_payload=payload, prior_at=updated_at,
       payload=?, updated_at=MAX(?, COALESCE(updated_at + 1, 0))
       WHERE owner=? AND revision=? RETURNING revision, updated_at, prior_at`,
    )
    .bind(payload, Date.now(), owner, revision)
}

export async function handleCloud(req: Request, db: Database): Promise<Response> {
  const url = new URL(req.url)
  if (url.pathname !== '/cloud/v1/vault') return reject(404)
  if (req.method !== 'GET' && req.method !== 'POST') return reject(405)
  const origin = req.headers.get('origin')
  if ((req.method === 'POST' || origin !== null) && origin !== url.origin) return reject(403)
  const previous = req.method === 'GET' && url.search === '?previous=1'
  if (url.search && !previous) return reject(400)
  try {
    const account = await identity(req.headers)
    if (!account) return reject(401)
    if (req.headers.get('X-TasteDNA-Cloud') !== '1') return reject(403)
    const { owner } = account

    if (req.method === 'GET') {
      const query = previous
        ? 'SELECT revision, prior_payload AS data, prior_at AS stamp, prior_at FROM cloud_vaults WHERE owner=?'
        : 'SELECT revision, payload AS data, updated_at AS stamp, prior_at FROM cloud_vaults WHERE owner=?'
      const row = (await db.prepare(query).bind(owner).all()).results[0]
      return reply({
        ...account,
        revision: row?.revision ?? 0,
        updatedAt: row?.stamp ?? null,
        previousAt: row?.prior_at ?? null,
        data: row?.data == null ? null : validateCloud(JSON.parse(String(row.data))),
      })
    }

    if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
      return reject(415)
    if (Number(req.headers.get('content-length')) > maxRequest) return reject(413)
    let revision: number, data: CloudData | null, payload: string | null
    try {
      const input = await readBody(req)
      if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        Object.keys(input).length !== 3 ||
        !Object.hasOwn(input, 'data') ||
        typeof input.owner !== 'string' ||
        !Number.isSafeInteger(input.revision) ||
        input.revision < 0 ||
        input.revision >= Number.MAX_SAFE_INTEGER
      )
        return reject(400)
      if (input.owner !== owner) return reject(409)
      revision = input.revision
      data = input.data === null ? null : validateCloud(input.data)
      payload = data === null ? null : JSON.stringify(data)
      if (payload !== null && encoder.encode(payload).length > CLOUD_LIMIT) return reject(413)
    } catch (e) {
      return reject(
        e instanceof RangeError || (e as { code?: string })?.code === 'large' ? 413 : 400,
      )
    }

    const saved = (await commit(db, owner, revision, payload).all()).results[0]
    if (!saved) return reject(409)
    return reply({
      ...account,
      revision: saved.revision,
      updatedAt: saved.updated_at,
      previousAt: saved.prior_at,
      data,
    })
  } catch {
    return reject(503)
  }
}
