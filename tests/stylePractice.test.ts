import assert from 'node:assert/strict'
import test from 'node:test'
import { all } from '../lib/gallery'
import { signals, visualAxes } from '../lib/insightSignals'
import { samplePhotos } from '../lib/photoShelf'
import { scoped } from '../lib/photoInsights'
import type { Visual } from '../lib/reference'
import catalogue from '../lib/reference-index.json'
import { suggestedAxis, practice, references } from '../lib/stylePractice'

const samples = samplePhotos((ids) => ids)
const group = signals(samples)
const excluded = samples.map((p) => p.id)
const visible = all.map((a) => a.id)
const library: Record<string, Visual> = catalogue
const measured = new Map(visible.map((id) => [id, visualAxes([library[id]])]))
const rank = (id: string) => measured.get(id)!
const score = (i: number, x: number) => ({
  ...group,
  axes: group.axes.map((_, j) => (j === i ? x : 50)),
})
const gray = { ...score(1, 16), palette: [{ hex: '#828282', share: 1, ids: ['local-private-id'] }] }

test('the public sample identifies one axis and gives three concrete, bilingual steps', () => {
  const i = suggestedAxis(group)
  assert.equal(i, 4)
  const zh = practice(group, i, true),
    en = practice(group, i, false)
  assert.equal(zh.title, '让光线左右呼应')
  assert.match(zh.why, /蓝灰.*明暗对称度.*第 38 百分位/)
  assert.deepEqual(
    zh.steps.map((s) => s.title),
    ['看一件作品', '拍两张照片', '回看与选择'],
  )
  assert.match(zh.steps[1].text, /一侧.*正中/)
  assert.match(en.why, /Blue gray.*38th percentile/)
  assert.doesNotMatch(JSON.stringify(en), /\p{Script=Han}/u)
  assert.doesNotMatch(JSON.stringify([zh, en]), /local-|https?:|上传|upload/i)
})

test('a baseline prioritizes the largest shift, then distance from the gallery midpoint', () => {
  const cooler = signals(scoped(samples, 'cooler', [], ''))
  const warmer = signals(scoped(samples, 'warmer', [], ''))
  assert.equal(suggestedAxis(warmer, cooler), 1)
  assert.equal(suggestedAxis(cooler, warmer), 1)
  assert.match(practice(warmer, 1, true).title, /冷/)
  assert.match(practice(cooler, 1, true).title, /暖/)
  assert.equal(suggestedAxis(group, group), suggestedAxis(group))
  assert.equal(suggestedAxis(group, signals([])), suggestedAxis(group))
  assert.equal(suggestedAxis(group, { ...group, axes: [50, 39, 15, 50, 38] }), 2)
  assert.equal(suggestedAxis(score(1, 50)), 2)
  for (let i = 0; i < 5; i++) {
    assert.equal(suggestedAxis(score(i, 0)), i)
    assert.equal(suggestedAxis(score(i, 100)), i)
  }
})

test('every axis has two ordered experiments and a middle variant with localized evidence', () => {
  for (const zh of [true, false]) {
    const unique = new Set<string>()
    for (let i = 0; i < 5; i++) {
      const low = practice(score(i, 40), i, zh),
        mid = practice(score(i, 50), i, zh),
        high = practice(score(i, 60), i, zh)
      assert.notEqual(low.steps[1].text, high.steps[1].text)
      assert.match(mid.why, zh ? /中点/ : /midpoint/)
      assert.equal(practice(score(i, 41), i, zh).title, mid.title)
      assert.equal(practice(score(i, 59), i, zh).title, mid.title)
      for (const [j, p] of [low, mid, high].entries()) {
        unique.add(p.title)
        assert.ok(p.why.includes(String(40 + 10 * j)))
        assert.equal(p.steps.length, 3)
        assert.ok(p.steps.every((s) => s.title.trim() && s.text.trim()))
      }
    }
    assert.equal(unique.size, 15)
  }
  for (const [n, ordinal] of [
    [1, '1st'],
    [11, '11th'],
    [12, '12th'],
    [13, '13th'],
    [22, '22nd'],
    [33, '33rd'],
    [100, '100th'],
  ] as const) {
    assert.ok(practice(score(0, n), 0, false).why.includes(ordinal + ' percentile'))
  }
})

test('neutral palettes avoid unsupported warmth inferences and never expose photo IDs', () => {
  assert.notEqual(suggestedAxis(gray), 1)
  assert.notEqual(suggestedAxis(gray, score(1, 99)), 1)
  assert.notEqual(suggestedAxis(score(1, 99), gray), 1)
  const plan = practice(gray, 1, true)
  assert.match(plan.why, /无彩色/)
  assert.doesNotMatch(JSON.stringify(plan), /local-private/)
})

test('directional references cross the midpoint and stay close on other traits', () => {
  for (let i = 0; i < 5; i++)
    for (const n of [0, 40, 60, 100]) {
      const target = score(i, n),
        ids = references(target, i, visible, excluded)
      assert.equal(new Set(ids).size, 3)
      const side = n < 50 ? 1 : -1
      const loss = (id: string) =>
        rank(id).reduce((sum, x, j) => sum + (x - (i === j ? 50 + 25 * side : 50)) ** 2, 0)
      for (const id of ids) {
        const value = rank(id)[i]
        assert.ok((value - n) * side >= 20)
        assert.ok((value - 50) * side >= 10)
        if (i === 1) assert.ok(side * library[id].raw[1] >= 0.015)
      }
      const eligible = visible.filter(
        (id) =>
          !excluded.includes('local-sample-' + id) &&
          (rank(id)[i] - 50) * side >= 10 &&
          (i !== 1 || side * library[id].raw[1] >= 0.015),
      )
      assert.equal(loss(ids[0]), Math.min(...eligible.map(loss)))
    }
})
test('balanced profiles bring in one reference from each side when both are visible', () => {
  for (let i = 0; i < 5; i++) {
    const target = score(i, 50)
    const [a, b] = references(target, i, visible, excluded)
    assert.ok((rank(a)[i] - 50) * (rank(b)[i] - 50) < 0)
    assert.deepEqual(references(target, i, [a], []), [a])
  }
})

test('work IDs are eligible, distinct and deterministic even with exclusions, ties and duplicates', () => {
  const before = structuredClone({ group, visible, excluded })
  const matches = references(group, 4, visible, excluded)
  const original = excluded.map((s) => s.replace('local-sample-', ''))
  assert.deepEqual(matches, references(group, 4, [...visible, ...visible].reverse(), original))
  assert.ok(matches.every((id) => !original.includes(id)))
  const [a, b, c] = matches
  assert.deepEqual(
    references(
      group,
      4,
      [...original, a, b, c, b, 'unknown', '__proto__', 'toString'],
      [...excluded, a, 'local-sample-' + c],
    ),
    [b],
  )
  assert.deepEqual(references(group, 4, [], []), [])
  assert.deepEqual(references(group, 4, visible, visible), [])
  assert.deepEqual(before, { group, visible, excluded })
})

test('invalid profiles and missing axes cannot fabricate measurements or gallery works', () => {
  for (const bad of [
    signals([]),
    { ...group, count: 0 },
    { ...group, axes: [50] },
    score(2, 101),
    score(1, NaN),
    { ...group, palette: [] },
    { ...gray, palette: [{ hex: '?', share: 1, ids: [] }] },
  ]) {
    assert.equal(suggestedAxis(bad), 2)
    assert.deepEqual(references(bad, 0, visible, []), [])
    assert.doesNotMatch(practice(bad, 0, false).why, /percentile|undefined|NaN/)
  }
  for (const axis of [-1, 5, 0.5, NaN, Infinity]) {
    assert.deepEqual(references(group, axis, visible, []), [])
    assert.deepEqual(practice(group, axis, true), practice(group, suggestedAxis(group), true))
  }
})
