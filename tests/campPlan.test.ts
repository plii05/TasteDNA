import assert from 'node:assert/strict'
import test from 'node:test'
import { all, byId } from '../lib/gallery'
import { islandOf } from '../lib/islands'
import { buildCamp, fixCamp, answerIndex, type Lesson } from '../lib/campPlan'

const ids = (plan: Lesson[]) => plan.flatMap((d) => [...d.pick, ...d.quiz])
const rank = (id: string, i: number) => Math.round(byId[id].v[i] * 100)
function check(plan: Lesson[]) {
  assert.equal(plan.length, 7)
  assert.deepEqual(
    plan.map((x) => x.axis),
    [1, 2, 0, 3, 4, 1, 2],
  )
  assert.deepEqual(
    plan.map((x) => x.high),
    [true, false, true, true, true, false, true],
  )
  for (const d of plan) {
    assert.equal(new Set([...d.pick, ...d.quiz]).size, 4)
    const [left, right] = d.quiz.map((id) => rank(id, d.axis))
    assert.ok(Math.abs(left - right) >= 24)
    const answer = answerIndex(d)
    assert.equal(answer, (d.high ? left > right : left < right) ? 0 : 1)
    assert.equal(answerIndex({ ...d, high: !d.high }), 1 - answer)
    assert.equal(answerIndex({ ...d, pick: [d.pick[1], d.pick[0]] }), answer)
  }
}

test('Seven days use four distinct images each, rounded percentile gaps and balanced sides', () => {
  for (const goal of ['balance', 'familiar', 'explore'] as const) {
    for (let seed = 0; seed < 10; seed++) {
      const plan = buildCamp(all, [], [], goal, seed)
      check(plan)
      assert.equal(new Set(ids(plan)).size, 28)
      const sum = plan.reduce((n, d) => n + answerIndex(d), 0)
      assert.ok(sum === 3 || sum === 4)
    }
  }
})
test('Opening pair and rerolls are stable across input order, duplicates and unrelated IDs', () => {
  const reversed = all.slice().reverse()
  const items = [...reversed, all[0], { ...all[0] }]
  const plan = buildCamp(all, [], [], 'balance', 0)
  assert.deepEqual(plan[0].pick, ['n61169', 'n61071'])
  assert.deepEqual(buildCamp(items, ['local-a'], ['not-a-work'], 'balance', 0), plan)
  assert.deepEqual(items.slice(0, all.length), reversed)
  assert.notDeepEqual(buildCamp(all, [], [], 'balance', 1), plan)
  const opener = plan[0].pick[1]
  assert.ok(
    !ids(
      buildCamp(
        all.filter((a) => a.id !== opener),
        [opener],
        [],
        'balance',
        0,
      ),
    ).includes(opener),
  )
  assert.ok(!ids(buildCamp(all, [], [opener], 'balance', 0)).includes(opener))
})
test('A single liked region steers one side, both sides or neither depending on the goal', () => {
  for (let region = 0; region < 8; region++) {
    const likes = all
      .filter((a) => islandOf(a) === region)
      .slice(0, 4)
      .map((a) => a.id)
    for (const [goal, count] of [
      ['balance', 1],
      ['familiar', 2],
      ['explore', 0],
    ] as const) {
      const plan = buildCamp(all, likes, [], goal, 0)
      check(plan)
      assert.ok(ids(plan).every((id) => !likes.includes(id)))
      assert.ok(
        plan.every(
          (day) => day.pick.filter((id) => islandOf(byId[id]) === region).length === count,
        ),
      )
    }
  }
})
test('Exploration favors previously untouched regions even when the learner has no likes', () => {
  const visited = [0, 2, 4, 6].map((i) => all.find((a) => islandOf(a) === i)!.id)
  const plan = buildCamp(all, [], visited, 'explore', 3)
  check(plan)
  assert.ok(plan.flatMap((d) => d.pick).every((id) => islandOf(byId[id]) % 2 === 1))
  assert.ok(ids(plan).every((id) => !visited.includes(id)))
})
test('Only affected days are repaired and intact later days are reserved before replacements', () => {
  const plan = buildCamp(all, [], [], 'balance', 0)
  const before = structuredClone(plan)
  const hidden = [plan[0].pick[0], plan[4].quiz[0]]
  const visible = all.filter((a) => !hidden.includes(a.id))
  assert.equal(fixCamp(plan, all, ids(plan), ids(plan), 'familiar', 7), plan)
  const next = fixCamp(plan, visible, hidden, ids(plan), 'balance', 0)
  check(next)
  assert.deepEqual(before, plan)
  assert.ok(ids(next).every((id) => !hidden.includes(id)))
  assert.equal(new Set(ids(next)).size, 28)
  for (let i = 0; i < plan.length; i++) assert.equal(next[i] === plan[i], i !== 0 && i !== 4)
})
test('Small filtered libraries repeat only across days or decline if no reliable comparison remains', () => {
  const four = all.slice(0, 4)
  const p = buildCamp(four, [], [], 'balance', 0)
  check(p)
  assert.equal(new Set(ids(p)).size, 4)
  const close = all.filter((a) => rank(a.id, 1) >= 45 && rank(a.id, 1) <= 55)
  assert.ok(close.length >= 4)
  for (const items of [[], [...four.slice(0, 3), four[0]], close]) {
    assert.deepEqual(buildCamp(items, [], [], 'familiar', 42), [])
    assert.deepEqual(fixCamp(p, items, [], [], 'balance', 0), [])
  }
})
test('Tied or invalid question data never gets a winning position', () => {
  const [d] = buildCamp(all, [], [], 'balance', 0)
  for (const invalid of ['local-photo', '__proto__', 'constructor', d.quiz[0]])
    assert.equal(answerIndex({ ...d, quiz: [d.quiz[0], invalid] }), -1)
  assert.equal(answerIndex({ ...d, axis: 6 }), -1)
})
