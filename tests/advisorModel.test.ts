import test from 'node:test'
import assert from 'node:assert/strict'
import { estimateStyle, stylePairs, styleSignal, visionFeatures } from '../lib/advisorModel'
import weights from '../lib/advisorWeights.json'
import index from '../lib/reference-index.json'
import { measure, side, type Visual } from '../lib/reference'

test('Local style model has finite weights for every gallery feature and direction', () => {
  assert.equal(weights.size, Object.keys(index).length)
  assert.equal(weights.rows.length, stylePairs.length)
  assert.ok(weights.spread.every((n) => n > 0 && Number.isFinite(n)))
  for (const row of [weights.center, weights.spread, ...weights.rows]) {
    assert.equal(row.length, 25)
    assert.ok(row.every(Number.isFinite))
  }
  const outputs = new Set<string>()
  for (const v of Object.values(index)) {
    const x = visionFeatures(v)
    assert.equal(x.length, 25)
    assert.ok(x.every(Number.isFinite))
    const a = estimateStyle(v, true)
    const b = estimateStyle(v, false)
    assert.equal(a.tag, b.tag)
    assert.notEqual(a.title, b.title)
    assert.notEqual(a.detail, b.detail)
    assert.match(a.method, /608.+CLIP/)
    assert.ok(b.method.includes('CLIP') && b.method.includes('608'))
    outputs.add(a.tag ?? 'uncertain')
  }
  assert.deepEqual(outputs, new Set([...stylePairs.flat(), 'uncertain']))
})

test('The same pixels keep the same cue across labels and round trips', () => {
  const v = index.f3992
  const a = estimateStyle(v, true)
  assert.equal(a.tag, 'saturated')
  assert.deepEqual(
    estimateStyle({ ...structuredClone(v), palette: [...v.palette].reverse() }, true),
    a,
  )
  assert.deepEqual(estimateStyle({ ...v, label: 'Unrelated', id: 'other' } as Visual, true), a)
})

test('Uniform, weak, extreme and malformed images fall back to observation rather than a label', () => {
  const v = index.f3992
  const solid = new Uint8Array(side * side * 4).fill(128)
  for (let i = 3; i < solid.length; i += 4) solid[i] = 255
  for (const value of [
    measure(solid),
    index.f4419,
    { ...v, raw: [0.9, 0.6, 0.5, 0.8, 0.5] },
    { ...v, layout: [Infinity, ...v.layout.slice(1)] },
    { ...v, palette: [] },
    { ...v, palette: [{ hex: '#bad', weight: 1 }] },
    { ...v, raw: [NaN, ...v.raw.slice(1)] },
  ]) {
    assert.equal(estimateStyle(value, true).tag, undefined)
  }
  assert.equal(
    styleSignal(v, { ...weights, rows: weights.rows.map((row) => row.map(() => 0)) }),
    undefined,
  )
})

test('Color and texture directions remain consistent with measured pixel constraints', () => {
  for (const v of Object.values(index)) {
    const tag = styleSignal(v)?.tag
    if (tag === 'pastel') assert.ok(v.raw[0] >= 0.06 && v.raw[0] <= 0.42 && v.raw[2] >= 0.4)
    if (tag === 'saturated') assert.ok(v.raw[0] >= 0.28)
    if (tag === 'textured') assert.ok(v.raw[3] >= 0.035)
    if (tag === 'soft-focus') assert.ok(v.raw[3] <= 0.065)
  }
})
