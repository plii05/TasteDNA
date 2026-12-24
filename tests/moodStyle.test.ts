import test from 'node:test'
import assert from 'node:assert/strict'
import { moodStyle, contrastInk } from '../lib/moodStyle'
import { byId, all } from '../lib/gallery'
import { eligible } from '../lib/recipes'
import { boardColors } from '../lib/poster'

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return r * 0.2126 + g * 0.7152 + b * 0.0722
}

test('mood palette contains only actual works’ colors; paper and ink preserve readable contrast', () => {
  for (const a of all) {
    const { colors, background, ink, tags } = moodStyle([a], [], true)
    assert.deepEqual(colors, boardColors([a]))
    assert.deepEqual(new Set(colors), new Set(a.palette))
    assert.ok(tags.length >= 2 && tags.length <= 3)
    assert.ok((luminance(background) + 0.05) / (luminance(ink) + 0.05) >= 4.5)
  }
  assert.equal(contrastInk('#fff'), '#000000')
  assert.equal(contrastInk('080919'), '#ffffff')
})

test('suggestions stay within the supplied visible pool and ignore repeated layers, selected works and duplicate candidates', () => {
  const source = [byId.p4572, byId.a14802]
  const recommendations = moodStyle(source, all, true)
  assert.equal(recommendations.suggestions.length, 8)
  const hidden = recommendations.suggestions[0]
  const allowed = eligible(all, [hidden.id], ['natural-light'])
  const limited = moodStyle(source, allowed.concat(allowed), true)
  assert.equal(new Set(limited.suggestions.map((a) => a.id)).size, 8)
  assert.ok(
    limited.suggestions.every((a) => allowed.includes(a) && !source.includes(a) && a !== hidden),
  )
  assert.deepEqual(moodStyle([source[1], ...source], allowed, true), limited)
  assert.deepEqual(moodStyle(source, [...source, hidden, hidden], true).suggestions, [hidden])
  assert.deepEqual(moodStyle(source, source, true).suggestions, [])
})

test('visible results, layout palette and style cues depend on the actual board, not language', () => {
  const cool = [byId.p4572, byId.a14802],
    warm = [byId.f3992, byId.p10467, byId.f23676]
  const zh = moodStyle(cool, all, true)
  const en = moodStyle(cool, all, false)
  const other = moodStyle(warm, all, false)
  assert.ok(zh.tags.includes('冷色') && en.tags.includes('Cool'))
  assert.ok(other.tags.includes('Warm'))
  assert.deepEqual(zh.suggestions, en.suggestions)
  assert.notDeepEqual(zh.suggestions, other.suggestions)
  assert.deepEqual(zh.colors, en.colors)
  assert.ok(zh.colors.every((c) => cool.some((a) => a.palette.includes(c))))
  assert.notEqual(other.background, en.background)
  assert.ok(zh.suggestions.slice(0, 3).some((a) => a.v[1] < 0.2))
})

test('an empty moodboard has no fabricated swatches or tags, even when the visible list is empty', () => {
  for (const pool of [[], all.slice(2, 4)]) {
    const s = moodStyle([], pool, false)
    assert.deepEqual(s.suggestions, pool)
    assert.deepEqual(s.colors, [])
    assert.deepEqual(s.tags, [])
  }
})
