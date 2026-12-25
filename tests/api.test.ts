import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { api, ApiError, serverOptions } from '../lib/api'

test('static builds need no API probe and server features require exact marker tokens', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original)
    else Reflect.deleteProperty(globalThis, 'document')
  })
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected API probe'))
  let marker: { content: string } | null = null
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      querySelector(selector: string) {
        assert.equal(selector, 'meta[name="tastedna-server"]')
        return marker
      },
    },
  })
  assert.deepEqual(serverOptions(), {
    advisor: false,
    available: false,
    thumbnails: false,
    activity: false,
  })
  marker = { content: '' }
  assert.deepEqual(serverOptions(), {
    advisor: false,
    available: true,
    thumbnails: false,
    activity: false,
  })
  marker.content = 'no-thumbnails activity'
  assert.deepEqual(serverOptions(), {
    advisor: false,
    available: true,
    thumbnails: false,
    activity: true,
  })
  marker.content = 'thumbnails activity-off'
  assert.deepEqual(serverOptions(), {
    advisor: false,
    available: true,
    thumbnails: true,
    activity: false,
  })
  marker.content = 'thumbnails activity'
  assert.deepEqual(serverOptions(), {
    advisor: false,
    available: true,
    thumbnails: true,
    activity: true,
  })
  marker.content = 'advisor-off thumbnails'
  assert.equal(serverOptions().advisor, false)
  marker.content = 'advisor thumbnails'
  assert.equal(serverOptions().advisor, true)
  marker.content = 'vision-openai-off'
  assert.equal(serverOptions().vision, undefined)
  marker.content = 'sync vision-openai'
  assert.equal(serverOptions().vision, 'openai')
  marker.content = 'sync vision-anthropic'
  assert.equal(serverOptions().vision, 'anthropic')
  marker.content = 'vision-openai vision-anthropic'
  assert.equal(serverOptions().vision, undefined)
  assert.equal(fetch.mock.callCount(), 0)
})

test('profile writes keep the owner and enforce same-origin JSON requests without mutating headers', async (t) => {
  const headers = new Headers({ 'X-Profile-Owner': 'owner-a', 'X-TasteDNA': '0' })
  const body = JSON.stringify({ expected_revision: 3, data: {} })
  const { signal } = new AbortController()
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ revision: 4 }))
  const result = await api('/profile', {
    method: 'PUT',
    headers,
    body,
    signal,
    cache: 'force-cache',
    mode: 'cors',
    credentials: 'include',
    redirect: 'follow',
  })
  assert.deepEqual(result, { revision: 4 })
  assert.equal(fetch.mock.callCount(), 1)
  const [url, init] = fetch.mock.calls[0].arguments
  assert.equal(url, '/api/v1/profile')
  assert.equal(init?.method, 'PUT')
  assert.equal(init?.body, body)
  assert.equal(init?.cache, 'no-store')
  assert.equal(init?.mode, 'same-origin')
  assert.equal(init?.credentials, 'same-origin')
  assert.equal(init?.redirect, 'error')
  const sent = new Headers(init?.headers)
  assert.equal(sent.get('X-Profile-Owner'), 'owner-a')
  assert.equal(sent.get('X-TasteDNA'), '1')
  assert.equal(sent.get('Content-Type'), 'application/json')
  assert.equal(headers.get('X-TasteDNA'), '0')
  assert.equal(headers.has('Content-Type'), false)
  assert.equal(getEventListeners(signal, 'abort').length, 0)
})

test('bodyless logout sends the request marker and accepts an empty 204 response', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }))
  assert.equal(await api('/logout', { method: 'POST' }), undefined)
  const [url, init] = fetch.mock.calls[0].arguments
  assert.equal(url, '/api/v1/logout')
  assert.equal(init?.body, undefined)
  const headers = new Headers(init?.headers)
  assert.equal(headers.get('X-TasteDNA'), '1')
  assert.equal(headers.has('Content-Type'), false)
})

test('failed writes surface account and revision errors without retrying or exposing proxy HTML', async (t) => {
  const cases = [
    [401, 'login_required'],
    [403, 'account_changed'],
    [409, 'revision_conflict'],
    [503, 'unavailable'],
  ] as const
  let response: Response
  const fetch = t.mock.method(globalThis, 'fetch', async () => response)
  for (const [status, code] of cases) {
    response =
      status === 503
        ? new Response('<html>Service unavailable</html>', { status })
        : Response.json({ detail: code }, { status })
    await assert.rejects(
      api('/profile', { method: 'PUT', body: '{}' }),
      (err: unknown) => err instanceof ApiError && err.status === status && err.code === code,
    )
  }
  assert.equal(fetch.mock.callCount(), cases.length)
})

test('network and decoding failures propagate and release abort listeners', async (t) => {
  const { signal } = new AbortController()
  const offline = new TypeError('offline')
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{'))
  await assert.rejects(api('/session', { signal }), SyntaxError)
  assert.equal(getEventListeners(signal, 'abort').length, 0)
  fetch.mock.mockImplementation(async () => {
    throw offline
  })
  await assert.rejects(api('/session', { signal }), offline)
  assert.equal(getEventListeners(signal, 'abort').length, 0)
})

function pendingFetch(_input: RequestInfo | URL, init?: RequestInit) {
  const signal = init?.signal
  assert.ok(signal)
  return new Promise<Response>((_, reject) => {
    const abort = () => reject(signal.reason)
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
  })
}

test('caller cancellation works before or during a request and releases listeners', async (t) => {
  t.mock.method(globalThis, 'fetch', pendingFetch)
  for (const alreadyAborted of [true, false]) {
    const controller = new AbortController()
    if (alreadyAborted) controller.abort()
    const result = api('/search', { signal: controller.signal })
    if (!alreadyAborted) controller.abort()
    await assert.rejects(result, { name: 'AbortError' })
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0)
  }
})

test('a stalled request times out after 15 seconds without aborting its caller', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const fetch = t.mock.method(globalThis, 'fetch', pendingFetch)
  const { signal } = new AbortController()
  const result = api('/session', { signal })
  t.mock.timers.tick(14999)
  assert.equal(fetch.mock.calls[0].arguments[1]?.signal?.aborted, false)
  t.mock.timers.tick(1)
  await assert.rejects(result, { name: 'AbortError' })
  assert.equal(signal.aborted, false)
  assert.equal(getEventListeners(signal, 'abort').length, 0)
})
