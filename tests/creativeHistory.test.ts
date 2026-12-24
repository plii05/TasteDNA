import assert from 'node:assert/strict'
import test from 'node:test'
import { all } from '../lib/gallery'
import { checkpoint, differences, editDraft, revise } from '../lib/creativeHistory'
import {
  apply,
  back,
  createDoc,
  fileData,
  forward,
  newNote,
  newPicture,
  notes,
  projectFormat,
  put,
  readFile,
  readShelf,
  start,
  type Project,
  type Timeline,
} from '../lib/moodProject'
import type { Mood } from '../lib/moodTypes'

const sample = (): Project => ({
  key: 'one',
  at: 1,
  doc: createDoc(all.slice(0, 2), '春山', '午后'),
})
const load = (entry: unknown) => readShelf(JSON.stringify({ active: 'one', list: [entry] }))

test('legacy projects and editable files stay portable while reopening keeps local series and versions', () => {
  const p = sample()
  assert.deepEqual(load(p).list[0], p)
  const grouped = checkpoint({ ...p, group: 'batch-1', groupName: '四季' }, '原作', 2)
  const other = { ...p, key: 'two', at: 3 }
  const shelf = put(load(grouped), other)
  assert.deepEqual(shelf.list, [other, grouped])
  const reopened = put(shelf, { ...p, at: 4 })
  assert.deepEqual(reopened.list, [{ ...grouped, at: 4 }, other])
  assert.deepEqual(readShelf(JSON.stringify(reopened)), reopened)
  const raw = fileData(reopened.list[0].doc)
  assert.deepEqual(JSON.parse(raw), { format: projectFormat, version: 1, doc: p.doc })
  assert.deepEqual(readFile(raw), p.doc)
})

test('invalid groups, version metadata and corrupt past canvases fail on load', () => {
  const p = sample()
  const version = { label: '第一稿', at: 1, doc: p.doc }
  for (const group of [null, 42, '', 'bad/id', 'a'.repeat(61)])
    assert.throws(() => load({ ...p, group }))
  assert.throws(() => load({ ...p, groupName: 'Missing id' }))
  for (const name of [null, 0, '', '  ', 'x\ny', 'a'.repeat(81)]) {
    assert.throws(() => load({ ...p, group: 'series', groupName: name }))
    assert.throws(() => load({ ...p, versions: [{ ...version, label: name }] }))
  }
  for (const versions of [
    null,
    {},
    [null],
    Array(9).fill(version),
    ...[
      { at: -1 },
      { at: 1.5 },
      { at: '1' },
      { at: 8640000000000001 },
      { extra: 1 },
      { doc: null },
      { doc: { ...p.doc, layers: [newPicture('unavailable-work', 'p')] } },
    ].map((invalid) => [{ ...version, ...invalid }]),
  ])
    assert.throws(() => load({ ...p, versions }))
  assert.throws(() => checkpoint(p, '   ', 1))
  assert.throws(() => revise(p, { ...p.doc, bg: 'bogus' }, '原作', 1))
})

test('checkpoints detach layers and palettes, rename the latest matching version and cap history at eight', () => {
  const p = sample()
  p.doc.swatches = ['#112233', '#223344', '#334455', '#445566', '#556677']
  const original = structuredClone(p.doc)
  const saved = checkpoint(p, '初稿', 2)
  let current = checkpoint(saved, '  定稿  ', 3)
  assert.deepEqual(current.versions, [{ label: '定稿', at: 3, doc: original }])
  p.doc.swatches[0] = '#000000'
  notes(p.doc)[0].text = '另一个标题'
  assert.deepEqual(current.versions![0].doc, original)
  for (let i = 4; i <= 20; i++)
    current = checkpoint({ ...current, doc: { ...current.doc, title: String(i) } }, '稿' + i, i)
  assert.deepEqual(
    current.versions!.map((v) => v.at),
    [20, 19, 18, 17, 16, 15, 14, 13],
  )
  assert.deepEqual(load(current).list[0], current)
})

test('restoring a version keeps both the displaced draft and its named original', () => {
  const p = checkpoint({ ...sample(), group: 'season' }, '手动保存', 2)
  const modified = revise(p, { ...p.doc, title: '冬雪' }, '修复前', 3)
  assert.deepEqual(modified.versions, p.versions)
  assert.equal(revise(modified, structuredClone(modified.doc), '未修改', 4), modified)
  const restored = revise(modified, modified.versions![0].doc, '恢复前', 5)
  assert.deepEqual(restored.doc, p.doc)
  assert.notEqual(restored.doc, modified.versions![0].doc)
  assert.equal(restored.group, 'season')
  assert.deepEqual(restored.versions, [
    { at: 5, label: '恢复前', doc: modified.doc },
    ...p.versions!,
  ])
  assert.deepEqual(modified.versions, p.versions)
})

test('one automatic checkpoint per editing session including undo, redo and branching', () => {
  const p = sample()
  let current = p,
    timeline = start(p.doc),
    time = p.at
  function step(next: Timeline) {
    current = editDraft(current, timeline, next.present, true, ++time)
    timeline = next
  }
  for (let i = 1; i < 25; i++)
    step(apply(timeline, { ...timeline.present, title: String(i) }, 'title'))
  assert.equal(timeline.past.length, 1)
  step(back(timeline))
  step(forward(timeline))
  step(back(timeline))
  step(apply(timeline, { ...timeline.present, title: '新方向' }))
  assert.equal(timeline.future.length, 0)
  assert.deepEqual(current.versions, [{ at: 2, label: '本次编辑前', doc: p.doc }])
  const reopened = load(current).list[0]
  const next = editDraft(reopened, start(reopened.doc), p.doc, false, ++time)
  assert.deepEqual(next.versions, [
    { at: time, label: 'Before editing', doc: current.doc },
    ...current.versions!,
  ])
})

test('version comparisons report copy, images, crop, colors, formatting and geometry in both languages', () => {
  const text = newNote('春山', 'headline', '#003366')
  const image = newPicture(all[0].id, 'photo')
  const a: Mood = {
    ...sample().doc,
    bg: '#FFFFFF',
    layout: 'grid',
    paper: 'landscape',
    layers: [text, image],
  }
  const b: Mood = {
    ...a,
    bg: '#F5F5F5',
    title: '冬雪',
    layout: 'collage',
    paper: 'square',
    layers: [
      { ...image, id: all[1].id, zoom: 2, locked: true },
      { ...text, text: '雪景', color: '#aabbee', bold: !text.bold, x: 40 },
    ],
  }
  assert.deepEqual(differences(a, { ...a, bg: '#ffffff' }, true), [])
  const zh = differences(a, b, true).join('\n'),
    en = differences(a, b, false).join('\n')
  for (const term of [
    '项目名',
    '画幅',
    '布局',
    '底色',
    '图层顺序',
    '雪景',
    '替换',
    '裁切',
    '文字排版',
    '文字颜色',
    '位置或尺寸',
    '锁定',
  ])
    assert.ok(zh.includes(term), term)
  for (const term of [
    'Project name',
    'Canvas',
    'Layout',
    'Background',
    'order',
    'Title',
    'Replaced',
    'focus',
    'typography',
    'color',
    'resized',
    'locking',
  ])
    assert.ok(en.includes(term), term)
  assert.deepEqual(differences({ ...a, layers: [text] }, { ...a, layers: [image] }, true), [
    '新增 1 个图层',
    '移除 1 个图层',
  ])
})
