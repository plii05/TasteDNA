import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize, sampleSubjects, rankingCSV } from '../lib/pulseStats'
import { dateShift, validateSubject, type Counter, type Day, type Subject } from '../lib/pulseTypes'

const today = '2026-03-02'
const count = (views = 0, opens = 0, saves = 0, both = 0): Counter => ({
  views,
  opens,
  saves,
  both,
})
const day = (age = 0, patch: Partial<Day> = {}): Day => ({
  date: dateShift(today, -age),
  steps: ['visit'],
  counts: {},
  trial: count(),
  ...patch,
})
const person = (...days: Day[]): Subject => ({ arm: 'A', days })
const arm = (group: Subject['arm'], trial: Counter): Subject => ({
  arm: group,
  days: [
    day(0, {
      steps: ['visit', 'feed'],
      rank3: { arm: group, counts: trial },
      counts: { personal: trial },
    }),
  ],
})

test('Separate unique people, direct saves and open-then-save conversions from raw actions', () => {
  const input = [
    person(
      day(1, {
        steps: ['visit', 'feed'],
        counts: { personal: count(8, 3, 1, 1), comfort: count(3, 1) },
      }),
      day(0, { steps: ['visit', 'feed'], counts: { personal: count(1, 1, 1, 1) } }),
    ),
    person(day(0, { steps: ['visit', 'feed'], counts: { comfort: count(2, 1, 1) } })),
    person(day(0, { counts: { gems: count(1, 0, 1) } })),
    person(day(1, { steps: ['visit', 'feed'] })),
  ]
  const report = summarize(input, today, 7)!
  assert.equal(report.from, '2026-02-24')
  assert.deepEqual(report.totals, {
    views: 15,
    opens: 6,
    saves: 4,
    both: 2,
    people: 4,
    exposed: 3,
    openers: 2,
    savers: 3,
    converters: 1,
  })
  assert.deepEqual(report.funnel, [4, 3, 2, 1])
  assert.deepEqual(
    report.trend.map((d) => [d.date, d.people, d.views]),
    [
      ['2026-03-01', 2, 11],
      [today, 3, 4],
    ],
  )
  assert.equal(report.modes.personal?.exposed, 1)
  assert.equal(report.modes.comfort?.exposed, 2)
  assert.equal(report.modes.gems?.savers, 1)
  assert.equal(report.effect, null)
  assert.deepEqual(report.arms, {})
})

test('Ordered milestones, latest feedback and previously active visitors use distinct denominators', () => {
  const a = person(
    day(7, { steps: ['visit', 'start'], feedback: 'fit' }),
    day(6, { steps: ['visit', 'complete', 'start', 'register', 'quick'], feedback: 'miss' }),
    day(3, {
      steps: ['visit', 'feed', 'camp', 'practice', 'submit', 'report'],
      feedback: 'fresh',
      counts: { personal: count(1) },
    }),
    day(0, { steps: ['visit', 'camp', 'practice'] }),
    day(-1, { feedback: 'other' }),
  )
  const b = person(
    day(4, { steps: ['visit', 'start', 'complete', 'quick'] }),
    day(3, { steps: ['visit', 'start', 'complete'] }),
  )
  const c = person(day(2, { steps: ['visit', 'start'] }), day(1, { steps: ['visit', 'complete'] }))
  const r = summarize([a, b, c], today, 7)!
  assert.equal(r.steps.start, 3)
  assert.equal(r.steps.complete, 3)
  assert.equal(r.steps.register, 1)
  assert.equal(r.steps.practice, 1)
  assert.equal(r.completed, 2)
  assert.equal(r.quickExposed, 1)
  assert.equal(r.steps.quick, 2)
  assert.deepEqual(r.feedback, { fit: 0, fresh: 1, repetitive: 0, miss: 0, other: 0 })
  assert.deepEqual(r.retention, [{ day: 1, eligible: 2, returned: 2 }])
})

test('D1, D7 and D30 require exact return dates and exclude the incomplete target day', () => {
  const atAges = (...ages: number[]) => person(...ages.map((age) => day(age)))
  const people = [
    atAges(31, 30, 24, 1),
    atAges(30, 28, 22, 0),
    atAges(8, 2, 1),
    atAges(7, 6, 0),
    atAges(1, 0),
    atAges(0),
  ]
  const r = summarize(people, today, 90)!
  assert.deepEqual(r.retention, [
    { day: 1, eligible: 4, returned: 2 },
    { day: 7, eligible: 3, returned: 2 },
    { day: 30, eligible: 1, returned: 1 },
  ])
  assert.deepEqual(summarize(people, today, 7)?.retention, [])
})

test('Small public cohorts, mode/day cells, arms and retention denominators are absent', () => {
  const people = Array.from({ length: 5 }, (_, i) => {
    const subject = arm(i === 4 ? 'B' : 'A', count(6, 3))
    if (i !== 4) subject.days.unshift(day(3, { counts: { opposite: count(2) } }))
    return subject
  })
  assert.equal(summarize(people.slice(1), today, 30, 5), null)
  const r = summarize(people, today, 30, 5)!
  assert.equal(r.modes.personal?.people, 5)
  assert.equal(r.modes.opposite, undefined)
  assert.deepEqual(r.arms, {})
  assert.equal(r.effect, null)
  assert.deepEqual(r.retention, [])
  assert.deepEqual(
    r.trend.map((v) => v.date),
    [today],
  )
  assert.doesNotMatch(JSON.stringify(r), /2026-02-27|opposite|subject/i)
})

test('Trial uses participants once, excludes non-trial saves and returns a bounded B minus A interval', () => {
  const eager = arm('B', count(100, 90, 60, 59))
  eager.days.unshift(
    day(1, {
      steps: ['visit', 'feed'],
      rank3: { arm: 'B', counts: count(1, 1) },
      counts: { personal: count(1, 1) },
    }),
  )
  const casual = arm('A', count(1))
  casual.days[0].counts.personal = count(50, 25, 11)
  const r = summarize([eager, casual, arm('B', count(1)), arm('A', count(2))], today, 7)!
  assert.equal(r.arms.B?.views, 102)
  assert.equal(r.arms.B?.savers, 1)
  assert.equal(r.arms.B?.exposed, 2)
  assert.equal(r.arms.A?.savers, 0)
  assert.equal(r.effect?.diff, 0.5)
  assert.ok(r.effect && r.effect.low < 0 && r.effect.high < 1)
  const allSaved = Array.from({ length: 10 }, () => arm('B', count(1, 0, 1)))
  const none = Array.from({ length: 10 }, () => arm('A', count(1)))
  const e = summarize([...allSaved, ...none], today, 7, 5)!.effect!
  assert.equal(e.diff, 1)
  assert.ok(Math.abs(e.low - 0.6075) < 0.0001)
  assert.equal(e.high, 1)
})

test('Empty and malformed windows never produce rates and synthetic data is reproducible and separate', () => {
  assert.equal(summarize([], today, 7), null)
  assert.equal(summarize([person(day(7))], today, 7), null)
  assert.throws(() => summarize([], today, 0))
  assert.throws(() => summarize([], today, 7, 0))
  assert.throws(() => summarize([], '2026-02-31', 7))
  const demo = sampleSubjects(today)
  const r = summarize(demo, today, 90, 5)!
  assert.equal(r.trend.length, 56)
  assert.equal(r.retention.length, 3)
  assert.ok(r.effect)
  assert.deepEqual(
    r,
    summarize(
      sampleSubjects(today).map((s) => validateSubject(s, today)),
      today,
      90,
      5,
    ),
  )
  assert.equal(summarize([], today, 7), null)
})

test('ranking and variety use disjoint counts and arm assignment, even within one day', () => {
  const legacy = day(1, {
    steps: ['visit', 'feed'],
    counts: { personal: count(7, 2, 1, 1) },
    trial: count(7, 2, 1, 1),
  })
  const mixed = day(0, {
    steps: ['visit', 'feed'],
    counts: { personal: count(15, 8, 6, 2) },
    trial: count(8, 5, 5, 2),
    rank3: { arm: 'B', counts: count(3, 2, 0, 0) },
  })
  const s = validateSubject(person(legacy, mixed), today)
  const r = summarize([s], today, 7)!
  assert.equal(r.experiment, 'ranking-v3')
  assert.equal(r.totals.views, 22)
  assert.equal(r.arms.A, undefined)
  assert.equal(r.arms.B?.views, 3)
  assert.equal(r.arms.B?.savers, 0)
  assert.equal(r.effect, null)
  assert.deepEqual(summarize([person(legacy)], today, 7)?.arms, {})
  const old = summarize([s], today, 7, 1, 'variety-v2')!
  assert.equal(old.arms.A?.views, 15)
  assert.equal(old.arms.B, undefined)
  assert.equal(old.arms.A?.savers, 1)
  assert.throws(() => rankingCSV(old, 'mine'))
  assert.equal(rankingCSV(summarize([person(legacy)], today, 7)!, 'mine'), '')
  const csv = rankingCSV(r, 'mine')
  assert.match(
    csv,
    /mine,false,ranking-v3,2026-02-24,2026-03-02,B,multi-source,0.35,1,0,0.000000,3,2,0.666667,,,$/,
  )
  const demo = rankingCSV(summarize(sampleSubjects(today), today, 30)!, 'demo')
  assert.match(demo, /demo,true,ranking-v3,.*A,legacy,0.35/)
  assert.match(demo, /demo,true,ranking-v3,.*B,multi-source,0.35/)
  assert.equal(demo.split('\r\n').length, 3)
  assert.doesNotMatch(demo, /visitor|token|individual|rev|user/i)
})

test('ranked counts must leave a valid non-trial remainder and the browser arm cannot change', () => {
  const valid = day(0, {
    steps: ['visit', 'feed'],
    counts: { personal: count(8, 5, 3, 1) },
    trial: count(4, 2, 2, 1),
    rank3: { arm: 'B', counts: count(3, 2, 0) },
  })
  assert.deepEqual(validateSubject(person(valid), today), person(valid))
  for (const rank3 of [
    { arm: 'B', counts: count(5) },
    { arm: 'B', counts: count(4, 2, 1) },
    { arm: 'B', counts: count(4, 3, 2) },
    { arm: 'B', counts: count() },
    { arm: 'B', counts: count(3, 2, 1, 1) },
    { arm: 'C', counts: count(3, 2, 0) },
    { arm: 'B', counts: count(3, 2, 0), extra: 'secret' },
    { arm: 'B', counts: count(3.5, 2, 0) },
    null,
  ])
    assert.throws(() => validateSubject({ arm: 'A', days: [{ ...valid, rank3 }] }, today))
  const prior = {
    ...valid,
    date: dateShift(today, -1),
    rank3: { arm: 'A' as const, counts: count(3, 2, 0) },
  }
  assert.throws(() => validateSubject(person(prior, valid), today))
  assert.throws(() => summarize([person(prior, valid)], today, 7))
})
