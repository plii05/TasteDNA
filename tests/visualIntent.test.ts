import test from 'node:test'
import assert from 'node:assert/strict'
import { all, byId, details, tags } from '../lib/gallery'
import { eligible } from '../lib/recipes'
import { hasColor } from '../lib/briefSearch'
import { visualIntent, type VisualQuery } from '../lib/visualIntent'

const find = (query: string, opts: Partial<VisualQuery> = {}) =>
  visualIntent({ query, zh: true, hidden: [], muted: [], ...opts })
const ids = (q: string) => find(q).items.map((a) => a.id)
const keys = (r: ReturnType<typeof find>) =>
  r.chips.map((c) => (c.negative ? '-' : '') + c.id).sort()
const rainy = '低饱和、清冷、有电影感的城市雨夜'
test('the bilingual city brief distinguishes measured appearance and similar weather from verified subjects', () => {
  const result = find(rainy)
  assert.deepEqual(result.unknown, [])
  assert.deepEqual(
    result.chips
      .filter((c) => !c.soft)
      .map((c) => c.id)
      .sort(),
    ['city', 'night'],
  )
  assert.deepEqual(
    result.chips.filter((c) => c.soft).map((c) => c.label),
    ['低饱和', '清冷', '电影感', '雨天'],
  )
  assert.deepEqual(ids(rainy), ids('Low saturation, chilly cinematic city on a rainy night'))
  assert.equal(result.items[0].id, 'a14802')
  assert.match(result.explain(byId.a14802), /雨天/)
  assert.doesNotMatch(result.explain(byId.p4572), /雨天/)
  assert.deepEqual(new Set(ids(rainy)), new Set(ids('城市夜景')))
  assert.ok(!ids('城市夜景，不要雨天').includes('a14802'))
  assert.ok(find('冷色 城市夜景').items.every((a) => a.v[1] <= 0.34))
})
test('measured color and composition sort the gallery and negative colors stay excluded', () => {
  const low = find('低饱和').items,
    high = find('高饱和').items
  const avg = (rows: typeof low, i: number) =>
    rows.slice(0, 16).reduce((s, a) => s + a.v[i], 0) / 16
  assert.equal(low.length, all.length)
  assert.ok(avg(low, 0) < avg(high, 0))
  assert.notDeepEqual(low.slice(0, 5), find('粉彩').items.slice(0, 5))
  assert.ok(avg(find('对称构图').items, 4) > 0.9)
  const excluded = find('照片，不要红色和紫色')
  assert.ok(excluded.items.length)
  assert.ok(excluded.chips.filter((c) => c.negative).every((c) => !c.soft))
  assert.ok(excluded.items.every((a) => !hasColor(a, 'red')))
  const purple = find('紫色')
  assert.match(purple.explain(purple.items[0]), /紫色/)
  assert.ok(!excluded.items.includes(purple.items[0]))
})
test('literal captions and source words respect boundaries, filters and bilingual explanations', () => {
  const cn = find('请帮我找埃菲尔铁塔的照片'),
    en = find('Eiffel tower', { zh: false })
  assert.deepEqual(cn.items, [byId.a16482])
  assert.deepEqual(cn.items, en.items)
  assert.match(cn.explain(cn.items[0]), /标题含「埃菲尔铁塔」/)
  assert.match(en.explain(en.items[0]), /Title includes “eiffel, tower”/)
  assert.deepEqual(ids('towering'), [])
  assert.deepEqual(ids('埃菲尔铁塔异世界'), [])
  // The second English hit is in the Burst source slug only. Neither short
  // caption mentions bathroom there, and no translation is invented.
  assert.deepEqual(ids('我想要一张浴室照片'), ['s12890'])
  assert.deepEqual(ids('bathroom photos').sort(), ['s12890', 's50094'])
  const detail = find('建筑 埃菲尔铁塔')
  assert.equal(detail.items[0].id, 'a16482')
  assert.ok(detail.chips.some((c) => c.id === 'caption:埃菲尔铁塔' && c.soft))
  assert.equal(detail.items.length, ids('建筑').length)
  const no = find('建筑，不要埃菲尔铁塔')
  assert.equal(no.items.length + 1, detail.items.length)
  assert.ok(!no.items.includes(byId.a16482))
  assert.ok(no.chips.some((c) => c.negative && !c.soft))
  assert.deepEqual(find('Eiffel tower', { hidden: ['a16482'] }).items, [])
  assert.deepEqual(find('Eiffel tower', { muted: tags(byId.a16482) }).items, [])
})
test('negation scope, connector words and invalid formats do not broaden or invert subjects', () => {
  const coast = ids('海边照片，不要人物')
  assert.ok(coast.length > 0)
  for (const phrase of [
    '不要有人的海边照片',
    '不要有人，给我海边照片',
    '不要出现人物的海边照片',
    '海边照片，不想看到人',
    'beach photos without people',
  ])
    assert.deepEqual(ids(phrase), coast, phrase)
  assert.ok(!keys(find('薄雾里的胶片感森林')).some((x) => x.startsWith('caption:')))
  assert.deepEqual(ids('手机壁纸 森林 横版'), [])
  assert.deepEqual(ids('竖图、横图'), [])
  assert.deepEqual(ids('手机壁纸，暖色调，独角兽'), [])
})
test('chip removal preserves remaining filters, unknown words and exclusions in either language', () => {
  for (const zh of [true, false])
    for (const q of [
      rainy,
      '薄雾里的胶片感森林，不要海边，不要紫色',
      '灰色对称建筑，低反差高饱和，不要橙色或红色',
      '建筑 埃菲尔铁塔，不要人物',
      '蓝色 伊甸园，不要塔楼',
      'Eiffel tower, vertical without people',
      '油画 暖色 复古，不要莫奈',
    ]) {
      const r = find(q, { zh })
      for (const c of r.chips) {
        const next = find(r.remove(c.id), { zh })
        assert.deepEqual(
          keys(next),
          keys(r).filter((k) => k !== (c.negative ? '-' : '') + c.id),
          r.remove(c.id),
        )
        assert.deepEqual(next.unknown, r.unknown)
      }
    }
})
test('empty text is reserved for image search; unknown descriptions and hidden assets never become matches', () => {
  const opts = { hidden: [all[0].id], muted: tags(all[1]) }
  assert.deepEqual(find(' ', opts).items, eligible(all, opts.hidden, opts.muted))
  for (const text of ['独角兽', 'unicorn photos', 'wide unicorns', '无词义', 'x'.repeat(9000)])
    assert.deepEqual(ids(text), [], text.slice(0, 64))
  const r = find('未知词 海边，不要人物', opts)
  assert.deepEqual(r.unknown, ['未知词'])
  assert.deepEqual(r.items, eligible(r.items, opts.hidden, opts.muted))
})
test('author and exact title matches retain their single catalogue condition', () => {
  for (const a of all)
    for (const q of [a.title, a.credit, details[a.id]?.author, details[a.id]?.zh]) {
      if (!q) continue
      const r = find(q)
      assert.deepEqual(r.unknown, [], q)
      assert.equal(r.chips.length, 1, q)
      assert.ok(!r.chips[0].soft && r.chips[0].id.split(/[:,]/).includes(a.id), q)
    }
})
