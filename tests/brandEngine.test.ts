import test from 'node:test'
import assert from 'node:assert/strict'
import { all, byId } from '../lib/gallery'
import { suggestKit, contrast, readable } from '../lib/brandEngine'
import { margin } from '../lib/brandTypes'

type Input = Parameters<typeof suggestKit>[0]
const run = (opts: Partial<Input> = {}) =>
  suggestKit({ pool: all, positive: [], zh: true, round: 0, ...opts })
function checkColors(colors: string[]) {
  assert.equal(colors.length, 5)
  assert.equal(new Set(colors).size, 5)
  for (const code of colors) assert.match(code, /^#[a-f0-9]{6}$/)
  assert.ok(contrast(colors[1], colors[0]) >= 4.5)
  assert.ok(contrast(colors[2], colors[0]) >= 4.5)
}

test('Four starter editions are reusable, explicitly labeled samples in both languages', () => {
  const covers = new Set()
  for (let round = 0; round < 4; round++) {
    const a = run({ round }),
      b = run({ round, zh: false })
    assert.equal(a.personal, false)
    assert.equal(a.ids.length, 4)
    assert.equal(new Set(a.ids).size, 4)
    assert.ok(a.ids.every((id) => !!byId[id]))
    covers.add(a.ids[0])
    assert.deepEqual(a.ids, b.ids)
    assert.deepEqual(a.kit.colors, b.kit.colors)
    checkColors(a.kit.colors)
    assert.equal(a.reasons.length, 4)
    assert.match(a.reasons[0], /示例/)
    assert.match(b.reasons[0], /sample/)
    assert.match(b.reasons[3], new RegExp(margin(b.kit) + '%'))
    assert.notEqual(a.kit.name, b.kit.name)
  }
  assert.equal(covers.size, 4)
  const first = run()
  first.kit.colors[1] = '#ffffff'
  assert.notEqual(run().kit.colors[1], first.kit.colors[1])
})

test('Profile changes alter palette, type, composition and lead image without affecting the input', () => {
  const cold = [0.14, 0.1, 0.05, 0.2, 0.9, 0.1, 0.2, 0.15]
  const warm = [0.75, 0.8, 0.9, 0.86, 0.1, 0.95, 0.7, 0.9]
  const a = run({ target: cold }),
    b = run({ target: warm })
  assert.equal(a.personal, true)
  assert.equal(b.personal, true)
  assert.notEqual(a.kit.face, b.kit.face)
  assert.notEqual(a.kit.space, b.kit.space)
  assert.notEqual(a.kit.composition, b.kit.composition)
  assert.notEqual(a.kit.align, b.kit.align)
  assert.notDeepEqual(a.kit.colors, b.kit.colors)
  assert.notEqual(a.ids[0], b.ids[0])
  assert.deepEqual(a, run({ target: cold }))
  assert.ok(a.reasons[0].includes('八项'))
  assert.equal(run({ positive: [byId.n61175] }).ids[0], 'n61175')
  assert.equal(run({ target: [NaN] }).personal, false)
  checkColors(a.kit.colors)
  checkColors(b.kit.colors)
})

test('References override the profile, exclude hidden works and preserve explicit order', () => {
  const pool = all.filter((a) => a.id !== 'n61030')
  const reference = ['n61030', 'a11965', 'a11965', 'n61175', 'missing']
  const a = run({ pool, reference, positive: [byId.n61030], target: Array(8).fill(0.05) })
  assert.deepEqual(a, run({ pool, reference: ['a11965', 'n61175'] }))
  assert.equal(a.personal, false)
  assert.deepEqual(a.ids.slice(0, 2), ['a11965', 'n61175'])
  assert.equal(new Set(a.ids).size, 4)
  assert.ok(!a.ids.includes('n61030'))
  const b = run({ pool, reference: a.ids, round: 1 })
  assert.deepEqual(a.ids, b.ids)
  assert.notDeepEqual(run({ pool, reference: a.ids }).kit, b.kit)
  const short = run({ pool: [byId.n61175, byId.n61175], reference })
  assert.deepEqual(short.ids, ['n61175'])
  const empty = run({ pool: [], reference, positive: [byId.n61030], target: Array(8).fill(0.9) })
  assert.deepEqual(empty.ids, [])
  assert.equal(empty.personal, false)
  assert.deepEqual(empty, run({ pool: [] }))
  assert.equal(run({ pool, positive: [byId.n61030] }).personal, false)
})

test('Each reference yields readable title and subtitle colors, including grayscale source palettes', () => {
  for (const a of all) {
    const layouts = new Set()
    for (let round = 0; round < 3; round++) {
      const r = run({ pool: [a], reference: [a.id], round })
      checkColors(r.kit.colors)
      assert.ok(r.kit.name.length <= 40)
      assert.deepEqual(r.ids, [a.id])
      layouts.add(r.kit.composition)
    }
    assert.equal(layouts.size, 3)
  }
})

test('Contrast uses linear light and the 4.5 boundary without rounding', () => {
  assert.equal(contrast('#000', '#fff'), 21)
  assert.equal(contrast('#abcdef', '#abcdef'), 1)
  assert.equal(contrast('invalid', '#fff'), 0)
  assert.equal(readable('#008', '#fff'), '#000088')
  assert.equal(readable('#767676', '#fff'), '#767676')
  assert.equal(readable('#777', '#fff'), '#000000')
  assert.equal(readable('#333', '#222'), '#ffffff')
  for (let n = 0; n < 256; n++) {
    const gray = '#' + n.toString(16).padStart(2, '0').repeat(3)
    assert.ok(contrast(readable(gray, gray), gray) >= 4.5)
  }
})
