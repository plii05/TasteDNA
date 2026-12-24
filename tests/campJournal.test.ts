import test from 'node:test'
import assert from 'node:assert/strict'
import { all } from '../lib/gallery'
import { answerIndex } from '../lib/campPlan'
import {
  allIds,
  changeAnswer,
  countDone,
  emptyJournal,
  firstOpen,
  goals,
  isCorrect,
  maxRuns,
  missingDays,
  newRound,
  noteLimit,
  readJournal,
  repair,
  retune,
  submit,
  summarize,
  type Round,
  type Journal,
} from '../lib/campJournal'

const fixture = newRound(all, [], [], 'balance', 0)!
const when = (i = 0) => new Date(2024, 1, 27 + i, 0, 5).getTime()
const ids = (r: Round) => r.plan.flatMap(allIds)
const pack = (...runs: Round[]) => JSON.stringify({ version: 1, runs })
const saved = (r: Round) => readJournal(pack(r)).runs[0]
const finish = (r: Round, i: number, now = when(i), correct = true) => {
  const d = r.plan[i]
  const a = answerIndex(d)
  assert.ok(a === 0 || a === 1)
  const picked = submit(r, i, d.pick[i % 2], now)
  return submit(picked, i, d.quiz[correct ? a : 1 - a], now)
}
const complete = (sameDay = false) =>
  fixture.plan.reduce((r, _, i) => finish(r, i, when(sameDay ? 0 : i), i !== 2 && i !== 4), fixture)
const week = complete()
test('A single sitting and seven civil dates yield the same fixed seven choices and five correct answers', () => {
  const same = summarize(saved(complete(true)))
  const report = summarize(saved({ ...week, focus: 7 }))
  assert.equal(same.days, 1)
  assert.deepEqual(same.dates, ['2024-02-27'])
  assert.equal(report.days, 7)
  assert.deepEqual(report.dates, [
    '2024-02-27',
    '2024-02-28',
    '2024-02-29',
    '2024-03-01',
    '2024-03-02',
    '2024-03-03',
    '2024-03-04',
  ])
  assert.deepEqual({ ...report, days: same.days, dates: same.dates }, same)
  assert.equal(report.done, 7)
  assert.equal(countDone(week), 7)
  assert.equal(firstOpen(week), 7)
  assert.equal(report.correct, 5)
  assert.deepEqual(report.misses, [2, 4])
  assert.deepEqual(
    report.picks.map((a) => a.id),
    week.plan.map((l, i) => l.pick[i % 2]),
  )
  assert.deepEqual(
    report.others.map((a) => a.id),
    week.plan.map((l, i) => l.pick[1 - (i % 2)]),
  )
  assert.equal(countDone(fixture), 0)
  assert.deepEqual(summarize(fixture), {
    days: 0,
    dates: [],
    correct: 0,
    misses: [],
    picks: [],
    others: [],
    done: 0,
  })
})
test('Only the quiz submission records the local date and the first answer stays locked', () => {
  const day = 3,
    d = fixture.plan[day]
  const correct = answerIndex(d)
  const midnight = new Date(2025, 0, 1, 0, 0, 0).getTime()
  assert.equal(submit(fixture, day, d.quiz[0], midnight), fixture)
  assert.equal(submit(fixture, day, '__proto__', midnight), fixture)
  assert.equal(submit(fixture, 7, d.pick[1], midnight), fixture)
  const partial = saved(submit(fixture, day, d.pick[1], midnight - 1))
  assert.equal(partial.focus, day)
  assert.deepEqual(partial.answers[day], { pick: d.pick[1] })
  assert.equal(countDone(partial), 0)
  assert.equal(summarize(partial).picks.length, 0)
  assert.equal(submit(partial, day, d.pick[0], midnight), partial)
  assert.equal(submit(partial, day, d.quiz[correct], NaN), partial)
  assert.equal(submit(partial, day, d.quiz[correct], 1e16), partial)
  const missed = submit(partial, day, d.quiz[1 - correct], midnight)
  assert.equal(missed.answers[day].date, '2025-01-01')
  assert.equal(submit(missed, day, d.quiz[correct], midnight + 86400000), missed)
  assert.equal(isCorrect(d, missed.answers[day]), false)
  const reviewed = saved(
    changeAnswer(missed, day, {
      reviewed: true,
      practice: true,
      note: '灯光微黄\nSoft amber light ✨',
    }),
  )
  assert.deepEqual(reviewed.answers[day], {
    ...missed.answers[day],
    reviewed: true,
    practice: true,
    note: '灯光微黄\nSoft amber light ✨',
  })
  assert.deepEqual(summarize(reviewed), summarize(missed))
  assert.equal(submit(reviewed, day, d.quiz[correct], when()), reviewed)
  assert.equal(firstOpen(reviewed, 2), 4)
  assert.equal(firstOpen(reviewed, 6), 0)
})
test('Reading a journal strictly validates user progress, the active run and completed history', () => {
  assert.deepEqual(readJournal(pack()), emptyJournal())
  const runs = [fixture, ...Array<Round>(maxRuns - 1).fill(week)]
  assert.deepEqual(readJournal(pack(...runs)).runs, runs)
  const malformed = [
    '',
    '{',
    'null',
    '{}',
    '[]',
    ' '.repeat(350001) + pack(),
    pack(...runs, week),
    pack(week, fixture),
    pack({ ...fixture, focus: 7 }),
    pack({ ...week, seed: 1000000 }),
    pack({ ...week, focus: -1 }),
    pack({ ...week, answers: week.answers.slice(1) }),
    pack({ ...week, plan: week.plan.slice(1) }),
  ]
  for (const raw of malformed) assert.throws(() => readJournal(raw))
  const corrupt = (fn: (j: Journal, r: Round) => void) => {
    const j: Journal = JSON.parse(pack(week))
    fn(j, j.runs[0])
    assert.throws(() => readJournal(JSON.stringify(j)))
  }
  corrupt((j) => Object.assign(j, { version: 2 }))
  corrupt((j) => Object.assign(j, { unexpected: 1 }))
  corrupt((_, r) => Object.assign(r, { goal: 'invalid' }))
  corrupt((_, r) => (r.plan[1].high = true))
  corrupt((_, r) => (r.plan[0].axis = 2))
  corrupt((_, r) => (r.plan[0].quiz[0] = 'constructor'))
  corrupt((_, r) => (r.plan[0].pick[1] = r.plan[0].quiz[0]))
  corrupt((_, r) => (r.plan[0].pick[1] = r.plan[0].pick[0]))
  corrupt((_, r) => (r.answers[1].pick = r.plan[0].pick[1]))
  corrupt((_, r) => (r.answers[1].answer = r.plan[1].pick[1]))
  corrupt((_, r) => (r.answers[1].date = '2025-02-29'))
  corrupt((_, r) => (r.answers[1].date = '2024-02-29T00:00:00Z'))
  corrupt((_, r) => delete r.answers[1].pick)
  corrupt((_, r) => delete r.answers[1].date)
  corrupt((_, r) => (r.answers[1].reviewed = true))
  corrupt((_, r) => (r.answers[1].note = 'a'.repeat(noteLimit + 1)))
  corrupt((_, r) => (r.answers[1].note = 'hidden\u0000value'))
  corrupt((_, r) => Object.assign(r.answers[1], { practice: 'true' }))
  corrupt((_, r) => Object.assign(r.answers[1], { points: 99 }))
  for (const patch of [
    { date: '2025-01-01' },
    { note: 'before completion' },
    { practice: false },
    { reviewed: true },
  ]) {
    assert.throws(() =>
      readJournal(pack({ ...fixture, answers: [patch, ...fixture.answers.slice(1)] })),
    )
  }
  const fullNote = '光'.repeat(noteLimit)
  assert.equal(saved(changeAnswer(week, 0, { note: fullNote })).answers[0].note, fullNote)
})
test('Replacing excluded works reopens only the impacted lessons and preserves notes, order and scoring elsewhere', () => {
  const r = changeAnswer(changeAnswer(week, 2, { note: '重看暗处', reviewed: true }), 1, {
    note: '提亮背景',
    practice: true,
  })
  const removed = [r.plan[2].pick[0], r.plan[2].quiz[1], r.plan[5].quiz[0]]
  const visible = all.filter((x) => !removed.includes(x.id))
  assert.deepEqual(missingDays(r, visible), [2, 5])
  assert.equal(repair(r, all, [], []), r)
  assert.equal(repair(r, visible.slice(0, 3), [], []), undefined)
  const revised = repair(r, visible, removed, removed)!
  assert.deepEqual(saved(revised), revised)
  assert.equal(new Set(ids(revised)).size, 28)
  assert.deepEqual(missingDays(revised, visible), [])
  assert.equal(countDone(revised), 5)
  assert.equal(revised.focus, 2)
  assert.equal(firstOpen(revised), 2)
  assert.deepEqual(summarize(revised).misses, [4])
  revised.plan.forEach((day, i) => {
    if (i === 2 || i === 5) {
      assert.deepEqual(revised.answers[i], {})
      assert.notDeepEqual(day, r.plan[i])
    } else {
      assert.deepEqual(day, r.plan[i])
      assert.deepEqual(revised.answers[i], r.answers[i])
    }
  })
  assert.equal(firstOpen(finish(revised, 2)), 5)
  assert.equal(summarize(finish(finish(revised, 2), 5)).correct, 6)
  assert.equal(countDone(r), 7)
})
test('Retuning goals preserves every started lesson, even the preference-only step, without repeat art', () => {
  const first = changeAnswer(finish(fixture, 1), 1, { note: '我的观察', practice: true })
  const r = submit(first, 4, first.plan[4].pick[0], when(4))
  assert.equal(newRound(all.slice(0, 3), [], [], 'balance', 0), undefined)
  assert.equal(retune(r, all.slice(0, 3), [], [], 'explore'), undefined)
  for (const goal of goals) {
    const next = retune(r, all, [all[17].id], ids(r), goal)!
    assert.deepEqual(saved(next), next)
    assert.equal(next.goal, goal)
    assert.equal(next.seed, 1)
    assert.equal(next.focus, 4)
    assert.equal(new Set(ids(next)).size, 28)
    assert.deepEqual(next.answers, r.answers)
    for (const i of [1, 4]) assert.deepEqual(next.plan[i], r.plan[i])
    assert.notDeepEqual(next.plan[0], r.plan[0])
  }
  const changed = retune({ ...r, seed: 999999 }, all, [], [], 'balance', 2)!
  assert.equal(changed.seed, 0)
  assert.equal(new Set(ids(changed)).size, 28)
  assert.ok(allIds(changed.plan[2]).every((id) => !ids(r).includes(id)))
  for (const i of [0, 1, 3, 4, 5, 6]) assert.deepEqual(changed.plan[i], r.plan[i])
  assert.equal(countDone(r), 1)
})

test('A direct note or review update cannot replace any part of a graded answer', () => {
  const day = 2
  const d = week.plan[day]
  const graded = week.answers[day]
  const correct = d.quiz[answerIndex(d)]
  assert.notEqual(graded.answer, correct)
  const otherPick = d.pick.find((id) => id !== graded.pick)!
  for (const patch of [
    { pick: otherPick },
    { answer: correct },
    { date: '2024-10-21' },
    { answer: undefined },
    { pick: undefined },
    { date: undefined },
    { answer: correct, reviewed: true },
  ]) {
    const result = changeAnswer(week, day, patch)
    assert.deepEqual(result.answers[day], graded)
    assert.deepEqual(summarize(result), summarize(week))
  }
  const review = changeAnswer(week, day, { reviewed: true, note: '再看左侧阴影' })
  assert.deepEqual(saved(review).answers[day], { ...graded, reviewed: true, note: '再看左侧阴影' })
  assert.deepEqual(summarize(review), summarize(week))
  assert.equal(changeAnswer(week, 7, { note: 'no day' }), week)
})

test('The importer enforces the same 24-point minimum at the rounded boundary as plan repair', () => {
  const day = 0
  const d = fixture.plan[day]
  const available = all.filter((a) => !ids(fixture).includes(a.id))
  const ranks = new Map(available.map((a) => [Math.round(a.v[d.axis] * 100), a.id]))
  function sample(gap: number) {
    const lower = [...ranks.keys()].find((rank) => ranks.has(rank + gap))!
    const copy = structuredClone(fixture)
    const quiz = copy.plan[day].quiz
    quiz[0] = ranks.get(lower)!
    quiz[1] = ranks.get(lower + gap)!
    assert.equal(answerIndex(copy.plan[day]), 1)
    return copy
  }
  for (const distance of [1, 23]) assert.throws(() => saved(sample(distance)))
  const allowed = sample(24)
  assert.deepEqual(saved(allowed), allowed)
  assert.equal(repair(allowed, all, [], []), allowed)
})
