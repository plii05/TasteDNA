import test from 'node:test'
import assert from 'node:assert/strict'
import {
  configurePulse,
  configureRanking,
  createPulseLedger,
  readPulse,
} from '../lib/pulseRecorder'
import { groupReport, syncPulse, syncState, stopStudy, owesWithdrawal } from '../lib/pulseSync'

test('sharing requires separate consent and a hosted page, failed erasure keeps credentials for retry', async (t) => {
  const storage = new Map<string, string>()
  const calls: { url: string; options: RequestInit }[] = []
  let offline = false
  let hosted = false
  let experiment: string | undefined = undefined
  function mock(name: string, value: unknown) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (old) Object.defineProperty(globalThis, name, old)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  mock('document', { querySelector: () => hosted })
  mock('location', { protocol: 'https:' })
  mock('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  })
  mock('fetch', async (url: string, options: RequestInit) => {
    calls.push({ url, options })
    if (offline) throw Error('disconnected')
    if (url.includes('/report'))
      return Response.json({
        asOf: '2026-01-01',
        stats: { experiment, span: 7, to: '2026-01-01', totals: { people: 5 } },
      })
    return Response.json({ ok: true })
  })
  assert.ok(configurePulse(true, true))
  await syncPulse()
  assert.equal(calls.length, 0)
  assert.ok(configurePulse(true, false))
  assert.ok(configureRanking(true))
  createPulseLedger()('personal', true, 'secret-text', 'secret-image', 'save')
  hosted = true
  await syncPulse()
  assert.equal(calls.length, 0)
  assert.ok(configurePulse(true, true))
  await syncPulse()
  assert.equal(syncState(), 'synced')
  assert.equal(calls[0].url, '/study/v1/share')
  const post = calls[0].options
  assert.equal(post.mode, 'same-origin')
  assert.equal(post.credentials, 'omit')
  assert.equal(post.referrerPolicy, 'origin')
  assert.equal(post.redirect, 'error')
  const { token, revision, subject } = JSON.parse(String(post.body))
  assert.equal(subject.days[0].rank3.counts.saves, 1)
  assert.doesNotMatch(String(post.body), /secret|rank3Enabled/)
  offline = true
  assert.equal(await stopStudy('clear'), false)
  assert.ok(owesWithdrawal())
  assert.equal(readPulse()?.token, token)
  assert.equal(readPulse()?.enabled, false)
  assert.equal(readPulse()?.share, false)
  await syncPulse()
  assert.equal(calls.length, 2)
  offline = false
  assert.ok(await stopStudy('clear'))
  assert.equal(calls.length, 3)
  assert.equal(calls[2].url, '/study/v1/withdraw')
  assert.deepEqual(JSON.parse(String(calls[2].options.body)), { token, revision: revision + 1 })
  assert.equal(calls[1].options.body, calls[2].options.body)
  assert.equal(readPulse(), undefined)
  assert.equal(owesWithdrawal(), false)
  assert.equal(storage.size, 0)
  const signal = new AbortController().signal
  await assert.rejects(groupReport(7, signal))
  experiment = 'variety-v2'
  await assert.rejects(groupReport(7, signal))
  experiment = 'ranking-v3'
  assert.equal((await groupReport(7, signal)).stats?.experiment, 'ranking-v3')
  assert.equal(calls.at(-1)?.url, '/study/v1/report?span=7&experiment=ranking-v3')
})
