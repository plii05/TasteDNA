import assert from 'node:assert/strict'
import test from 'node:test'
import { contrast } from '../lib/brandEngine'
import { brandMood } from '../lib/brandStore'
import type { Kit } from '../lib/brandTypes'
import { auditDesign, repairDesign } from '../lib/creativeAudit'
import { all } from '../lib/gallery'
import { blankDoc, newNote, newPicture, notes, parseMood, strip } from '../lib/moodProject'
import { clippedNotes } from '../lib/moodRender'
import type { Layer, Mood } from '../lib/moodTypes'

// Deterministic square glyphs let the production line wrapper run in Node.
function context() {
  const stack: string[] = []
  const ctx = {
    font: '12px sans-serif',
    save() {
      stack.push(this.font)
    },
    restore() {
      this.font = stack.pop()!
    },
    setTransform() {},
    measureText(s: string) {
      return { width: Array.from(s).length * Number(this.font.match(/([\d.]+)px/)![1]) }
    },
  }
  return ctx as unknown as CanvasRenderingContext2D
}

const kit: Kit = {
  name: 'Ink',
  colors: ['#ffffff', '#123456', '#abcabc', '#ddeef0', '#eeffee'],
  space: 'regular',
  face: 'book',
  composition: 'frame',
  align: 'center',
}
const board = (...layers: Layer[]): Mood => ({ ...blankDoc(true), layers })
const picture = { ...newPicture(all[0].id, 'pic'), x: 700, y: 200 }
const title = { ...newNote('青山', 'headline', '#111111'), x: 100, y: 100, w: 300, h: 60, font: 30 }
const crowded = { ...title, text: '半山烟雨半山晴', color: '#777777', w: 90, h: 48 }

test('fits real lines and restores contrast without touching text, coordinates or input', () => {
  const ctx = context()
  const doc = board(crowded, picture)
  const before = structuredClone(doc)
  const findings = auditDesign(doc, true, kit, ctx)
  assert.deepEqual(
    findings.filter((f) => f.fixable).map((f) => f.code),
    ['overflow', 'contrast'],
  )
  assert.deepEqual(clippedNotes(ctx, doc), ['headline'])
  const result = repairDesign(doc, kit, ctx)
  assert.deepEqual(doc, before)
  assert.deepEqual(notes(result), [{ ...crowded, font: 20, color: kit.colors[1] }])
  assert.deepEqual(clippedNotes(ctx, result), [])
  assert.ok(parseMood(result))
  assert.equal(repairDesign(result, kit, ctx), result)
  assert.ok(!auditDesign(result, true, kit, ctx).some((f) => f.fixable))
  assert.equal(ctx.font, '12px sans-serif')
})

test('locked notes and text that cannot fit at 12px stay unchanged', () => {
  const locked = { ...crowded, locked: true }
  const long = { ...crowded, text: '字'.repeat(150), key: 'long', x: 400, color: '#222222' }
  const doc = board(locked, long, picture)
  const findings = auditDesign(doc, false, undefined, context())
  assert.equal(findings.filter((f) => f.code === 'overflow').length, 2)
  assert.ok(findings.some((f) => f.detail.includes('Locked')))
  assert.ok(!findings.some((f) => f.fixable))
  assert.equal(repairDesign(doc, undefined, context()), doc)
})

test('checks 4.5 on paper, even without a canvas, and uses a legible fallback for dark paper', () => {
  const ok = board({ ...title, color: '#767676' }, picture)
  assert.deepEqual(auditDesign(ok, true), [])
  const doc = { ...board({ ...title, color: '#222222' }, picture), bg: '#000000' }
  assert.ok(auditDesign(doc, true, kit).some((f) => f.code === 'contrast' && f.fixable))
  const [fixed] = notes(repairDesign(doc, kit))
  assert.ok(contrast(fixed.color, doc.bg) >= 4.5)
  const manual = board({ ...title, text: '一\n二\n三' })
  assert.ok(auditDesign(manual, true).some((f) => f.code === 'overflow' && !f.fixable))
})

test('checks actual lines, alignment and stacking, not empty frame space or image pixels', () => {
  const ctx = context()
  const white = { ...title, color: '#ffffff' }
  const overlapping = { ...picture, x: 150, y: 100 }
  const above = board(white, overlapping)
  const below = board(overlapping, white)
  assert.deepEqual(
    auditDesign(above, false, undefined, ctx).map((f) => f.code),
    ['covered'],
  )
  assert.deepEqual(
    auditDesign(below, false, undefined, ctx).map((f) => f.code),
    ['image-background'],
  )
  assert.equal(repairDesign(below, undefined, ctx), below)
  const adjacent = { ...overlapping, x: 160 }
  assert.deepEqual(auditDesign(board(title, adjacent), true, undefined, ctx), [])
  const right = board({ ...title, align: 'right' }, adjacent)
  assert.ok(auditDesign(right, true, undefined, ctx).some((f) => f.code === 'covered'))
})

test('identifies overlapping notes once and reports the relevant layer in both languages', () => {
  const doc = board(title, { ...title, key: 'subtitle', x: 159 }, picture)
  for (const zh of [true, false]) {
    const issues = auditDesign(doc, zh, undefined, context())
    assert.equal(issues.length, 1)
    assert.equal(issues[0].code, 'overlap')
    assert.equal(issues[0].layer, 'headline')
    assert.ok(issues[0].detail.includes(zh ? '副标题' : 'Subtitle'))
  }
})

test('flags text against the edge and thin image gaps but allows full bleed and collage', () => {
  const full = { ...picture, x: 0, y: 0, w: 1200, h: 900 }
  const gap = { ...picture, x: 3 }
  const doc = board({ ...title, x: 0 }, gap)
  assert.deepEqual(
    auditDesign(doc, true, undefined, context()).map((f) => f.layer),
    ['headline', 'pic'],
  )
  assert.deepEqual(auditDesign(board(full), true), [])
  assert.deepEqual(
    auditDesign(
      { ...board(full, { ...gap, key: 'more', id: all[1].id }), layout: 'collage' },
      true,
    ),
    [],
  )
})

test('detects missing sources and brand drift without automatically changing the design', () => {
  const doc = board(title, picture, { ...strip(), y: 700 })
  const findings = auditDesign(doc, true, kit)
  assert.deepEqual(
    findings.map((f) => f.code),
    ['brand-colors', 'brand-title'],
  )
  assert.equal(repairDesign(doc, kit), doc)
  const branded = brandMood(doc, kit)
  assert.deepEqual(auditDesign(branded, true, kit), [])
  assert.deepEqual(auditDesign({ ...branded, bg: '#FFFFFF' }, true, kit), [])
  assert.equal(auditDesign(board(), true)[0].code, 'missing-image')
  assert.equal(auditDesign(board({ ...picture, id: 'unknown' }), true)[0].level, 'warning')
})

test('checks contrast again when wrapping moves the visible text off a picture', () => {
  const ctx = context()
  const doc = board({ ...picture, x: 181, y: 80 }, crowded)
  assert.ok(auditDesign(doc, true, undefined, ctx).some((f) => f.code === 'image-background'))
  const result = repairDesign(doc, undefined, ctx)
  assert.deepEqual(auditDesign(result, true, undefined, ctx), [])
  assert.equal(repairDesign(result, undefined, ctx), result)
})

test('avoids a new collision caused by reflow', () => {
  const ctx = context()
  const obstacle = { ...picture, x: 100, y: 76, h: 30 }
  const doc = board({ ...crowded, color: '#111111' }, obstacle)
  const issues = auditDesign(doc, true, undefined, ctx)
  assert.deepEqual(
    issues.map((f) => [f.code, f.fixable]),
    [['overflow', false]],
  )
  assert.equal(repairDesign(doc, undefined, ctx), doc)
})
