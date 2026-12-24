import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { handleStudy, type Database } from '../worker/study'
import { armFor, dateShift, pulseDate, type Day } from '../lib/pulseTypes'
import { summarize } from '../lib/pulseStats'

const origin = 'https://study.test'
const url = origin + '/study/v1/'
const headers = { 'X-TasteDNA-Study': '1', 'content-type': 'application/json', Origin: origin }

// Exercise the actual migrations and SQL. Only D1's asynchronous statement and batch API is mocked.
function setup(t: TestContext) {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  for (const migration of readdirSync('drizzle')
    .filter((x) => x.endsWith('.sql'))
    .sort())
    sqlite.exec(readFileSync('drizzle/' + migration, 'utf8'))

  const db: Database = {
    prepare(sql) {
      return bindSql(sql)
    },
    async batch(statements) {
      sqlite.exec('BEGIN')
      try {
        const results = []
        for (const statement of statements) results.push(await statement.all())
        sqlite.exec('COMMIT')
        return results
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
  function bindSql(sql: string, params: (number | string)[] = []): ReturnType<Database['prepare']> {
    return {
      bind(...values) {
        return bindSql(sql, values)
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...params) }
      },
    }
  }
  const send = (path: string, init?: RequestInit) => handleStudy(new Request(url + path, init), db)
  const post = (path: string, body: unknown, custom = headers) =>
    send(path, { method: 'POST', headers: custom, body: JSON.stringify(body) })
  const share = async (body: unknown) => assert.equal((await post('share', body)).status, 200)
  const report = async (span = 7, experiment = 'ranking-v3') => {
    const response = await send(
      'report?span=' + span + (experiment ? '&experiment=' + experiment : ''),
    )
    assert.equal(response.status, 200)
    return await response.json()
  }
  const rows = () => sqlite.prepare('SELECT * FROM pulse_days').all()
  const participants = () => sqlite.prepare('SELECT * FROM pulse_participants').all()
  return { sqlite, send, post, share, report, rows, participants }
}

function visit(age = 0, views = 3): Day {
  const trial = { views, opens: 1, saves: 1, both: 1 }
  return {
    date: dateShift(pulseDate(), -age),
    steps: ['visit', 'feed'],
    counts: { personal: { ...trial } },
    trial,
  }
}
const snapshot = (n: number, revision = 1, days = [visit()]) => {
  const token = n.toString(16).padStart(2, '0') + 'a9'.repeat(31)
  return { token, revision, subject: { arm: armFor(token), days } }
}

test('Study migrations provision only anonymous fields, suppress small cohorts and withhold small arms', async (t) => {
  const { sqlite, share, report, rows, participants } = setup(t)
  for (const [table, fields] of [
    ['pulse_days', ['visitor', 'date', 'arm', 'metrics']],
    ['pulse_participants', ['visitor', 'revision', 'touched', 'withdrawn']],
  ] as const) {
    assert.deepEqual(
      sqlite
        .prepare('PRAGMA table_info(' + table + ')')
        .all()
        .map((row) => row.name),
      fields,
    )
  }
  const samples = Array.from({ length: 10 }, (_, n) => snapshot(n))
  const asOf = pulseDate()
  for (const entry of samples.slice(0, 4)) await share(entry)
  assert.deepEqual(await report(), { asOf, stats: null })
  await share(samples[4])
  assert.deepEqual((await report()).stats.arms, {})
  for (const entry of samples.slice(5)) await share(entry)
  const result = await report()
  assert.deepEqual(result, {
    asOf,
    stats: summarize(
      samples.map((s) => s.subject),
      asOf,
      7,
      5,
    ),
  })
  const stored = JSON.stringify([participants(), rows()])
  const visible = JSON.stringify(result)
  for (const s of samples) {
    assert.ok(!stored.includes(s.token))
    assert.ok(!visible.includes(s.token))
  }
  for (const row of participants()) assert.ok(!visible.includes(String(row.visitor)))
  assert.doesNotMatch(visible, /visitor|token|metrics|revision|withdrawn/i)
})

test('Report date windows keep the original cohort day and never classify a returning visitor as newly active', async (t) => {
  const { share, report, send } = setup(t)
  const entries = Array.from({ length: 5 }, (_, i) =>
    snapshot(i, 1, [visit(32), visit(8), visit(2), visit()]),
  )
  for (const entry of entries) await share(entry)
  for (const span of [7, 30, 90]) {
    const { stats, asOf } = await report(span)
    assert.deepEqual(
      stats,
      summarize(
        entries.map((s) => s.subject),
        asOf,
        span,
        5,
      ),
    )
  }
  for (const span of ['0', '8', '180', '30d']) {
    const response = await send('report?span=' + span)
    assert.ok(response.status >= 400 && response.status < 500)
  }
})

test('An updated daily snapshot replaces the old one exactly once, even with retried and delayed requests', async (t) => {
  const { share, post, rows, participants } = setup(t)
  const first = snapshot(2)
  const second = snapshot(2, 2, [visit(0, 9)])
  await share(first)
  await share(first)
  assert.equal(rows().length, 1)
  await share(second)
  const current = rows()
  assert.equal(current.length, 1)
  assert.equal(JSON.parse(String(current[0].metrics)).counts.personal.views, 9)
  await share(second)
  await post('share', first)
  assert.deepEqual(rows(), current)
  assert.equal(participants().length, 1)
  assert.equal(participants()[0].revision, 2)
})

test('Withdrawal erases daily metrics and earlier or equal revisions cannot bring them back', async (t) => {
  const { share, post, report, rows, participants } = setup(t)
  const entry = snapshot(1, 2, [visit(3), visit()])
  await share(entry)
  for (let i = 2; i <= 5; i++) await share(snapshot(i))
  assert.equal((await report()).stats.totals.people, 5)
  const removal = { token: entry.token, revision: 3 }
  assert.equal((await post('withdraw', removal)).status, 200)
  assert.equal(rows().length, 4)
  assert.equal((await report()).stats, null)
  await post('share', entry)
  await post('share', { ...entry, revision: 3 })
  assert.equal(rows().length, 4)
  assert.equal(participants().filter((x) => x.withdrawn === 1).length, 1)
})

test('Reject invalid consent requests, origins, unsupported fields and inconsistent counters before writing', async (t) => {
  const { send, post, rows, participants } = setup(t)
  const entry = snapshot(1)
  const day = visit()
  const invalid = [
    { ...entry, token: 'abc' },
    { ...entry, revision: 1.2 },
    { ...entry, revision: 0 },
    { ...entry, subject: { ...entry.subject, arm: 'A' } },
    { ...entry, email: 'test@example.invalid' },
    { ...entry, subject: { ...entry.subject, days: [{ ...day, note: 'private text' }] } },
    snapshot(1, 1, [visit(-1)]),
    snapshot(1, 1, [visit(90)]),
    snapshot(1, 1, [{ ...day, steps: ['visit'] }]),
    snapshot(1, 1, [{ ...day, steps: ['visit', 'feed', 'register'] }]),
    snapshot(1, 1, [day, day]),
    snapshot(1, 1, [{ ...day, trial: { ...day.trial, opens: 100 } }]),
  ]
  const requests = [
    post('share', entry, { ...headers, Origin: 'https://different.test' }),
    post('share', entry, { ...headers, 'X-TasteDNA-Study': '0' }),
    post('share', entry, { ...headers, 'content-type': 'text/plain' }),
    send('share', { method: 'POST', headers, body: 'not JSON' }),
    ...invalid.map((body) => post('share', body)),
  ]
  for (const response of await Promise.all(requests)) {
    assert.ok(response.status >= 400 && response.status < 500)
    assert.ok(!(await response.text()).includes(entry.token))
  }
  assert.deepEqual(rows(), [])
  assert.deepEqual(participants(), [])
})

test('Inactive participants and individual snapshots older than the 90-day window expire', async (t) => {
  const { sqlite, share, rows, participants } = setup(t)
  await share(snapshot(1, 1, [visit(89), visit()]))
  assert.equal(rows().length, 2)
  const obsolete = dateShift(pulseDate(), -90)
  sqlite
    .prepare('UPDATE pulse_days SET date=? WHERE date=?')
    .run(obsolete, dateShift(pulseDate(), -89))
  await share(snapshot(2))
  assert.ok(rows().every((row) => row.date !== obsolete))
  sqlite.prepare('UPDATE pulse_days SET date=?').run(obsolete)
  sqlite.prepare('UPDATE pulse_participants SET touched=?').run(obsolete)
  await share(snapshot(3))
  assert.equal(rows().length, 1)
  assert.equal(participants().length, 1)
})

test('An interrupted replacement rolls back both the revision and prior day data', async (t) => {
  const { sqlite, share, post, rows, participants } = setup(t)
  await share(snapshot(2))
  const original = rows()
  sqlite.exec(
    "CREATE TRIGGER fail_write BEFORE INSERT ON pulse_days BEGIN SELECT RAISE(ABORT, 'write unavailable'); END;",
  )
  const response = await post('share', snapshot(2, 2, [visit(0, 12)]))
  assert.equal(response.status, 503)
  assert.deepEqual(rows(), original)
  assert.equal(participants()[0].revision, 1)
})

test('public ranking excludes legacy arms and reports only versioned, eligible browser totals after opt-in and withdrawal', async (t) => {
  const { share, report, post, send, rows } = setup(t)
  const mixed = Array.from({ length: 10 }, (_, i) => {
    // Old assignment uses the first byte. In the fixture it is always opposite to v3.
    const token = (i % 2 ? '00' : '01') + i.toString(16).padStart(2, '0') + 'b1'.repeat(30)
    const row = visit()
    const rank = { views: 4, opens: 1, saves: i % 2, both: 0 }
    row.rank3 = { arm: i % 2 ? 'B' : 'A', counts: rank }
    row.counts.personal = { views: 9, opens: 2, saves: 1 + (i % 2), both: 1 }
    return { token, revision: 2, subject: { arm: armFor(token), days: [visit(1), row] } }
  })
  for (const entry of mixed)
    await share({ ...entry, revision: 1, subject: { ...entry.subject, days: [visit(1)] } })
  const historical = (await report(7, '')).stats
  assert.equal(historical.experiment, 'variety-v2')
  assert.equal(historical.arms.A.exposed, 5)
  assert.equal(historical.arms.B.views, 15)
  assert.deepEqual((await report()).stats.arms, {})
  assert.equal((await report()).stats.effect, null)
  assert.equal((await send('report?span=7&experiment=other')).status, 400)
  const forged = structuredClone(mixed[0])
  forged.subject.days[1].rank3!.arm = 'B'
  assert.equal((await post('share', forged)).status, 400)
  const overlap = structuredClone(mixed[1])
  overlap.subject.days[1].rank3!.counts.views = 8
  assert.equal((await post('share', overlap)).status, 400)
  for (const entry of mixed.slice(0, 9)) await share(entry)
  const partial = (await report()).stats
  assert.equal(partial.arms.A.views, 20)
  assert.equal(partial.arms.B, undefined)
  assert.equal(partial.effect, null)
  await share(mixed[9])
  const result = (await report()).stats
  assert.equal(result.experiment, 'ranking-v3')
  assert.equal(result.totals.people, 10)
  assert.equal(result.totals.views, 120)
  assert.equal(result.arms.A.exposed, 5)
  assert.equal(result.arms.B.exposed, 5)
  assert.equal(result.arms.A.views, 20)
  assert.equal(result.arms.B.views, 20)
  assert.equal(result.arms.A.savers, 0)
  assert.equal(result.arms.B.savers, 5)
  assert.equal(result.effect.diff, 1)
  assert.ok(result.effect.low > 0 && result.effect.high === 1)
  assert.doesNotMatch(JSON.stringify(result), /token|visitor|revision|metrics|withdrawn|rank3/i)
  const old = (await report(7, '')).stats
  assert.deepEqual((await report(7, 'variety-v2')).stats, old)
  assert.equal(old.arms.A.views, 30)
  assert.equal(old.arms.B.views, 30)
  assert.equal(old.effect.diff, 0)
  const exit = { token: mixed[9].token, revision: 3 }
  assert.equal((await post('withdraw', exit)).status, 200)
  assert.equal((await post('share', mixed[9])).status, 409)
  assert.equal(rows().length, 18)
  assert.equal((await report()).stats.effect, null)
  assert.equal((await report(7, '')).stats.effect, null)
})
