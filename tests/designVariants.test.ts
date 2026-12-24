import test from 'node:test'
import assert from 'node:assert/strict'
import { all, byId } from '../lib/gallery'
import {
  fromSeries,
  idsOf,
  pics,
  notes,
  parseMood,
  fileData,
  readFile,
  newNote,
} from '../lib/moodProject'
import { designVariants } from '../lib/designVariants'
import { visualIntent } from '../lib/visualIntent'
import type { VariantInput } from '../lib/variantTypes'

function run(brief: string, options: Partial<VariantInput> = {}) {
  return designVariants({ brief, round: 0, zh: true, pool: all, positive: [], ...options })
}
function ok(brief: string, options: Partial<VariantInput> = {}) {
  const r = run(brief, options)
  assert.ok(r.value, r.error)
  for (const d of r.value.docs) {
    assert.ok(parseMood(d))
    assert.deepEqual(readFile(fileData(d)), d)
    assert.equal(new Set(idsOf(d)).size, pics(d).length)
  }
  return r.value
}

test('One brief makes three editorial treatments with distinct images, layouts, titles, type and color', () => {
  for (const brief of ['清冷复古的旅行', '落日海岸', '自然光下的极简家居']) {
    const result = ok(brief)
    const { docs } = result
    assert.equal(docs.length, 3)
    assert.equal(new Set(docs.flatMap(idsOf)).size, 15)
    assert.ok(docs.every((d) => d.paper === 'landscape' && pics(d).length === 5))
    assert.deepEqual(
      docs.map((d) => d.layout),
      ['editorial', 'grid', 'collage'],
    )
    assert.equal(new Set(docs.map((d) => d.title)).size, 3)
    assert.equal(new Set(docs.map((d) => d.bg)).size, 3)
    assert.equal(new Set(docs.map((d) => notes(d)[0].font)).size, 3)
    assert.deepEqual(result.warnings, [])
    assert.deepEqual(result, ok(brief))
    assert.notDeepEqual(docs.map(idsOf), ok(brief, { round: 1 }).docs.map(idsOf))
  }
})
test('Distinguish the requested number of concepts from the number of gallery images', () => {
  const plain = ok('清冷复古的旅行')
  for (const brief of [
    '帮我做三套清冷复古的旅行灵感板',
    '生成3个方案 清冷复古的旅行',
    '做三套风格不同的清冷复古的旅行',
  ])
    assert.deepEqual(ok(brief), plain)
  const custom = ok(
    '生成3个方案，每套4张图，蓝色极简建筑，底色 #ffffff，标题改为《三版方案》，方形网格',
  )
  for (const doc of custom.docs) {
    assert.equal(pics(doc).length, 4)
    assert.ok(pics(doc).every((p) => byId[p.id].cat === 'architecture'))
    assert.equal(doc.paper, 'square')
    assert.equal(doc.layout, 'grid')
    assert.equal(doc.title, '三版方案')
    assert.equal(doc.bg, '#ffffff')
  }
  assert.ok(custom.warnings.length)
  const quiet = ok('三套森林灵感板，删除标题，隐藏色条')
  assert.ok(
    quiet.docs.every((d) => !d.layers.some((l) => l.key === 'headline' || l.kind === 'palette')),
  )
  const wide = ok('Blue architecture, 12 images, landscape, grid', { zh: false })
  assert.equal(new Set(wide.docs.flatMap(idsOf)).size, 36)
  assert.ok(wide.docs.every((d) => pics(d).length === 12 && d.layout === 'grid'))
})
test('Insufficient candidates lead to truthful sharing notices or rejection without padding', () => {
  const scarce = ok('低饱和城市雨夜')
  assert.equal(scarce.available, 14)
  assert.equal(new Set(scarce.docs.flatMap(idsOf)).size, 14)
  assert.ok(scarce.warnings.length)
  const pool = pics(scarce.docs[0])
    .slice(0, 2)
    .map((p) => byId[p.id])
  const two = ok('低饱和城市雨夜', { pool })
  assert.ok(two.docs.every((d) => pics(d).length === 2))
  assert.ok(two.warnings.length)
  assert.ok(run('低饱和城市雨夜，3张图', { pool }).error)
  for (const brief of [
    '珐琅宇宙',
    '清冷 旅行 家居',
    '换一组',
    '换掉第1张',
    '旅行13张',
    '旅行，横版，竖版',
    '',
  ])
    assert.ok(run(brief).error, brief)
})
test('Personalization, pinned works and negative constraints are honored before variation', () => {
  const hidden = 'n61008'
  const input = {
    pool: all.filter((a) => a.id !== hidden),
    positive: [byId.n61077],
    target: byId.n61077.v,
  }
  const brief = '旅行，不要人物'
  const plain = ok(brief, { pool: input.pool })
  const chosen = ok(brief, input)
  assert.ok(chosen.personal && !plain.personal)
  assert.notDeepEqual(chosen.docs.map(idsOf), plain.docs.map(idsOf))
  const allowed = new Set(
    visualIntent({ query: '不要人物', zh: true, hidden: [hidden], muted: [] }).items.map(
      (a) => a.id,
    ),
  )
  const pinned = idsOf(chosen.docs[0]).slice(0, 2)
  const fixed = ok(brief, { ...input, pinned, round: 1 })
  assert.ok(fixed.docs.every((d) => idsOf(d).every((id) => allowed.has(id))))
  for (const doc of fixed.docs) assert.deepEqual(idsOf(doc).slice(0, 2), pinned)
  assert.equal(new Set(fixed.docs.flatMap(idsOf)).size, 11)
  assert.ok(run(brief, { ...input, pinned: [hidden] }).error)
  assert.ok(run('旅行，1张图', { pinned }).error)
})
test('Canvas treatments preserve content, crops and paper, refuse locks, and leave the source intact', () => {
  const base = fromSeries(0, all, true)
  base.layers.push(newNote('手写备注', 'private-note', '#010203'))
  const hero = pics(base)[0]
  hero.zoom = 2
  hero.fx = 0.2
  hero.fy = 0.83
  const saved = fileData(base)
  const output = ok('ignored', { base })
  for (const d of output.docs) {
    assert.equal(d.paper, base.paper)
    assert.deepEqual(idsOf(d), idsOf(base))
    assert.deepEqual(
      notes(d).map((n) => n.text),
      notes(base).map((n) => n.text),
    )
    assert.deepEqual(
      pics(d).map(({ zoom, fx, fy }) => [zoom, fx, fy]),
      pics(base).map(({ zoom, fx, fy }) => [zoom, fx, fy]),
    )
  }
  assert.notDeepEqual(ok('', { base, round: 1 }).docs, output.docs)
  assert.equal(fileData(base), saved)
  assert.ok(run('', { base, pool: all.filter((a) => a.id !== hero.id) }).error)
  hero.locked = true
  assert.ok(run('', { base }).error)
})
