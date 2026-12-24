import test from 'node:test'
import assert from 'node:assert/strict'
import { all, byId } from '../lib/gallery'
import { lessonCopy, quizFeedback, campReflection } from '../lib/campCourse'
import { buildCamp, answerIndex } from '../lib/campPlan'

const work = (...v: number[]) => ({ ...all[0], v: [...v, ...Array(8 - v.length).fill(0.5)] })
const seven = (...features: number[]) => Array.from({ length: 7 }, () => work(...features))
const base = seven()
test('Seven bilingual lessons have distinct invitations, short tabs and practical exercises', () => {
  for (const zh of [true, false]) {
    const course = base.map((_, i) => lessonCopy(i, zh))
    for (const key of Object.keys(course[0]) as (keyof (typeof course)[0])[]) {
      assert.equal(new Set(course.map((c) => c[key])).size, 7)
    }
    for (const c of course) {
      assert.ok(c.short.length <= (zh ? 4 : 12))
      assert.ok(!zh || (c.title.length >= 4 && c.title.length <= 8))
      assert.match(c.question, zh ? /^哪一张.*？$/ : /^Which.*\?$/)
      assert.doesNotMatch(c.pick, /评分|正确|correct|higher score/i)
      assert.doesNotMatch(c.tip, /\b[AB]\b|左图|右图/)
      assert.ok(Object.values(c).every((s) => s.length > 0))
    }
  }
  assert.throws(() => lessonCopy(7, false), RangeError)
  assert.throws(() => quizFeedback(all[0], all[1], -1, true), RangeError)
})

test('Both languages report the displayed gallery percentiles in quiz order, with the same key as the plan', () => {
  const plan = buildCamp(all, [], [], 'balance', 3)
  assert.equal(plan.length, 7)
  plan.forEach((lesson, i) => {
    const [a, b] = lesson.quiz.map((id) => byId[id])
    const x = Math.round(a.v[lesson.axis] * 100),
      y = Math.round(b.v[lesson.axis] * 100)
    const winner = answerIndex(lesson) === 0 ? 'A' : 'B'
    const en = quizFeedback(a, b, i, false),
      zh = quizFeedback(a, b, i, true)
    assert.ok(
      en.includes(
        x +
          ' for A and ' +
          y +
          ' for B. ' +
          winner +
          ' ranks ' +
          (lesson.high ? 'higher.' : 'lower.'),
      ),
    )
    assert.ok(zh.includes('第 ' + x + ' 百分位，B 位于第 ' + y + ' 百分位。' + winner + ' '))
    assert.ok(quizFeedback(b, a, i, false).includes((winner === 'A' ? 'B' : 'A') + ' ranks '))
  })
  assert.match(quizFeedback(work(0.1), work(0.104), 2, true), /都在图库第 10 百分位/)
  assert.match(quizFeedback(work(0), work(1), 2, false), /0 for A and 100 for B/)
})
test('A pair counts from a rounded ten-point gap, with at least five of seven required for a recurring trait', () => {
  const picked = [...seven(0.596).slice(0, 5), work(0.591), work(0.15)]
  assert.match(campReflection(picked, base, true).body, /5 次选了色彩更鲜明/)
  assert.match(
    campReflection(base, picked, false).body,
    /5 of 7 pairs, you chose more muted colors/,
  )
  picked[4] = work(0.59)
  assert.match(campReflection(picked, base, true).body, /最多出现 4 次/)
  assert.equal(campReflection(picked, base, false).title, 'Variety in your choices')
})
test('Tied traits receive equal mention. Tied images, no pairs and partial records cannot imply preferences', () => {
  const picks = seven(0.8, 0.2)
  const summary = campReflection(picks, base, true)
  assert.match(summary.body, /色彩更鲜明、色调更冷.*各出现了 7 次/)
  assert.match(campReflection(picks, base, false).body, /more vivid colors, cooler tones/)
  assert.match(campReflection(base, base, true).body, /最多出现 0 次/)
  assert.match(campReflection([], [], false).body, /0 choices/)
  assert.match(campReflection(picks, base.slice(0, 2), true).body, /已完成 2 组/)
  for (const zh of [true, false])
    assert.doesNotMatch(JSON.stringify(campReflection([], [], zh)), /NaN|undefined|Infinity/)
})
