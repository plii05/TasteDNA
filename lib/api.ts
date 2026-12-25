import release from './release.json'
/** Only the self-hosted HTML includes this marker. Static and offline builds never probe an API. */
export function serverOptions() {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="tastedna-server"]')
  const flags = meta?.content.split(' ') ?? []
  const vision: 'openai' | 'anthropic' | undefined =
    flags.includes('vision-openai') && !flags.includes('vision-anthropic') ? 'openai' :
    flags.includes('vision-anthropic') && !flags.includes('vision-openai') ? 'anthropic' : undefined
  return {
    ...(vision ? { vision } : {}),
    available: !!meta,
    advisor: meta?.content.split(' ').includes('advisor') ?? false,
    thumbnails: meta?.content.split(' ').includes('thumbnails') ?? false,
    activity: meta?.content.split(' ').includes('activity') ?? false,
  }
}
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code)
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('X-TasteDNA', '1')
  if (init.body) headers.set('Content-Type', 'application/json')
  const abort = new AbortController()
  const cancel = () => abort.abort()
  const timer = setTimeout(cancel, path === '/vision' || path === '/design-plans' ? 50000 : path === '/advisor' ? 40000 : 15000)
  if (init.signal?.aborted) cancel()
  init.signal?.addEventListener('abort', cancel)
  try {
    const response = await fetch(release.api + path, {
      ...init,
      headers,
      credentials: 'same-origin',
      mode: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: abort.signal,
    })
    if (!response.ok) {
      const error = await response.json().catch(() => null)
      throw new ApiError(response.status, error?.detail ?? 'unavailable')
    }
    if (response.status === 204) return undefined as T
    return (await response.json()) as T
  } finally {
    clearTimeout(timer)
    init.signal?.removeEventListener('abort', cancel)
  }
}
