import assert from 'node:assert/strict'
import test from 'node:test'
import { all } from '../lib/gallery'
import {
  blankDoc,
  fromSeries,
  newNote,
  notes,
  parseMood,
  pics,
  reflow,
  fileData,
  readFile,
} from '../lib/moodProject'
import type { Mood } from '../lib/moodTypes'
import { singleMix, sources, type Trio } from '../lib/variantTypes'
import { describeVariation, mixDesign } from '../lib/variantMix'

function collection(): Trio {
  const docs: Trio = [
    fromSeries(0, all, true),
    reflow(fromSeries(1, all, true), 'grid', 'portrait'),
    reflow(fromSeries(2, all, true), 'collage', 'square'),
  ]
  for (const i of sources) {
    const d = docs[i]
    d.bg = ['#badbed', '#050310', '#edcdb8'][i]
    for (const p of pics(d)) {
      p.fx = 0.3 * i
      p.fy = 1 - 0.2 * i
      p.zoom = 1 + 0.5 * i
    }
    for (const n of notes(d)) {
      n.bold = i === 2
      n.serif = i === 0
      n.align = i === 0 ? 'left' : i === 1 ? 'center' : 'right'
      n.font += i
      n.color = ['#122030', '#f7f7fe', '#400c01'][i]
    }
  }
  return docs
}
function frames(d: Mood) {
  return d.layers.map(({ key, kind, x, y, w, h, locked }) => ({ key, kind, x, y, w, h, locked }))
}
function contents(d: Mood) {
  return pics(d).map(({ id, fx, fy, zoom }) => ({ id, fx, fy, zoom }))
}
function styles(d: Mood) {
  return notes(d).map(({ key, text, font, align, bold, serif }) => ({
    key,
    text,
    font,
    align,
    bold,
    serif,
  }))
}
test('all 81 mixes preserve the requested frames, image crops, text roles, colors and project format', () => {
  const trio = collection(),
    original = structuredClone(trio)
  const palettes = trio.map((doc) => describeVariation(doc, true).palette)
  for (const images of sources)
    for (const layout of sources)
      for (const colors of sources)
        for (const type of sources) {
          const output = mixDesign(trio, { images, layout, colors, type })
          assert.equal(output.title, trio[type].title)
          assert.equal(output.bg, trio[colors].bg)
          assert.equal(output.paper, trio[layout].paper)
          assert.equal(output.layout, trio[layout].layout)
          assert.deepEqual(frames(output), frames(trio[layout]))
          assert.deepEqual(contents(output), contents(trio[images]))
          assert.deepEqual(styles(output), styles(trio[type]))
          assert.deepEqual(
            notes(output).map((n) => n.color),
            notes(trio[colors]).map((n) => n.color),
          )
          assert.deepEqual(describeVariation(output, false).palette, palettes[colors])
          assert.deepEqual(output.swatches, colors === images ? undefined : palettes[colors])
          assert.deepEqual(readFile(fileData(output)), output)
        }
  assert.deepEqual(original, trio)
})
test('selecting one variant returns an equivalent, independent draft, including a borrowed color strip', () => {
  const trio = collection()
  trio[1].swatches = describeVariation(trio[0], true).palette
  for (const i of sources) {
    const d = mixDesign(trio, singleMix(i))
    assert.deepEqual(d, trio[i])
    assert.notEqual(d.layers, trio[i].layers)
    d.layers[0].w = 27
    assert.notEqual(d.layers[0].w, trio[i].layers[0].w)
    if (d.swatches) assert.notEqual(d.swatches, trio[i].swatches)
  }
  const mixed = mixDesign(trio, { ...singleMix(2), colors: 1 })
  assert.deepEqual(mixed.swatches, trio[1].swatches)
  assert.notEqual(mixed.swatches, trio[1].swatches)
})
test('layer order changes do not swap heading, subtitle or annotation fields', () => {
  const trio = collection()
  trio.forEach((d, i) => d.layers.push(newNote('memo ' + i, 'custom', '#ff8833')))
  trio[1].layers.reverse()
  notes(trio[2]).find((n) => n.key === 'subtitle')!.color = '#3399ee'
  const mixed = mixDesign(trio, { ...singleMix(0), layout: 1, colors: 2 })
  assert.deepEqual(frames(mixed), frames(trio[1]))
  assert.deepEqual(
    notes(mixed).map((n) => n.text),
    ['memo 0', notes(trio[0])[1].text, notes(trio[0])[0].text],
  )
  assert.deepEqual(
    notes(mixed).map((n) => n.color),
    ['#ff8833', '#3399ee', '#400c01'],
  )
  const repeated = mixDesign([trio[0], trio[0], trio[0]], { ...singleMix(0), colors: 1 })
  assert.ok(!Object.hasOwn(repeated, 'swatches'))
})
test('bad indices, locked drafts, missing roles and inconsistent image or strip counts are rejected', () => {
  const incorrect = { ...singleMix(0), images: 9 } as unknown as ReturnType<typeof singleMix>
  assert.throws(() => mixDesign(collection(), incorrect))
  for (const alter of [
    (d: Mood) => {
      d.layers[0].locked = true
    },
    (d: Mood) => {
      d.layers.splice(0, 1)
    },
    (d: Mood) => {
      notes(d)[1].key = 'unexpected'
    },
    (d: Mood) => {
      d.layers = d.layers.filter((l) => l.kind !== 'palette')
    },
    (d: Mood) => {
      pics(d)[0].id = 'unknown'
    },
    (d: Mood) => {
      d.bg = 'transparent'
    },
  ]) {
    const trio = collection()
    alter(trio[1])
    const before = structuredClone(trio)
    assert.throws(() => mixDesign(trio, { images: 0, layout: 1, colors: 2, type: 2 }))
    assert.deepEqual(before, trio)
  }
})
test('comparison metadata describes actual image size, headline and ink and supports an empty board', () => {
  const trio = collection()
  const meta = describeVariation(trio[1], true)
  const area = Math.max(...pics(trio[1]).map((p) => p.w * p.h))
  assert.ok(
    meta.layout.includes('网格') &&
      meta.layout.includes(Math.round((100 * area) / (1200 * 900)) + '%'),
  )
  assert.ok(meta.type.includes('无衬线') && meta.type.includes('居中'))
  assert.ok(meta.colors.includes('浅色字'))
  assert.equal(meta.palette.length, 5)
  assert.ok(meta.images.includes('5 张') && meta.tags.length > 0)
  assert.ok(describeVariation(trio[2], false).type.includes('Bold Sans'))
  assert.deepEqual(
    describeVariation(trio[0], true).palette,
    describeVariation(trio[0], false).palette,
  )
  const none = blankDoc(true)
  assert.deepEqual(describeVariation(none, false).palette, [])
  assert.equal(describeVariation(none, false).type, 'No text')
  assert.deepEqual(parseMood(mixDesign([none, none, none], singleMix(1))), none)
})
