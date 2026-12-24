import assert from 'node:assert/strict'
import test from 'node:test'
import { all } from '../lib/gallery'
import { size, type Mood } from '../lib/moodTypes'
import {
  apply,
  back,
  blankDoc,
  bounds,
  cleanDoc,
  createDoc,
  fileData,
  forward,
  fromSeries,
  idsOf,
  newId,
  newNote,
  newPicture,
  notes,
  order,
  parseMood,
  pics,
  projectFormat,
  put,
  readFile,
  readShelf,
  recolor,
  reflow,
  series,
  start,
  strip,
  withLayer,
} from '../lib/moodProject'

const sample = () => fromSeries(0, all, true)
const load = (doc: Mood) => readFile(fileData(doc))

test('all bilingual series resolve in the gallery and respect partial and full exclusions', () => {
  for (const [index, item] of series.entries()) {
    for (const zh of [true, false]) {
      const d = fromSeries(index, all, zh)
      const lang = zh ? 0 : 1
      assert.equal(d.title, item.name[lang])
      assert.deepEqual(
        notes(d).map((t) => t.text),
        [item.name[lang], item.caption[lang]],
      )
      assert.deepEqual(idsOf(d), item.ids)
      assert.deepEqual(load(d), d)
      const allowed = item.ids.slice(2)
      const pool = all.filter((a) => allowed.some((id) => id === a.id)).reverse()
      assert.deepEqual(idsOf(fromSeries(index, pool, zh)), allowed)
      const filtered = cleanDoc(d, new Set(allowed))
      assert.deepEqual(idsOf(filtered), allowed)
      assert.deepEqual(notes(filtered), notes(d))
      assert.equal(cleanDoc(filtered, new Set(allowed)), filtered)
      assert.deepEqual(idsOf(d), item.ids)
      assert.deepEqual(fromSeries(index, [], zh), blankDoc(zh))
    }
  }
  assert.deepEqual(fromSeries(999, all, true), sample())
})

test('duplicate seed photos are removed before applying the 12-work cap and long captions remain importable', () => {
  const doc = createDoc([all[0], all[0], ...all.slice(0, 13)], 'Title', '字'.repeat(241))
  assert.deepEqual(
    idsOf(doc),
    all.slice(0, 12).map((a) => a.id),
  )
  assert.equal(notes(doc)[1].text, '字'.repeat(240))
  assert.deepEqual(load(doc), doc)
})

test('editable files round-trip a blank board and the maximum 25 layers in every orientation', () => {
  const blank = blankDoc(false)
  assert.deepEqual(load(blank), blank)
  const group = createDoc(all, '插'.repeat(54), 'my note')
  assert.equal(idsOf(group).length, 12)
  assert.equal(group.title.length, 52)
  for (const paper of ['portrait', 'landscape', 'square'] as const) {
    const { w, h } = size(paper)
    const doc: Mood = {
      ...group,
      paper,
      bg: '#aB55F0',
      layers: [
        ...pics(group).map((layer, i) => ({
          ...layer,
          x: w - 24,
          y: h - 24,
          w: 24,
          h: 24,
          locked: i === 0,
          zoom: i ? 1 : 3,
          fx: 0,
          fy: 1,
        })),
        ...Array.from({ length: 12 }, (_, i) => ({
          ...newNote('字'.repeat(240), String(i).padStart(60, '-'), '#Ff0fAa'),
          font: i ? 12 : 140,
          bold: true,
          serif: true,
          align: 'right' as const,
        })),
        { ...strip(), x: 0, y: 0, w, h },
      ],
    }
    const raw = JSON.parse(fileData(doc))
    assert.equal(raw.format, projectFormat)
    assert.equal(raw.version, 1)
    assert.equal(raw.doc.layers.length, 25)
    assert.deepEqual(load(doc), doc)
    assert.deepEqual(
      parseMood({
        ...doc,
        extra: 'secret',
        layers: doc.layers.map((x) => ({ ...x, extra: 'ignored' })),
      }),
      doc,
    )
  }
})

test('malformed files, unsupported versions, invalid geometry and foreign artwork fail closed', () => {
  const doc = sample()
  const pic = pics(doc)[0],
    note = notes(doc)[0]
  for (const input of [
    '',
    'broken',
    'null',
    '[]',
    '{}',
    JSON.stringify(doc),
    JSON.stringify({ format: projectFormat, version: 2, doc }),
    JSON.stringify({ format: 'other', version: 1, doc }),
  ])
    assert.equal(readFile(input), null)
  for (const bad of [
    null,
    [],
    { ...doc, bg: 'url()' },
    { ...doc, title: 'a'.repeat(53) },
    { ...doc, paper: 'free' },
    { ...doc, layout: 'unknown' },
    { ...doc, layers: 'invalid' },
  ])
    assert.equal(parseMood(bad), null)
  for (const changes of [
    { id: 'unknown' },
    { id: '__proto__' },
    { id: 'toString' },
    { key: '' },
    { key: 'bad/key' },
    { key: 'x'.repeat(61) },
    { kind: 'embed' },
    { zoom: 0.99 },
    { zoom: 3.01 },
    { fx: NaN },
    { fy: -0.01 },
    { fx: 1.001 },
    { locked: 1 },
    { x: -1 },
    { y: Infinity },
    { w: 23 },
    { h: 0 },
    { x: 1200 - pic.w + 1 },
    { y: 900 - pic.h + 1 },
    { w: 1201 },
    { h: 901 },
  ])
    assert.equal(parseMood({ ...doc, layers: [{ ...pic, ...changes }] }), null)
  for (const changes of [
    { font: 11 },
    { font: 141 },
    { text: '字'.repeat(241) },
    { color: '#fff' },
    { bold: 1 },
    { serif: 0 },
    { align: 'justify' },
  ])
    assert.equal(parseMood({ ...doc, layers: [{ ...note, ...changes }] }), null)
  for (const layers of [
    [null],
    [pic, { ...pic, key: 'unique' }],
    [note, { ...pic, key: note.key }],
    [strip(), { ...strip(), key: 'extra' }],
    all.slice(0, 13).map((a, i) => newPicture(a.id, 'p' + i)),
    Array.from({ length: 13 }, (_, i) => newNote('text', 't' + i, '#000000')),
  ])
    assert.equal(parseMood({ ...doc, layers }), null)
})

test('shelf restores active project, moves updated entries to the front, rejects broken drafts', () => {
  const empty = readShelf(null)
  const a = { key: newId(), at: 0, doc: sample() }
  const b = { key: newId(), at: 8640000000000000, doc: blankDoc(false) }
  const two = put(put(empty, a), b)
  const edited = { ...a, at: 100, doc: recolor(a.doc, '#000000') }
  const value = put(two, edited)
  assert.deepEqual(empty, { active: '', list: [] })
  assert.deepEqual(two.list, [b, a])
  assert.deepEqual(value, { active: a.key, list: [edited, b] })
  assert.deepEqual(readShelf(JSON.stringify(value)), value)
  assert.equal(readShelf(JSON.stringify({ ...value, active: b.key })).active, b.key)
  assert.equal(readShelf(JSON.stringify({ ...value, active: 'missing' })).active, edited.key)
  assert.deepEqual(readShelf(JSON.stringify({ list: [], active: 'gone' })), empty)
  for (const raw of ['', 'malformed', 'null', '[]', '{"list":[]}', '{"active":"a"}'])
    assert.throws(() => readShelf(raw))
  for (const list of [
    [null],
    [a, a],
    [a, { ...b, at: -1 }],
    [a, { ...b, at: b.at + 1 }],
    [{ ...a, key: 'bad name' }],
    [a, { ...b, doc: null }],
  ]) {
    assert.throws(() => readShelf(JSON.stringify({ active: a.key, list })))
  }
})

test('locks prevent reordering, recoloring and reflow until released', () => {
  const doc = sample(),
    title = notes(doc)[0]
  const locked = withLayer(doc, { ...title, locked: true })
  assert.equal(order(locked, title.key, 1), locked)
  assert.equal(withLayer(locked, { ...notes(locked)[0], x: 0, text: 'blocked' }), locked)
  assert.equal(withLayer(locked, { ...strip(), key: title.key }), locked)
  assert.equal(withLayer(locked, { ...title, key: 'missing' }), locked)
  assert.deepEqual(withLayer(locked, { ...title, x: 0, text: 'blocked' }), doc)
  assert.equal(order(locked, 'missing', -1), locked)
  assert.equal(reflow(locked, 'collage', 'portrait'), locked)
  const dark = recolor(locked, '#101010', '#ededed')
  assert.equal(notes(dark)[0].color, title.color)
  assert.equal(notes(dark)[1].color, '#ededed')
  assert.deepEqual(pics(dark), pics(doc))
  const released = withLayer(dark, { ...notes(dark)[0], locked: false })
  const raised = order(released, title.key, 100)
  assert.equal(raised.layers.at(-1)?.key, title.key)
  assert.equal(order(raised, title.key, -100).layers[0].key, title.key)
  const changed = reflow(released, 'collage', 'portrait')
  assert.equal(changed.paper, 'portrait')
  assert.equal(changed.layout, 'collage')
  assert.deepEqual(load(changed), changed)
  assert.deepEqual(idsOf(changed), idsOf(doc))
  assert.deepEqual(doc, sample())
})

test('layer edits round and constrain native dimensions without mutating other layers', () => {
  for (const paper of ['portrait', 'landscape', 'square'] as const) {
    const { w, h } = size(paper)
    assert.deepEqual(bounds({ x: 3, y: 1, w: 9999, h: 9999 }, paper), { x: 0, y: 0, w, h })
    const doc = reflow(sample(), 'grid', paper)
    const result = withLayer(doc, { ...doc.layers[0], x: -1, y: h, w: 40.7, h: 3 })
    assert.deepEqual(result.layers[0], { ...doc.layers[0], x: 0, y: h - 24, w: 41, h: 24 })
    assert.equal(result.layers[1], doc.layers[1])
    assert.deepEqual(load(result), result)
  }
})

test('continuous edits coalesce, undo branches drop redo, and history retains the latest 50 steps', () => {
  const a = sample(),
    b = { ...a, title: 'one' },
    c = { ...a, title: 'two' },
    d = { ...a, title: 'three' }
  const initial = start(a)
  assert.equal(back(initial), initial)
  assert.equal(forward(initial), initial)
  assert.equal(apply(initial, structuredClone(a)), initial)
  const typed = apply(apply(initial, b, 'title'), c, 'title')
  assert.deepEqual(typed.past, [a])
  assert.equal(back(typed).present, a)
  assert.equal(forward(back(typed)).present, c)
  const changed = apply(typed, d, 'next')
  assert.equal(back(changed).present, c)
  const branch = apply(back(changed), b, 'title')
  assert.equal(branch.future.length, 0)
  assert.equal(back(branch).present, c)
  let stack = initial
  for (let i = 1; i <= 63; i++) stack = apply(stack, { ...a, title: String(i) })
  assert.equal(stack.past.length, 50)
  for (let i = 0; i < 50; i++) stack = back(stack)
  assert.equal(stack.present.title, '13')
  assert.equal(back(stack), stack)
  for (let i = 0; i < 50; i++) stack = forward(stack)
  assert.equal(stack.present.title, '63')
})
