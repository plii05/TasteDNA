import test from 'node:test'
import assert from 'node:assert/strict'
import { all, byId } from '../lib/gallery'
import { designCommand } from '../lib/designCommand'
import {
  appendDesign,
  initialDesign,
  pinDesign,
  planDesign,
  sessionFor,
  type Step,
} from '../lib/designPlan'
import type { DesignInput } from '../lib/designTypes'
import {
  blankDoc,
  fileData,
  fromSeries,
  idsOf,
  newNote,
  notes,
  parseMood,
  pics,
  readFile,
} from '../lib/moodProject'

const brief = '帮我制作一张清冷、复古的旅行灵感板'
const input: DesignInput = { pool: all, zh: true, positive: [] }
const ids = (step: Step) => idsOf(step.proposal.doc)

function run(raw: string, prev?: Step, context = input) {
  const prior = structuredClone(prev)
  const result = planDesign(designCommand(raw, context.zh), prev, context, raw)
  assert.deepEqual(prev, prior, 'must not alter a previous proposal')
  assert.ok(result.step, raw + ' — ' + result.error)
  const step = result.step
  assert.equal(step.message, raw)
  const after = ids(step)
  assert.equal(new Set(after).size, after.length)
  assert.ok(after.every((id) => context.pool.some((a) => a.id === id)))
  assert.ok(parseMood(step.proposal.doc))
  return step
}

function rejected(raw: string, prev?: Step, context = input) {
  const prior = structuredClone(prev)
  const result = planDesign(designCommand(raw, context.zh), prev, context, raw)
  assert.ok(result.error, raw)
  assert.equal(result.step, undefined)
  assert.deepEqual(prev, prior)
  return result.error
}

test('travel brief → pinned reroll → selective replacement → restyle → editable JSON', () => {
  const a = run(brief)
  assert.equal(ids(a).length, 5)
  assert.match(a.proposal.query, /旅行/)
  assert.match(a.proposal.doc.title, /\S/)
  assert.equal(a.proposal.personal, false)
  assert.equal(notes(a.proposal.doc).length, 2)
  assert.ok(a.proposal.doc.layers.some((l) => l.kind === 'palette'))
  const b = run('保留第1张，换一组', a)
  assert.deepEqual(b.pins, ids(a).slice(0, 1))
  assert.equal(ids(b)[0], ids(a)[0])
  assert.ok(
    ids(b)
      .slice(1)
      .every((id) => !ids(a).includes(id)),
  )
  assert.equal(b.proposal.query, a.proposal.query)
  const c = run('替换第 2 张', b)
  assert.deepEqual(
    ids(c).filter((_, i) => i !== 1),
    ids(b).filter((_, i) => i !== 1),
  )
  assert.ok(!ids(b).includes(ids(c)[1]))
  assert.deepEqual(c.pins, b.pins)
  const d = run('保留图片，改成竖版网格，再暖一点，标题改成「冬日旅行」', c)
  const { doc } = d.proposal
  assert.deepEqual(ids(d), ids(c))
  assert.equal(doc.paper, 'portrait')
  assert.equal(doc.layout, 'grid')
  assert.equal(doc.title, '冬日旅行')
  assert.equal(notes(doc).find((n) => n.key === 'headline')?.text, doc.title)
  assert.equal(d.proposal.tone, 'warm')
  assert.notEqual(doc.bg, c.proposal.doc.bg)
  const file = fileData(doc)
  assert.deepEqual(readFile(file), doc)
  assert.ok(!file.includes(brief))
  assert.ok(!file.includes('保留图片'))
})

test('undo and redo restore complete snapshots, branching drops the future and preserves the start', () => {
  const a = run(brief)
  const b = run('保留第1张，换一组', a)
  const c = run('标题改成「下一站」', b)
  const full = appendDesign(appendDesign(sessionFor(a), b), c)
  assert.equal(full.index, 2)
  assert.ok(designCommand('撤销', true).undo)
  const past = { ...full, index: full.index - 1 }
  assert.deepEqual(past.steps[past.index], b)
  assert.ok(designCommand('redo', false).redo)
  const future = { ...past, index: past.index + 1 }
  assert.deepEqual(future.steps[future.index], c)
  const branch = run('背景色 #123456', past.steps[past.index])
  let state = appendDesign(past, branch)
  assert.deepEqual(state.steps, [a, b, branch])
  assert.deepEqual(full.steps, [a, b, c])
  assert.equal(branch.proposal.doc.bg, '#123456')
  for (let i = 0; i < 15; i++)
    state = appendDesign(state, run('标题改成「版本 ' + i + '」', state.steps[state.index]))
  assert.equal(state.index, 12)
  assert.equal(state.steps.length, 13)
  assert.equal(state.steps[0], a)
  assert.equal(state.steps.at(-1)?.proposal.doc.title, '版本 14')
})

test('manual crop, z-order and typography survive single-image replacement and title editing', () => {
  const original = fromSeries(0, all, true)
  const [a, b] = pics(original)
  Object.assign(a, { fx: 0.08, fy: 0.98, zoom: 1.65 })
  Object.assign(b, { fx: 0.05, fy: 0.75, zoom: 2.6 })
  const heading = notes(original)[0]
  Object.assign(heading, { font: 41, align: 'center', bold: true })
  const result = run('替换第2张，标题改成「退潮」', initialDesign(original))
  const { doc } = result.proposal
  assert.deepEqual(
    doc.layers.map((l) => l.key),
    original.layers.map((l) => l.key),
  )
  assert.deepEqual(pics(doc)[0], a)
  assert.deepEqual(pics(doc)[1], { ...b, id: ids(result)[1], fx: 0.5, fy: 0.5, zoom: 1 })
  assert.notEqual(ids(result)[1], b.id)
  assert.deepEqual(notes(doc)[0], { ...heading, text: '退潮' })
  assert.deepEqual(notes(doc)[1], notes(original)[1])
})

test('locked layers and invalid requests reject atomically even with other valid changes', () => {
  const original = fromSeries(0, all, true)
  const locked = [
    pics(original)[0],
    notes(original)[0],
    original.layers.find((l) => l.kind === 'palette')!,
  ]
  for (const layer of locked) layer.locked = true
  const step = initialDesign(original)
  for (const raw of [
    '改成竖版网格',
    '改成 3 张',
    '换第 1 张',
    '换第 2 张，标题改成「蓝调」',
    '去掉色条',
    '改成13张',
    '网格拼贴',
    '背景色 #445566，换第10张',
    '顺时针旋转90度',
  ]) {
    rejected(raw, step)
  }
  const changed = run('换一组，再暖一点', step)
  for (const layer of locked)
    assert.deepEqual(
      changed.proposal.doc.layers.find((l) => l.key === layer.key),
      layer,
    )
  const s = sessionFor(step)
  assert.equal(pinDesign(s, ids(step)[0]), s)
  assert.equal(pinDesign(s, 'absent'), s)
})

test('a restricted catalogue limits automatic fills and forbids stale, impossible or hidden references', () => {
  const seed = run(brief)
  const context = {
    ...input,
    pool: ids(seed)
      .slice(0, 3)
      .map((id) => byId[id]),
  }
  const reduced = run(brief, undefined, context)
  assert.equal(ids(reduced).length, 3)
  rejected('旅行 4 张', undefined, context)
  rejected('换一组', reduced, context)
  rejected('换第 2 张', reduced, context)
  rejected('标题改成「保留」', seed, context)
  rejected(brief, undefined, { ...input, pool: [] })
  rejected('调亮', undefined)
  const blank = run(brief, initialDesign(blankDoc(true)), context)
  assert.deepEqual(ids(blank), ids(reduced))
})

test('count changes preserve old slots and pins, handle same-session pin toggles and stay writable', () => {
  const first = run(brief)
  const more = run('改为 12 张', first)
  assert.equal(ids(more).length, 12)
  assert.deepEqual(ids(more).slice(0, 5), ids(first))
  const last = ids(more)[11]
  const pinned = pinDesign(sessionFor(more), last)
  assert.deepEqual(pinned.steps[0].pins, [last])
  assert.deepEqual(pinDesign(pinned, last).steps[0].pins, [])
  const less = run('保留第 1 张，改成 2 张', pinned.steps[0])
  assert.deepEqual(ids(less), [ids(first)[0], last])
  rejected('改成 1 张', less)
  rejected('换一组', less)
  rejected('替换第 2 张', less)
  const one = run('改成 1 张', pinned.steps[0])
  assert.deepEqual(ids(one), [last])
  const grown = run('改成 8 张', one)
  assert.equal(ids(grown).length, 8)
  assert.equal(ids(grown)[0], last)
  assert.deepEqual(readFile(fileData(grown.proposal.doc)), grown.proposal.doc)
})

test('English personalized briefs and follow-ups maintain an editable board without leaking the prompt', () => {
  const ctx = { ...input, zh: false, positive: all.slice(0, 3), target: all[0].v }
  const a = run('Make a cool vintage travel moodboard with 4 photos', undefined, ctx)
  assert.equal(a.proposal.personal, true)
  assert.equal(ids(a).length, 4)
  const b = run('Keep #1 and replace #2', a, ctx)
  assert.deepEqual(b.pins, [ids(a)[0]])
  assert.notEqual(ids(a)[1], ids(b)[1])
  const c = run('make it square grid, title "Blue Hours"', b, ctx)
  assert.equal(c.proposal.doc.title, 'Blue Hours')
  assert.equal(c.proposal.doc.paper, 'square')
  assert.equal(c.proposal.doc.layout, 'grid')
  assert.deepEqual(ids(c), ids(b))
  assert.ok(!fileData(c.proposal.doc).includes(a.message))
})

test('strip and subtitle can be restored after removal without disturbing picked images', () => {
  const a = run(brief)
  const b = run('去掉色条，去掉副标题', a)
  assert.equal(notes(b.proposal.doc).length, 1)
  assert.ok(!b.proposal.doc.layers.some((l) => l.kind === 'palette'))
  const c = run('加上色条，加上副标题「冬日，夜行」', b)
  assert.deepEqual(ids(c), ids(a))
  assert.equal(notes(c.proposal.doc).find((l) => l.key === 'subtitle')?.text, '冬日，夜行')
  assert.equal(c.proposal.doc.layers.filter((l) => l.kind === 'palette').length, 1)
  const title = run('换个标题', c)
  assert.notEqual(title.proposal.doc.title, c.proposal.doc.title)
  assert.deepEqual(ids(title), ids(c))
})

test('deleting and recreating a title never overwrites manually authored annotation layers', () => {
  const original = fromSeries(0, all, true)
  const user = { ...newNote('手写附注', 'user-note', '#225577'), font: 28, bold: true }
  original.layers.push(user)
  const removed = run('删除标题', initialDesign(original))
  const restored = run('标题改成「重回海岸」', removed)
  const copy = notes(restored.proposal.doc)
  assert.equal(copy.find((l) => l.key === 'headline')?.text, '重回海岸')
  assert.equal(copy.find((l) => l.key === 'subtitle')?.text, notes(original)[1].text)
  const preserved = copy.find((l) => l.key === user.key)
  assert.equal(preserved?.text, user.text)
  assert.equal(preserved?.font, user.font)
  assert.equal(preserved?.color, user.color)
  assert.equal(preserved?.bold, user.bold)
})

test('a locked photo is already protected and cannot gain a permanent extra pin', () => {
  const original = fromSeries(0, all, true)
  pics(original)[0].locked = true
  const prior = initialDesign(original)
  const result = run('保留第1张，换一组', prior)
  assert.deepEqual(pics(result.proposal.doc)[0], pics(original)[0])
  assert.deepEqual(result.pins, [])
  assert.ok(
    ids(result)
      .slice(1)
      .every((id) => !ids(prior).includes(id)),
  )
})
