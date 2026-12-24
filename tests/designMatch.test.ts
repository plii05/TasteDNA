import assert from 'node:assert/strict'
import test from 'node:test'
import { designMatch } from '../lib/designMatch'
import { all, byId } from '../lib/gallery'
import { visualIntent } from '../lib/visualIntent'
import type { DesignInput, FindDesign } from '../lib/designTypes'

function find(query: string, req: Partial<FindDesign> = {}, input: Partial<DesignInput> = {}) {
  return designMatch(
    { query, count: 5, skip: [], reference: [], variant: 0, ...req },
    { pool: all, positive: [], zh: true, ...input },
  )
}
const ids = (v: ReturnType<typeof find>) => v.works.map((w) => w.id)
const allowed = (query: string) =>
  new Set(visualIntent({ query, hidden: [], muted: [], zh: true }).items.map((a) => a.id))
test('Real travel requests rank cool, retro, open-air scenes rather than literal title hits', () => {
  const m = find('清冷、复古的旅行')
  assert.equal(m.works.length, 5)
  assert.ok(m.available > 50)
  assert.ok(
    m.works.every((a) => ['nature', 'photo', 'architecture'].includes(a.cat) && a.v[1] < 0.45),
  )
  assert.deepEqual(m.tags, ['旅行', '清冷', '复古'])
  assert.ok(m.works.every((a) => a.id !== 'p7516'))
  assert.deepEqual(ids(find('chilly vintage travel', {}, { zh: false })), ids(m))
  assert.equal(find('清冷 复古 旅行').personal, false)
  assert.deepEqual(ids(find('不要人物 清冷复古旅行')), ids(find('清冷复古旅行 不要人物')))
  assert.deepEqual(
    ids(find('no people chilly vintage travel')),
    ids(find('chilly vintage travel without people')),
  )
})
test('Conversation rerolls and manual swaps give distinct results within the input gallery', () => {
  const m = find('旅行'),
    first = ids(m)
  const alt = find('旅行', { variant: 1 })
  assert.notDeepEqual(ids(alt), first)
  const skip = ids(alt)
  const local = find(
    '旅行',
    { skip, variant: 2, count: 12 },
    { pool: [...m.works, ...alt.works, ...m.works] },
  )
  assert.ok(local.works.length <= 5)
  assert.equal(new Set(ids(local)).size, local.works.length)
  assert.ok(ids(local).every((id) => first.includes(id) && !skip.includes(id)))
  assert.deepEqual(find('旅行', { skip: first }, { pool: m.works }).works, [])
})
test('Bilingual people exclusions and intersections are enforced before profile and reroll scoring', () => {
  const noPeople = allowed('不要人物')
  for (const query of ['旅行不要人物', 'travel without people', '无人的旅行', '旅行 不能有人物']) {
    const m = find(
      query,
      { count: 12, variant: 1 },
      { positive: [byId.a11893], target: byId.a11893.v },
    )
    assert.equal(m.works.length, 12, query)
    assert.ok(
      ids(m).every((id) => noPeople.has(id)),
      query,
    )
  }
  const coastal = allowed('海边 不要人物')
  const beach = find('海边日落 不要人物')
  assert.equal(beach.works.length, 5)
  assert.ok(ids(beach).every((id) => coastal.has(id)))
})
test('Studio examples use gallery evidence and preserve hard limits', () => {
  const rainy = find('低饱和 雨夜 城市')
  const city = allowed('夜景 城市')
  assert.ok(ids(rainy).every((id) => city.has(id)))
  assert.equal(rainy.works.length, 5)
  assert.ok(ids(rainy).includes('a14802'))
  assert.ok(rainy.works.every((a) => !['art', 'design'].includes(a.cat)))
  for (const query of ['极简奶油色家居', 'minimal cream interiors', '极简 自然光 家居']) {
    const spaces = find(query)
    assert.ok(spaces.works.length === 5 && spaces.works.every((a) => a.cat === 'space'))
    assert.deepEqual(spaces.unknown, [])
  }
  assert.ok(find('蓝色极简建筑').works.every((a) => a.cat === 'architecture'))
  assert.equal(find('暖色 自然光 咖啡馆').available, allowed('暖色 咖啡馆').size)
  assert.equal(find('暖色 自然光 咖啡馆').works.length, 1)
})
test('An unknown subject or impossible brief cannot become a generic recommendation', () => {
  for (const query of [
    '低饱和 火星独角兽',
    'zzzzqwxz',
    '清冷 旅行 家居',
    '旅行 咖啡馆',
    '奶油色 旅行 室内',
  ]) {
    const m = find(query)
    assert.equal(m.works.length, 0, query)
    assert.ok(m.reason)
    assert.equal(m.personal, false)
  }
  assert.deepEqual(find('森林', {}, { pool: [] }).works, [])
})
test('Profile ranking is optional and references work without a text query', () => {
  const positive = [byId.n61008],
    target = positive[0].v
  const plain = find('旅行')
  const personal = find('旅行', {}, { positive, target })
  assert.equal(personal.personal, true)
  assert.notDeepEqual(ids(plain), ids(personal))
  assert.deepEqual(find('旅行', {}, { positive }), plain)
  assert.deepEqual(find('旅行', {}, { positive, target: [NaN] }), plain)
  const seed = byId.n61008
  const reference = find('', { reference: [seed] })
  assert.equal(reference.works[0].id, seed.id)
  const replace = find('', { reference: [seed], skip: [seed.id], count: 1 })
  assert.equal(replace.works.length, 1)
  assert.notEqual(replace.works[0].id, seed.id)
})
