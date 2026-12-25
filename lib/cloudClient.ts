import { validateCloud, type CloudData, parts } from './cloudData'

export type Vault = {
  owner: string
  name: string
  revision: number
  updatedAt: number | null
  previousAt: number | null
  data: CloudData | null
}

export function hasCloud() {
  return (
    typeof document !== 'undefined' &&
    location.protocol === 'https:' &&
    !!document.querySelector('meta[name="tastedna-cloud"][content="v1"]')
  )
}

// The identity provider owns these paths. Keep the return location local and fixed.
export const signIn = '/signin-with-chatgpt?return_to=' + encodeURIComponent('/#sync')
export const signOut = '/signout-with-chatgpt?return_to=' + encodeURIComponent('/#sync')
export const hostedSync = 'https://tastedna-studio-5.festiveflamingo256.chatgpt.site/#sync'

function stamp(v: unknown) {
  return (
    v === null ||
    (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v < 8640000000000000)
  )
}
export function readVault(raw: unknown): Vault {
  if (!raw || typeof raw !== 'object') throw Error('response')
  const { owner, name, revision, updatedAt, previousAt, data } = raw as Vault
  if (
    typeof owner !== 'string' ||
    !/^[0-9a-f]{64}$/.test(owner) ||
    typeof name !== 'string' ||
    !name ||
    name.length > 384 ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !stamp(updatedAt) ||
    !stamp(previousAt) ||
    (data === null) !== (updatedAt === null) ||
    (revision === 0 && data !== null)
  )
    throw Error('response')
  return {
    owner,
    name,
    revision,
    updatedAt,
    previousAt,
    data: data === null ? null : validateCloud(data),
  }
}

type Query =
  | { previous?: boolean; write?: never }
  | { previous?: never; write: { base: Vault; data: CloudData | null } }
export async function fetchVault(query: Query = {}, signal?: AbortSignal) {
  if (!hasCloud()) throw Error('offline')
  const abort = new AbortController()
  const cancel = () => abort.abort()
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel)
  const timer = setTimeout(cancel, 20000)
  const write = query.write
  try {
    const headers = new Headers({ 'X-TasteDNA-Cloud': '1' })
    if (write) headers.set('Content-Type', 'application/json')
    const response = await fetch('/cloud/v1/vault' + (query.previous ? '?previous=1' : ''), {
      method: write ? 'POST' : 'GET',
      headers,
      credentials: 'same-origin',
      referrerPolicy: 'origin',
      mode: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: abort.signal,
      body: write
        ? JSON.stringify({
            owner: write.base.owner,
            revision: write.base.revision,
            data: write.data === null ? null : validateCloud(write.data),
          })
        : undefined,
    })
    if (!response.ok)
      throw Error(
        (
          {
            401: 'anonymous',
            409: 'conflict',
            413: 'large',
            400: 'invalid',
            403: 'denied',
          } as Record<number, string>
        )[response.status] ?? 'network',
      )
    const vault = readVault(await response.json())
    if (
      write &&
      (vault.owner !== write.base.owner ||
        vault.revision !== write.base.revision + 1 ||
        parts.some((p) => vault.data?.[p] !== write.data?.[p]))
    )
      throw Error('response')
    return vault
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}
export function sameVersion(fresh: Vault, expected: Vault) {
  if (
    fresh.owner !== expected.owner ||
    fresh.revision !== expected.revision ||
    fresh.updatedAt !== expected.updatedAt ||
    parts.some((p) => fresh.data?.[p] !== expected.data?.[p])
  )
    throw Error('conflict')
}
