import test from 'node:test'
import assert from 'node:assert/strict'
import { all } from '../lib/gallery'
import { designSeries, templates } from '../lib/creativeTemplates'
import {
  addSeries,
  seriesData,
  readSeries,
  defaultName,
  paletteOf,
  referenceKit,
  visibleDoc,
} from '../lib/creativeSeries'
import { fileData, put, readShelf } from '../lib/moodProject'
import { checkpoint } from '../lib/creativeHistory'

const ids = ['p11870', 'p1978', 'p1986', 'p24625']
const allowed = new Set(all.map((a) => a.id))
const docs = designSeries({ selected: templates, ids, zh: true, rotate: true, title: '雾色' })
test('A series reopens with editable layers and imports as an independent copy', () => {
  const first = addSeries(readShelf(null), '雾色', docs, allowed, 100)
  const before = put(first, checkpoint(first.list[0], '初稿', 101))
  const text = seriesData(
    '雾色',
    before.list.map((p) => p.doc),
  )
  const parsed = readSeries(text, allowed)
  const restored = addSeries(before, parsed.name, parsed.docs, allowed, 200)
  assert.deepEqual(parsed.docs, docs)
  assert.deepEqual(readSeries(fileData(docs[0]), allowed).docs, [docs[0]])
  assert.equal(restored.list.length, 18)
  assert.equal(new Set(restored.list.map((p) => p.group)).size, 2)
  assert.equal(restored.list[9].versions?.[0].label, '初稿')
  assert.ok(!text.includes('初稿'))
  assert.equal(restored.list[0].versions, undefined)
  assert.equal(restored.active, restored.list[0].key)
  assert.deepEqual(restored.list.slice(9), before.list)
})
test('Blocked artworks, unsupported formats and invalid members fail before a write', () => {
  const visible = new Set(ids.slice(1))
  const source = seriesData('test', docs)
  const old = readShelf(null)
  assert.equal(visibleDoc(docs[0], visible), false)
  assert.throws(() => readSeries(source, visible), /hidden/)
  assert.throws(() => readSeries(fileData(docs[0]), visible), /hidden/)
  assert.throws(() => addSeries(old, 'test', docs, visible), /hidden/)
  assert.throws(() => readSeries(' '.repeat(1024 * 1024 + 1), allowed))
  for (const v of [
    { version: 2 },
    { docs: [] },
    { docs: [...docs, docs[0]] },
    { docs: [docs[0], {}] },
    { name: ' ' },
  ]) {
    assert.throws(() => readSeries(JSON.stringify({ ...JSON.parse(source), ...v }), allowed))
  }
  assert.deepEqual(old, readShelf(null))
})
test('Template reference and swatches survive a round trip', () => {
  const d = readSeries(seriesData('Fog', docs), allowed).docs[0]
  const kit = referenceKit(d, 'Kit')
  assert.equal(kit.colors[0], d.bg)
  assert.deepEqual(paletteOf(d), d.swatches)
  assert.equal(defaultName('x'.repeat(51) + '🪶', true), 'x'.repeat(51))
  assert.equal(defaultName(' ', false), 'Untitled series')
})
