import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import { handleCloud } from '../worker/cloud'
import { fetchVault, sameVersion } from '../lib/cloudClient'
import { CLOUD_LIMIT, makeCloud, type CloudData } from '../lib/cloudData'
import { newRound } from '../lib/campJournal'
import { all } from '../lib/gallery'
import type { Database } from '../worker/study'

const origin = 'https://studio.test'
const endpoint = origin + '/cloud/v1/vault'
const blank = { practice: '{"version":1,"attempts":[]}' }
const camp = { camp: '{"version":1,"runs":[]}' }
const both = { ...blank, ...camp }
const idHeader = 'oai-authenticated-user-id'
const emailHeader = 'oai-authenticated-user-email'
const marker = 'X-TasteDNA-Cloud'
const headers = {
  [idHeader]: 'dispatch-id-1',
  [emailHeader]: 'minerva@example.test',
  [marker]: '1',
  Origin: origin,
  'Content-Type': 'application/json',
}
const other = { ...headers, [idHeader]: 'dispatch-id-2' }

function setup(t: TestContext) {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  for (const file of readdirSync('drizzle')
    .filter((f) => f.endsWith('.sql'))
    .sort())
    sqlite.exec(readFileSync('drizzle/' + file, 'utf8'))
  function statement(
    query: string,
    params: (string | number)[] = [],
  ): ReturnType<Database['prepare']> {
    return {
      bind: (...args) => statement(query, args),
      async all() {
        return { results: sqlite.prepare(query).all(...params) }
      },
    }
  }
  const db: Database = {
    prepare: (query) => statement(query),
    async batch() {
      throw Error('Each vault operation must be atomic')
    },
  }
  const send = (opts: RequestInit = {}, query = '') =>
    handleCloud(new Request(endpoint + query, { headers, ...opts }), db)
  const get = async (account = headers, previous = false) => {
    const result = await send({ headers: account }, previous ? '?previous=1' : '')
    assert.equal(result.status, 200)
    assert.match(result.headers.get('cache-control') ?? '', /no-store/)
    return result.json()
  }
  const post = (data: unknown, account: HeadersInit = headers) =>
    send({ method: 'POST', headers: account, body: JSON.stringify(data) })
  const write = async (
    owner: string,
    revision: number,
    data: CloudData | null,
    account = headers,
  ) => {
    const response = await post({ owner, revision, data }, account)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    return response.json()
  }
  return { sqlite, send, get, post, write, db }
}

test('Vault requires a Sites identity, the client header and same-origin JSON writes', async (t) => {
  const { get, post, send } = setup(t)
  const { owner } = await get()
  const input = { owner, revision: 0, data: blank }
  for (const key of [idHeader, emailHeader, marker, 'Origin', 'Content-Type']) {
    const h = new Headers(headers)
    h.delete(key)
    const expected = key === 'Content-Type' ? 415 : key === marker || key === 'Origin' ? 403 : 401
    const result = await post(input, h)
    assert.equal(result.status, expected)
    assert.deepEqual(await result.json(), { error: expected })
    assert.match(result.headers.get('cache-control') ?? '', /no-store/)
    if (key !== 'Origin' && key !== 'Content-Type')
      assert.equal((await send({ headers: h }, '?previous=1')).status, expected)
  }
  for (const Origin of ['null', 'https://other.test']) {
    const h = { ...headers, Origin }
    assert.equal((await post(input, h)).status, 403)
    assert.equal((await send({ headers: h })).status, 403)
  }
  const h = new Headers(headers)
  h.delete('Origin')
  assert.equal((await send({ headers: h })).status, 200)
  assert.equal((await send({ method: 'DELETE' })).status, 405)
  assert.equal((await send({}, '/other')).status, 404)
  assert.equal((await send({}, '?owner=foo')).status, 400)
  assert.equal((await get()).revision, 0)
})

test('Vault follows a stable account across devices without exposing email or raw identity', async (t) => {
  const { get, post, write, sqlite } = setup(t)
  const a = await get()
  const b = await get(other)
  assert.match(a.owner, /^[0-9a-f]{64}$/)
  assert.notEqual(a.owner, b.owner)
  assert.deepEqual(a, {
    owner: a.owner,
    name: a.name,
    revision: 0,
    data: null,
    updatedAt: null,
    previousAt: null,
  })
  const uploaded = await write(a.owner, 0, both)
  assert.equal(uploaded.revision, 1)
  assert.equal(uploaded.previousAt, null)
  assert.ok(uploaded.updatedAt > 0)
  assert.deepEqual(uploaded.data, both)
  assert.deepEqual(
    await get({ ...headers, 'User-Agent': 'second-browser' } as typeof headers),
    uploaded,
  )
  const renamed = await get({ ...headers, [emailHeader]: 'moved@example.test' })
  assert.equal(renamed.owner, a.owner)
  assert.deepEqual(renamed.data, both)
  assert.equal((await post({ owner: a.owner, revision: 0, data: camp }, other)).status, 409)
  assert.deepEqual(await get(other), b)
  await write(b.owner, 0, camp, other)
  assert.deepEqual(await get(), uploaded)
  assert.equal((await post({ owner: a.owner, revision: 1, data: null }, other)).status, 409)
  const serialized = JSON.stringify([uploaded, sqlite.prepare('SELECT * FROM cloud_vaults').all()])
  for (const field of [idHeader, emailHeader] as const)
    assert.ok(!serialized.includes(headers[field]))
  assert.equal(sqlite.prepare('SELECT * FROM pulse_participants').all().length, 0)
})

test('A new upload rotates exactly one prior version and clear cannot revive older data', async (t) => {
  const { get, post, write, sqlite } = setup(t)
  const { owner } = await get()
  const first = await write(owner, 0, blank)
  const second = await write(owner, 1, both)
  assert.equal(second.previousAt, first.updatedAt)
  assert.ok(second.updatedAt > first.updatedAt)
  const prior = await get(headers, true)
  assert.deepEqual(prior, { ...second, data: blank, updatedAt: first.updatedAt })
  assert.equal((await get(other, true)).data, null)
  const third = await write(owner, 2, camp)
  assert.deepEqual((await get(headers, true)).data, both)
  assert.equal((await post({ owner, revision: 2, data: null })).status, 409)
  assert.deepEqual(await get(), third)
  const clear = await write(owner, 3, null)
  assert.deepEqual(clear, { ...first, revision: 4, data: null, updatedAt: null, previousAt: null })
  assert.deepEqual(await get(headers, true), clear)
  const row = sqlite.prepare('SELECT * FROM cloud_vaults').get()!
  assert.equal(row.payload, null)
  assert.equal(row.prior_payload, null)
  for (const revision of [0, 1, 2, 3, 5])
    assert.equal((await post({ owner, revision, data: blank })).status, 409)
  assert.deepEqual(await get(), clear)
  const fresh = await write(owner, 4, both)
  assert.equal(fresh.previousAt, null)
  assert.equal(fresh.revision, 5)
})

test('Concurrent first and later saves cannot both win from the same revision', async (t) => {
  const { get, post } = setup(t)
  const { owner } = await get()
  for (const revision of [0, 1, 2]) {
    const before = await get()
    const writes = await Promise.all([blank, camp].map((data) => post({ owner, revision, data })))
    assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409])
    const winner = await writes.find((r) => r.status === 200)!.json()
    assert.equal(winner.revision, revision + 1)
    assert.deepEqual(await get(), winner)
    assert.deepEqual((await get(headers, true)).data, before.data)
  }
})

test('Invalid envelopes, oversized bodies and private fields never replace a valid snapshot', async (t) => {
  const { send, get, post, write } = setup(t)
  const { owner } = await get()
  const first = await write(owner, 0, blank)
  const base = { owner, revision: 1, data: camp }
  for (const data of [
    {},
    [],
    false,
    { ...camp, photos: [] },
    { ...camp, practice: 'bad' },
    { pulse: '{}' },
  ])
    assert.equal((await post({ ...base, data })).status, 400)
  for (const revision of [-1, '1', null, true, 0.1, Number.MAX_SAFE_INTEGER])
    assert.equal((await post({ ...base, revision })).status, 400)
  for (const body of [null, [], { owner, revision: 1 }, { ...base, previous: true }])
    assert.equal((await post(body)).status, 400)
  assert.equal((await send({ method: 'POST', body: '{' })).status, 400)
  assert.equal(
    (await post({ ...base, data: { practice: '文'.repeat(CLOUD_LIMIT / 2) } })).status,
    413,
  )
  assert.equal(
    (await post(base, { ...headers, 'Content-Length': String(CLOUD_LIMIT + 1024) })).status,
    413,
  )
  assert.deepEqual(await get(), first)
})

test('Uncommitted writes fail closed and never partially replace the previous copy', async (t) => {
  const { get, post, write, sqlite } = setup(t)
  const { owner } = await get()
  const first = await write(owner, 0, camp)
  const second = await write(owner, 1, blank)
  sqlite.exec(
    "CREATE TRIGGER unavailable BEFORE UPDATE ON cloud_vaults BEGIN SELECT RAISE(ABORT, 'fault'); END",
  )
  assert.equal((await post({ owner, revision: 2, data: both })).status, 503)
  assert.deepEqual(await get(), second)
  assert.deepEqual((await get(headers, true)).data, first.data)
})

test('Profile, saved art, camp and practice survive cross-device upload and a one-module revision', async (t) => {
  const { get, write } = setup(t)
  const { owner } = await get()
  const sample = makeCloud(
    {
      zh: true,
      night: false,
      boards: [
        { id: 'main', name: '', ids: [all[0].id, all[1].id] },
        { id: 'warm', name: '夕照', ids: [all[1].id], note: '雾中的逆光' },
      ],
      hidden: [all[2].id],
      history: [],
      done: null,
      draft: null,
    },
    { version: 1, runs: [newRound(all, [], [], 'balance', 7)!] },
    [{ day: 1, level: 1, at: 24000, before: [1, 2, 3, 4, 5], after: [3, 5, 7, 9, 11] }],
  )
  const initial = await write(owner, 0, sample)
  const device = { ...headers, 'User-Agent': 'other-device' }
  const fetched = await get(device)
  assert.deepEqual(fetched, initial)
  assert.deepEqual(fetched.data, sample)
  const edited = { ...fetched.data, ...blank }
  await write(owner, 1, edited, device)
  assert.deepEqual((await get()).data, edited)
  assert.deepEqual((await get(headers, true)).data, sample)
})

test('The browser client and Worker agree on uploads, restore, conflicts and account changes', async (t) => {
  const { db } = setup(t)
  let identity: HeadersInit = {}
  function replace(key: string, value: unknown) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  replace('document', {
    querySelector: (s: string) => s === 'meta[name="tastedna-cloud"][content="v1"]',
  })
  replace('location', { protocol: 'https:' })
  replace('fetch', (path: string, options: RequestInit) => {
    assert.equal(options.credentials, 'same-origin')
    assert.equal(options.mode, 'same-origin')
    assert.equal(options.redirect, 'error')
    assert.equal(options.cache, 'no-store')
    const outgoing = new Request(new URL(path, origin), options)
    assert.equal(outgoing.headers.has(idHeader), false)
    assert.equal(outgoing.headers.has(emailHeader), false)
    if (outgoing.method === 'POST') outgoing.headers.set('Origin', origin)
    new Headers(identity).forEach((value, key) => outgoing.headers.set(key, value))
    return handleCloud(outgoing, db)
  })
  await assert.rejects(fetchVault(), /anonymous/)
  identity = { [idHeader]: headers[idHeader], [emailHeader]: headers[emailHeader] }
  const firstBrowser = await fetchVault()
  const secondBrowser = await fetchVault()
  const current = await fetchVault({ write: { base: firstBrowser, data: camp } })
  sameVersion(await fetchVault(), current)
  await assert.rejects(fetchVault({ write: { base: secondBrowser, data: blank } }), /conflict/)
  const newer = await fetchVault({ write: { base: current, data: both } })
  assert.throws(() => sameVersion(current, newer), /conflict/)
  const prior = await fetchVault({ previous: true })
  assert.deepEqual(prior.data, current.data)
  assert.equal(prior.revision, newer.revision)
  identity = { [idHeader]: other[idHeader], [emailHeader]: other[emailHeader] }
  assert.equal((await fetchVault()).data, null)
  await assert.rejects(fetchVault({ write: { base: newer, data: null } }), /conflict/)
  identity = { [idHeader]: headers[idHeader], [emailHeader]: headers[emailHeader] }
  sameVersion(await fetchVault(), newer)
  const cleared = await fetchVault({ write: { base: newer, data: null } })
  assert.equal(cleared.revision, 3)
  assert.equal((await fetchVault({ previous: true })).data, null)
})
