import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, stylePrototypes, style, profileWords, path } from '../lib/gallery'
import {
  persona,
  closestStyles,
  distinguishingTrait,
  personaEvidence,
  traitContrast,
} from '../lib/persona'
require.extensions['.css'] = () => {}
const { default: Persona } = require('../app/Persona') as typeof import('../app/Persona')

test('persona and poster match the original style vocabulary for all twelve prototypes and the entire gallery', () => {
  for (const zh of [true, false]) {
    for (const v of [
      ...stylePrototypes.map(([, , raw]) => raw.map((x) => x / 10)),
      ...all.map((a) => a.v),
    ]) {
      const before = v.slice()
      const { title, subtitle, words } = persona(v, zh)
      const list = closestStyles(v, zh)
      assert.equal(title, style(v)[zh ? 1 : 0])
      assert.ok(subtitle && subtitle.length <= (zh ? 22 : 64))
      assert.deepEqual(words, profileWords(v, zh))
      assert.deepEqual(v, before)
      assert.equal(new Set(list.map((s) => s.name)).size, 3)
      assert.ok(list[0].error <= list[1].error && list[1].error <= list[2].error)
    }
  }
})

test('the highlighted axis accounts for the largest gain vs the competing style, retaining original order for ties', () => {
  const primary = [0.6, 0.4, 0.1, 0.4, 0.6, 0.4, 0.4, 0.4]
  const other = [0.6, 0.6, 0.8, 0.5, 0.5, 0.4, 0.5, 0.3]
  assert.equal(distinguishingTrait(primary, primary, other), 2)
  assert.equal(distinguishingTrait(primary, primary, primary), 0)
})
test('evidence takes the endpoints only from visible picks, excludes duplicate and visually tied scores', () => {
  const picks = [all[8], all[11], all[18], all[11], all[31]]
  const before = picks.slice()
  for (let axis = 0; axis < 8; axis++) {
    const { count, examples } = personaEvidence(picks, axis)
    assert.equal(count, 4)
    const values = picks.map((a) => a.v[axis])
    assert.equal(examples[0].v[axis], Math.min(...values))
    if (examples.length > 1) assert.equal(examples[1].v[axis], Math.max(...values))
    assert.ok(examples.every((a) => picks.includes(a)))
  }
  assert.deepEqual(before, picks)
  assert.deepEqual(personaEvidence([], 1), { count: 0, examples: [] })
  assert.deepEqual(personaEvidence([all[0], all[0]], 0).examples, [all[0]])
  const a = { ...all[0], v: [0.3002] },
    b = { ...all[1], v: [0.301] }
  assert.deepEqual(personaEvidence([a, b], 0).examples, [a])
})
test('the comparison exposes all eight traits, three styles and the available evidence, with low-signal and empty states in both languages', () => {
  for (const zh of [true, false]) {
    const noop = () => {}
    const target = Array(8).fill(0.5)
    const render = (positive: typeof all) =>
      renderToStaticMarkup(
        createElement(Persona, { zh, target, positive, open: noop, poster: noop, tune: noop }),
      )
    const zero = render([])
    assert.ok(!zero.includes('<img'))
    assert.ok(zero.includes(zh ? '目前选图较少' : 'This first impression'))
    assert.equal((zero.match(/aria-pressed=/g) ?? []).length, 11)
    assert.equal((zero.match(/aria-pressed="true"/g) ?? []).length, 2)
    assert.ok(render([all[8]]).includes(path(all[8])))
    const even = render(all.slice(0, 5))
    assert.ok(even.includes(zh ? '接近中间值' : 'close to the middle'))
    assert.ok(even.includes(zh ? '制作主风格海报' : 'Main style poster'))
    assert.ok(!even.includes(path(all[8])))
  }
})

test('relative explanations change direction with the comparison and stay cautious near ties', () => {
  assert.match(traitContrast(1, 61, 80, 'Test', false), /cooler/)
  assert.match(traitContrast(1, 36, 20, 'Test', true), /更暖/)
  assert.match(traitContrast(0, 64, 60, 'Test', true), /很接近/)
})
