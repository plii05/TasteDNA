import test from 'node:test'
import assert from 'node:assert/strict'
import { all, byId, details, tags } from '../lib/gallery'
import { briefSearch, type BriefInput } from '../lib/briefSearch'
import { eligible } from '../lib/recipes'
const search = (query: string, extra: Partial<BriefInput> = {}) =>
  briefSearch({
    query,
    hidden: [],
    muted: [],
    zh: true,
    positive: [],
    target: Array(8).fill(0.5),
    personal: false,
    ...extra,
  })
const shore = '帮我找几张安静的蓝色海边照片，不要人物'
const phone = '适合做手机壁纸的森林，光线柔和一点'
const cover = '适合做封面的复古花卉插画'
const cafe = '想要暖色调的咖啡馆，不要黑白'
const night = 'a moody city at night without people'
const keys = (r: ReturnType<typeof search>) =>
  r.chips.map((c) => (c.negative ? '-' : '') + c.id).sort()
const ids = (r: ReturnType<typeof search>) => r.works.map((a) => a.id)
test('creative usage is distinct from an existing book, poster or textile design', () => {
  for (const text of [shore, phone, cover, cafe, night]) {
    const result = search(text)
    assert.deepEqual(result.unknown, [])
    assert.ok(result.works.length >= 1 && result.works.length <= 24)
    assert.equal(new Set(ids(result)).size, result.works.length)
    assert.deepEqual(ids(result), ids(search(text, { zh: false })))
  }
  const forest = search(phone)
  assert.ok(forest.works.length >= 6)
  assert.deepEqual(keys(forest), ['forest', 'phone', 'soft-focus'])
  assert.ok(forest.works.every((a) => a.w / a.h < 0.8))
  assert.ok(forest.works.some((a) => a.cat === 'nature'))
  assert.deepEqual(ids(forest), ids(search('softly lit forest for a phone wallpaper')))
  assert.ok(search('电脑壁纸 森林').works.every((a) => a.w / a.h > 1.25))
  const printed = search(cover)
  assert.ok(printed.works.length >= 6)
  assert.ok(printed.works.every((a) => ['art', 'design'].includes(a.cat) && a.w / a.h < 0.8))
  assert.ok(printed.works.some((a) => a.cat === 'art'))
  for (const [k, word] of [
    ['book', '书封'],
    ['poster', '海报'],
    ['pattern', '壁纸'],
  ]) {
    const literal = search(word)
    assert.ok(literal.works.length > 0 && literal.works.every((a) => details[a.id]?.kind === k))
  }
})
test('strict filters are never dropped to get more matches', () => {
  assert.deepEqual(ids(search(cafe)), ['s24047'])
  assert.deepEqual(ids(search('温暖的咖啡馆')), ids(search(cafe)))
  assert.deepEqual(ids(search(cafe, { hidden: ['s24047'] })), [])
  assert.deepEqual(ids(search('适合做手机壁纸的森林，横版')), [])
  assert.deepEqual(ids(search('温暖的咖啡馆，排除人物')), [])
  assert.deepEqual(ids(search('竖图，横图')), [])
  assert.deepEqual(
    ids(search('安静的蓝色海边照片，不要人物')),
    ids(search('a calm blue beach photo without people')),
  )
})
test('figure exclusions cover swimmers, illustrated figures and hands, including negative-first prompts', () => {
  const negative = search(shore)
  assert.ok(negative.works.length >= 6)
  assert.ok(negative.works.every((a) => a.cat !== 'art' && a.cat !== 'design'))
  assert.ok(ids(search('海边人物')).includes('p1029'))
  assert.ok(!ids(negative).includes('p1029'))
  assert.deepEqual(keys(search('无人的海边照片')), ['-people', 'beach', 'photos'])
  assert.deepEqual(ids(search('无人的海边照片')), ids(search('beach photos without people')))
  assert.ok(search(night).works.length >= 6)
  for (const id of ['l21751', 'r135299', 'p1029', 'f3992', 'n61171', 'p24705']) {
    const hidden = all.filter((a) => a.id !== id).map((a) => a.id)
    assert.deepEqual(ids(search('人物', { hidden })), [id])
    assert.deepEqual(ids(search('不要人物', { hidden })), [])
  }
})
test('removing one chip preserves the remaining positive and negative requirements in both languages', () => {
  for (const q of [
    shore,
    phone,
    cover,
    cafe,
    night,
    '适合做海报背景的城市夜景，不带人物',
    '油画 暖色 复古，不要莫奈',
    '竖图，海边，未知词，不要人物和黑白',
  ])
    for (const zh of [true, false]) {
      const initial = search(q, { zh })
      for (const c of initial.chips) {
        const next = search(initial.remove(c.id), { zh })
        assert.deepEqual(
          keys(next),
          keys(initial).filter((k) => k !== (c.negative ? '-' : '') + c.id),
        )
        assert.deepEqual(next.unknown, initial.unknown)
      }
    }
})
test('unsupported or empty prompts are not passed off as successful matches', () => {
  for (const q of ['', '  ', '独角兽', '独角兽照片', 'unicorn photos', '无人机', 'a'.repeat(9000)])
    assert.deepEqual(search(q).works, [])
  const result = search('古怪星球 海边，不要人物')
  assert.deepEqual(result.unknown, ['古怪星球'])
  assert.ok(result.works.length > 0)
})
test('the local archive can rerank matches, but never defeat hides, mutes or subject constraints', () => {
  const first = search(shore)
  const positive = first.works.slice(-4),
    target = positive[0].v
  const mine = { personal: true, positive, target }
  assert.notDeepEqual(ids(first), ids(search(shore, mine)))
  assert.deepEqual(ids(first), ids(search(shore, { ...mine, personal: false })))
  assert.deepEqual(ids(first), ids(search(shore, { ...mine, positive: [] })))
  const hidden = ids(first).slice(0, 3),
    muted = tags(first.works[3]).slice(0, 1)
  const r = search(shore, { ...mine, hidden, muted })
  assert.ok(r.works.length > 0)
  assert.deepEqual(r.works, eligible(r.works, hidden, muted))
  assert.ok(r.works.every((a) => first.works.includes(a)))
  assert.ok(!ids(search('花卉，不要红色')).includes('p50007'))
  assert.match(first.explain(first.works[0]), /蓝色/)
  assert.match(search(night, { zh: false }).explain(byId.p4572), /City|Night/)
})
test('all existing artists and bilingual catalog titles still resolve to their exact catalog keys', () => {
  for (const a of all) {
    for (const query of [a.title, details[a.id]?.zh, details[a.id]?.author, a.credit]) {
      if (!query) continue
      const result = search(query)
      assert.deepEqual(result.unknown, [], query)
      assert.equal(result.chips.length, 1, query)
      assert.ok(result.chips[0].id.split(/[:,]/).includes(a.id), query)
    }
  }
})
test('the four English and Chinese presets give the same order of works', () => {
  for (const [cn, en] of [
    [shore, 'Quiet blue seaside photos without people'],
    [phone, 'A soft light forest for a phone wallpaper'],
    [cover, 'Vintage flower illustrations for a book cover'],
    ['有电影感的城市夜景，不要人物', night],
  ]) {
    const result = search(en, { zh: false })
    assert.deepEqual(result.unknown, [])
    assert.deepEqual(ids(search(cn)), ids(result))
  }
})
