import test from 'node:test'
import assert from 'node:assert/strict'
import { all } from '../lib/gallery'
import { emptyJournal, newRound } from '../lib/campJournal'
import { answerIndex } from '../lib/campPlan'
import { brief, grade, recommendPractice, type Attempt } from '../lib/practice'

const axes = [1, 2, 0, 3, 4, 1, 2]
const signs = [1, -1, 1, 1, -1, -1, 1]
function pair(day: number, level: number, movement: number, at = 1700000000000): Attempt {
  const before = [50, 50, 50, 50, 50]
  const after = before.slice()
  after[axes[day]] += signs[day] * movement
  return { day, level, before, after, at }
}

test('Seven bilingual briefs follow the shooting directions, including less symmetry on day five', () => {
  for (const zh of [true, false]) {
    const topics = axes.map((_, day) => brief(day, 1, zh))
    assert.equal(new Set(topics.map((t) => t.title)).size, 7)
    assert.deepEqual(
      topics.map((t) => t.axis),
      axes,
    )
    assert.deepEqual(
      topics.map((t) => t.sign),
      signs,
    )
    for (const [day, task] of topics.entries()) {
      assert.ok(task.instruction && task.tip && task.levelName)
      assert.equal(task.control, undefined)
      assert.match(task.goal, /8/)
      assert.match(task.goal, zh ? /百分位/ : /percentile/)
      assert.equal(brief(day, 2, zh).target, 15)
      assert.equal(brief(day, 2, zh).limit, undefined)
    }
  }
  assert.throws(() => brief(7, 1, true), RangeError)
  assert.throws(() => brief(3, 0, false), RangeError)
})

test('Signed delta stays after minus before even on descending tasks. The exact boundary passes', () => {
  for (const day of axes.keys())
    for (const level of [1, 2, 3]) {
      const target = level === 1 ? 8 : 15
      for (const movement of [-target, 0, target - 1, target, 30]) {
        const row = pair(day, level, movement)
        const en = grade(row, false)
        const zh = grade(row, true)
        assert.equal(en.delta, movement ? movement * signs[day] : 0)
        assert.equal(en.pass, movement >= target)
        assert.equal(
          en.progress,
          Math.floor((100 * Math.min(target, Math.max(0, movement))) / target),
        )
        assert.equal(zh.progress, en.progress)
        assert.equal(zh.pass, en.pass)
        assert.ok(en.why.includes('50 → ' + row.after[axes[day]]))
        assert.ok(zh.why.includes('50 → ' + row.after[axes[day]]))
        assert.notEqual(en.next, zh.next)
      }
    }
})

test('Level three caps progress if the second axis drifts in either direction', () => {
  for (const day of axes.keys()) {
    const { control, limit, goal } = brief(day, 3, true)
    assert.ok(control !== undefined && control !== axes[day])
    assert.equal(limit, 10)
    assert.match(goal, /15.*10/)
    for (const drift of [-11, -10, 10, 11]) {
      const row = pair(day, 3, 20)
      row.after[control] += drift
      const result = grade(row, true)
      assert.equal(result.pass, Math.abs(drift) <= 10)
      assert.equal(result.progress === 100, result.pass)
      assert.ok(result.why.includes('50 → ' + row.after[control]))
      assert.ok(grade({ ...row, level: 2 }, true).pass)
    }
  }
})

test('Impossible starting points get an achievable replacement range', () => {
  const warm = pair(0, 1, 0)
  warm.before[1] = 98
  assert.match(grade(warm, true).next, /92.*以下/)
  const dark = pair(1, 2, 0)
  dark.before[2] = 10
  assert.match(grade(dark, false).next, /15 or above/)
})

test('Newest first, even with tied timestamps. Latest success retires a miss and vice versa', () => {
  const journal = emptyJournal()
  assert.deepEqual(recommendPractice([], journal, true).levels, Array(7).fill(1))
  const rows = [pair(3, 2, 12), pair(6, 3, 0), pair(3, 1, 10), pair(6, 2, 20)]
  const failed = recommendPractice(rows, journal, true)
  assert.equal(failed.day, 6)
  assert.deepEqual(failed.levels, [1, 1, 1, 1, 1, 1, 2])
  const retry = recommendPractice([pair(6, 2, 15), ...rows], journal, false)
  assert.equal(retry.day, 3)
  assert.equal(retry.levels[6], 3)
  const done = recommendPractice([...rows].reverse(), journal, true)
  assert.equal(done.day, 0)
  assert.deepEqual(done.levels, [1, 1, 1, 2, 1, 1, 3])
})

test('Failed pairs precede open quiz misses, pending camp exercises and new topics', () => {
  const round = newRound(all, [], [], 'balance', 0)!
  const journal = emptyJournal()
  journal.runs.push(round)
  for (const day of [2, 5]) {
    const lesson = round.plan[day]
    const key = answerIndex(lesson)
    round.answers[day] = {
      pick: lesson.pick[0],
      answer: lesson.quiz[day === 5 ? 1 - key : key],
      date: '2026-12-20',
    }
  }
  assert.equal(recommendPractice([pair(6, 1, -5)], journal, true).day, 6)
  assert.equal(recommendPractice([], journal, true).day, 5)
  assert.equal(recommendPractice([pair(5, 1, 8)], journal, true).day, 2)
  round.answers[5].reviewed = true
  assert.equal(recommendPractice([], journal, true).day, 2)
  round.answers[5].practice = round.answers[2].practice = true
  assert.equal(recommendPractice([], journal, true).day, 0)
})

test('Completed sets advance the least trained topic and rotate after level three', () => {
  const rows = axes.map((_, day) => pair(day, 3, 20, 1700000000000 - day * 1000))
  const result = recommendPractice(rows, emptyJournal(), false)
  assert.equal(result.day, 6)
  assert.deepEqual(result.levels, Array(7).fill(3))
  rows[4].level = 1
  assert.equal(recommendPractice(rows, emptyJournal(), false).day, 4)
})
