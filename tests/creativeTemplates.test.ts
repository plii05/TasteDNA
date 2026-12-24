import assert from 'node:assert/strict'
import test from 'node:test'
import { contrast } from '../lib/brandEngine'
import { bodySerif, faces, titleSerif, type Kit } from '../lib/brandTypes'
import { designSeries, makeDesign, templates } from '../lib/creativeTemplates'
import { fileData, idsOf, notes, parseMood, pics, readFile } from '../lib/moodProject'
import { clippedNotes } from '../lib/moodRender'
import { size, type Mood } from '../lib/moodTypes'

// Exercise the renderer's own word wrapping without needing a DOM in node:test.
const measure = {
  save() {},
  restore() {},
  setTransform() {},
  font: '',
  measureText(this: { font: string }, text: string) {
    const em = Number(this.font.match(/([\d.]+)px/)?.[1])
    let width = 0
    for (const c of text)
      width += em * (c === ' ' ? 0.33 : /[a-z]/.test(c) ? 0.6 : /[A-Z]/.test(c) ? 0.73 : 1)
    return { width }
  },
} as unknown as CanvasRenderingContext2D

function assertPrintable(doc: Mood) {
  assert.deepEqual(parseMood(doc), doc)
  assert.deepEqual(readFile(fileData(doc)), doc)
  const { w, h } = size(doc.paper)
  const inset = Math.ceil(Math.min(w, h) * 0.02)
  const [title, subtitle] = notes(doc)
  assert.equal(title.key, 'headline')
  assert.equal(subtitle.key, 'subtitle')
  assert.ok((title.font * 320) / w >= 20, doc.title)
  assert.ok((subtitle.font * 320) / w >= 10, doc.title)
  assert.deepEqual(clippedNotes(measure, doc), [], doc.title)
  for (const n of notes(doc)) {
    assert.ok(Math.min(n.x, n.y, w - n.x - n.w, h - n.y - n.h) >= inset)
    assert.ok(contrast(n.color, doc.bg) >= 4.5)
  }
  assert.ok(pics(doc).reduce((total, p) => total + p.w * p.h, 0) > w * h * 0.4)
  assert.equal(doc.layers.filter((l) => l.kind === 'palette').length, 1)
  assert.equal(doc.swatches?.length, 5)
  for (const [i, a] of doc.layers.entries()) {
    assert.equal(a.locked, false)
    for (const b of doc.layers.slice(i + 1)) {
      assert.ok(
        a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
        doc.title + ' ' + a.key + ' ' + b.key,
      )
    }
  }
}

test('nine bilingual templates use distinct photographs and native editable layers, even with missing photos', () => {
  assert.equal(new Set(templates.map((t) => t.id)).size, 9)
  const ids = templates.flatMap((t) => t.ids)
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(
    templates.map((t) => t.kind),
    Array(3).fill(['poster', 'social', 'magazine']).flat(),
  )
  for (const template of templates) {
    assert.ok(template.ids.length >= 1 && template.ids.length <= 4)
    for (let i = 0; i < template.ids.length; i++)
      for (const zh of [true, false]) {
        const ids = template.ids.slice(i)
        const doc = makeDesign(template, { ids, zh })
        assert.deepEqual(idsOf(doc), ids)
        assert.deepEqual(
          notes(doc).map((l) => l.text),
          [template.title[zh ? 0 : 1], template.subtitle[zh ? 0 : 1]],
        )
        assert.equal(
          doc.paper,
          { poster: 'portrait', social: 'square', magazine: 'landscape' }[template.kind],
        )
        assertPrintable(doc)
      }
  }
})

test('brand applications copy their palette and use readable aligned type, including low-contrast kits', () => {
  for (const face of faces)
    for (const align of ['left', 'center'] as const)
      for (const bg of ['#25252e', '#fbf8ff']) {
        const kit: Kit = {
          face,
          align,
          space: 'regular',
          composition: 'gallery',
          name: 'Studio',
          colors: [bg, bg, bg, '#5F675D', '#EEDFDE'],
        }
        for (const t of templates) {
          const doc = makeDesign(t, { ids: t.ids, zh: true, kit })
          assert.equal(doc.bg, bg)
          assert.deepEqual(doc.swatches, kit.colors)
          assert.notEqual(doc.swatches, kit.colors)
          assert.deepEqual(
            notes(doc).map((l) => l.serif),
            [titleSerif(kit), bodySerif(kit)],
          )
          assert.ok(notes(doc).every((l) => l.align === kit.align))
          assertPrintable(doc)
        }
      }
})

test('series preserve template order and share or rotate the first unique available image without borrowing samples', () => {
  const chosen = [templates[5], templates[3], templates[0], templates[8]]
  const ids = ['unknown', 'p25024', 'p25024', 'p11870', 'a24439']
  const valid = ['p25024', 'p11870', 'a24439']
  for (const rotate of [true, false]) {
    const docs = designSeries({
      selected: chosen,
      ids,
      zh: false,
      title: 'Field Notes',
      subtitle: '窗边一日',
      rotate,
    })
    assert.equal(docs.length, chosen.length)
    for (const [i, doc] of docs.entries()) {
      const start = rotate ? i % valid.length : 0
      assert.deepEqual(
        idsOf(doc),
        [...valid.slice(start), ...valid.slice(0, start)].slice(0, chosen[i].ids.length),
      )
      assert.deepEqual(
        notes(doc).map((l) => l.text),
        ['Field Notes', '窗边一日'],
      )
      assert.deepEqual(readFile(fileData(doc)), doc)
    }
  }
  assert.throws(() => makeDesign(templates[0], { ids: [], zh: true }))
  assert.throws(() =>
    designSeries({ selected: chosen, ids: ['toString', 'missing'], rotate: true, zh: true }),
  )
  assert.deepEqual(designSeries({ selected: [], ids, zh: true, rotate: true }), [])
})

test('custom text respects Mood limits without a split surrogate pair and empty subtitles stay editable', () => {
  const t = templates[0]
  const long = makeDesign(t, {
    ids: t.ids,
    zh: true,
    title: '山'.repeat(51) + '🎨',
    subtitle: 'S'.repeat(239) + '🎨',
  })
  assert.equal(long.title, '山'.repeat(51))
  assert.equal(notes(long)[1].text, 'S'.repeat(239))
  assert.deepEqual(readFile(fileData(long)), long)
  assert.ok(notes(long)[0].font < notes(makeDesign(t, { ids: t.ids, zh: true }))[0].font)
  const noCaption = makeDesign(t, { ids: t.ids, zh: true, subtitle: '' })
  assert.equal(notes(noCaption)[1].text, '')
})
