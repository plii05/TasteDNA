import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all } from '../lib/gallery'
import {
  deck,
  themes,
  inviteCode,
  openInvite,
  sharedTraits,
  unpack,
  communityRequest,
} from '../lib/community'
import { coreSection, destinations } from '../lib/coreNav'
import { safeFile, inventory, installKit, installed, clearKit } from '../lib/offlineKit'
import { tasteCode, readTasteCode } from '../lib/friends'
require.extensions['.css'] = () => {}
const { default: Community } = require('../app/Community') as typeof import('../app/Community')
const { default: Tools } = require('../app/CreativeNav') as typeof import('../app/CreativeNav')
const picks = all.slice(0, 4).map((a) => a.id)
const allowed = new Set(picks)
test('codes carry only a bounded ordered list of allowed gallery IDs and challenge', () => {
  const code = inviteCode('quiet', picks)
  assert.equal(code, 'TD48:quiet:' + picks.join(':'))
  assert.deepEqual(openInvite(code, allowed), { theme: 'quiet', ids: picks })
  assert.equal(openInvite(code, new Set(picks.slice(1))), null)
  for (const invalid of [
    code + ':__proto__',
    code + ':' + picks[0],
    code.replace('quiet', 'x'),
    code.repeat(20),
    'TD48:light:a:b',
  ])
    assert.equal(openInvite(invalid, allowed), null)
  assert.equal(
    inviteCode(
      'light',
      all.slice(0, 7).map((x) => x.id),
    ),
    '',
  )
  assert.equal(inviteCode('light', ['constructor', ...picks]), '')
})
test('each challenge rotates through real eligible works without changing the source', () => {
  const pool = all.slice(10, 40),
    before = pool.slice()
  for (const theme of themes) {
    const first = deck(pool, theme, 0),
      second = deck(pool, theme, 1)
    assert.equal(new Set([...first, ...second]).size, 24)
    assert(first.every((x) => pool.includes(x)))
    assert.deepEqual(deck([], theme, 100), [])
    assert.equal(deck(pool.slice(0, 2), theme, 0).length, 2)
  }
  assert.deepEqual(before, pool)
})
test('opt-in trait snapshot is exactly compatible with the existing friend code', () => {
  const t = all[5].v
  const member = { handle: 'x', alias: 'public', bio: '', traits: sharedTraits(t) }
  assert.deepEqual(unpack(member), readTasteCode(tasteCode(t)))
  assert.equal(unpack({ ...member, traits: null }), undefined)
  assert.equal(unpack({ ...member, traits: Array(8).fill(31) }), undefined)
  assert.equal(sharedTraits([1, 2]), null)
  assert.equal(sharedTraits(), null)
})
test('offline gallery contains only the local challenge and eligible images in either language', () => {
  for (const zh of [true, false]) {
    const markup = renderToStaticMarkup(
      createElement(Community, {
        zh,
        pool: all.slice(1, 16),
        saved: [],
        server: false,
        login() {},
        save() {},
        match() {},
        together() {},
      }),
    )
    assert.match(markup, /TD48:/)
    assert.equal((markup.match(/<img /g) ?? []).length, 12)
    assert(!markup.includes('art/' + all[0].id + '.webp'))
    assert(!markup.includes('Sign in to publish') && !markup.includes('登录后发布'))
    assert(markup.includes(zh ? '打开好友选图码' : 'Open a pick code'))
  }
})
test('community requests require the account guard and reject unknown room IDs from a response', async () => {
  const old = global.fetch
  let calls = 0
  global.fetch = async (url, options) => {
    calls++
    assert.equal(url, '/api/v1/community')
    assert.equal(new Headers(options?.headers).get('X-Profile-Owner'), 'user')
    assert.equal(new Headers(options?.headers).get('X-TasteDNA'), '1')
    assert.equal(options?.cache, 'no-store')
    if (calls === 1) assert.equal(options?.method, undefined)
    if (calls === 2)
      assert.deepEqual(JSON.parse(String(options?.body)), { action: 'remove', note: 'id' })
    return Response.json({
      me: null,
      people: [],
      blocked: [],
      rooms:
        calls < 3 ? [] : [{ theme: 'quiet', picks: ['bogus', ...picks], notes: [], editors: [] }],
    })
  }
  try {
    await assert.rejects(communityRequest(''))
    await communityRequest('user')
    await communityRequest('user', { action: 'remove', note: 'id' })
    await assert.rejects(communityRequest('user'))
    assert.equal(calls, 3)
  } finally {
    global.fetch = old
  }
})
test('all routes have one of five core destinations and the tool dialog keeps shortcuts', () => {
  const pages = readFileSync('app/page.tsx', 'utf8')
    .split('const pages = [')[1]
    .split('] as const')[0]
  const ids = [...pages.matchAll(/'([^']+)'/g)].map((m) => m[1])
  assert(ids.length >= 50)
  for (const key of ids) assert(coreSection(key), key)
  assert.equal(destinations.length, 5)
  for (const zh of [true, false]) {
    const markup = renderToStaticMarkup(
      createElement(Tools, { zh, page: 'community', account() {}, close() {}, visit() {} }),
    )
    assert(markup.includes(zh ? '审美社区' : 'Community'))
    assert(markup.includes(zh ? '搜索工具' : 'Find a tool'))
    assert.match(markup, /aria-current="page"/)
  }
})
test('offline file selection excludes API, external, dynamic and traversal paths', async () => {
  for (const path of [
    '/api/v1/community',
    '/api/v1/studio',
    '/index.html',
    '//outside/path',
    '/art/../api.webp',
    '/_next/static/../api.js',
    '/studio/img.webp?q=1',
    '/art/file.svg',
    '/',
  ])
    assert(!safeFile(path))
  for (const file of [
    '/art/f3992.webp',
    '/studio/s47_ab-sm.webp',
    '/_next/static/app/page.js',
    '/offline-shell.html',
    '/taste-192.png',
  ])
    assert(safeFile(file))
  const old = global.fetch
  global.fetch = async () =>
    Response.json({
      version: '1'.repeat(20),
      files: ['/offline-shell.html', '/api/v1/session'],
      bytes: 9,
    })
  try {
    await assert.rejects(inventory())
  } finally {
    global.fetch = old
  }
})
test('worker falls back for a disconnected shell and images only, leaving community, accounts and writes alone', async () => {
  const handlers: Record<string, (e: any) => void> = {}
  const scope = {
    location: { origin: 'https://example.org' },
    addEventListener: (type: string, h: (e: any) => void) => {
      handlers[type] = h
    },
  }
  const used: string[] = []
  runInNewContext(readFileSync('public/taste-sw.js', 'utf8'), {
    URL,
    self: scope,
    fetch: async () => {
      throw Error('offline')
    },
    caches: {
      match: async (key: string) => {
        used.push(key)
        return new Response(key === '/offline-current' ? 'td-static-' + 'a'.repeat(20) : key)
      },
    },
  })
  async function offline(path: string, method = 'GET') {
    let pending: Promise<Response> | undefined
    handlers.fetch({
      request: { url: new URL(path, scope.location.origin).href, method, mode: 'navigate' },
      respondWith: (r: Promise<Response>) => {
        pending = r
      },
    })
    return pending ? (await pending).text() : null
  }
  for (const path of [
    '/api/v1/community',
    '/api/v1/session',
    '/api/v1/profile',
    'https://elsewhere.org/art/1.webp',
    '/?token=x',
  ])
    assert.equal(await offline(path), null)
  assert.equal(await offline('/', 'POST'), null)
  assert.equal(used.length, 0)
  assert.equal(await offline('/'), '/offline-shell.html')
  assert.equal(await offline('/art/a.webp'), '/art/a.webp')
})
test('a failed offline refresh preserves the previous kit, cleanup leaves unrelated data alone', async () => {
  const memory = new Map<string, Map<string, Response>>()
  const globals: Record<string, unknown> = {
    location: { origin: 'https://example.org' },
    navigator: {
      serviceWorker: { register: async () => {}, getRegistration: async () => undefined },
    },
    caches: {
      keys: async () => [...memory.keys()],
      delete: async (k: string) => memory.delete(k),
      match: async (k: string, opts: { cacheName: string }) =>
        memory.get(opts.cacheName)?.get(k)?.clone(),
      open: async (name: string) => {
        const box = new Map<string, Response>()
        memory.set(name, box)
        return {
          addAll: async (reqs: Request[]) => {
            for (const r of reqs) {
              assert.equal(r.credentials, 'omit')
              box.set(
                new URL(r.url).pathname,
                new Response(
                  name.endsWith('2')
                    ? '<meta name="tastedna-server" content="sync">'
                    : '<html></html>',
                  { headers: { 'content-type': 'text/html' } },
                ),
              )
            }
          },
          match: async (k: string) => box.get(k)?.clone(),
          put: async (k: string, r: Response) => box.set(k, r),
        }
      },
    },
  }
  const prior = Object.getOwnPropertyDescriptors(globalThis)
  try {
    for (const [k, value] of Object.entries(globals))
      Object.defineProperty(globalThis, k, { configurable: true, value })
    const pack = { files: ['/offline-shell.html'], name: 'td-static-' + '1'.repeat(20), bytes: 10 }
    memory.set('unrelated', new Map())
    await installKit(pack, () => {})
    assert.equal(await installed(), pack.name)
    await assert.rejects(installKit({ ...pack, name: 'td-static-' + '2'.repeat(20) }, () => {}))
    assert.equal(await installed(), pack.name)
    assert(memory.has(pack.name))
    await clearKit()
    assert.deepEqual([...memory.keys()], ['unrelated'])
  } finally {
    for (const k of Object.keys(globals)) {
      if (prior[k]) Object.defineProperty(globalThis, k, prior[k])
      else Reflect.deleteProperty(globalThis, k)
    }
  }
})
