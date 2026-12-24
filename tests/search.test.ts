import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, details, interpretSearch, proto, searchTokens, tags } from '../lib/gallery'
import { facets } from '../lib/search'
import { applyTextFilters, searchLabel, withoutTerm } from '../lib/searchResults'
import { refine } from '../lib/edits'

require.extensions['.css'] = () => {}
const { Explore, initial } = require('../app/Browse') as typeof import('../app/Browse')
const idle = () => assert.fail('rendering a search must not write to the profile')
function render(q: string, zh = true, filter: Partial<typeof initial> = {}) {
  return renderToStaticMarkup(
    createElement(Explore, {
      filter: { ...initial, ...filter, q },
      set: idle,
      reference: idle,
      likes: [],
      seen: [],
      tools: { zh, saved: [], open: idle, toggle: idle },
    }),
  )
}
const count = (html: string) => (html.match(/class="tile"/g) || []).length

test('single glyph and English word boundaries reject unrelated substrings', () => {
  for (const input of [
    '上海',
    '开业海报',
    '花费',
    '山寨',
    '红酒',
    '雨伞',
    '小红书',
    'Seattle',
    'search',
    'forestgreen',
    'redesign',
    'constructor',
    '__proto__',
  ]) {
    const parts = interpretSearch(input)
    assert.equal(parts.vector, null, input)
    assert.deepEqual(parts.required, [], input)
  }
  assert.deepEqual(searchTokens('海'), ['sea'])
  assert.deepEqual(searchTokens('复古海报'), ['vintage'])
  assert.deepEqual(searchTokens('极简海边落日'), ['minimal', 'beach', 'sunset'])
  assert.deepEqual(searchTokens('海边日落'), searchTokens('ＢＥＡＣＨ   Golden Hour'))
  assert.deepEqual(searchTokens('雨夜'), searchTokens('rainy night'))
  assert.deepEqual(searchTokens('黑白摄影'), searchTokens('black and white'))
})

test('all concept and facet chip labels parse back to exactly one key in both languages', () => {
  for (const key of [...Object.keys(proto), ...Object.keys(facets)]) {
    for (const zh of [true, false]) {
      const parsed = interpretSearch(searchLabel(key, zh))
      assert.deepEqual([...parsed.include, ...parsed.required], [key])
      assert.deepEqual(parsed.unmatched, [])
      if (facets[key]) assert.ok(applyTextFilters(all, parsed).length > 0, key)
    }
  }
})

test('exact scene words restrict the pool even with unknown phrases and exclude coffee tables', () => {
  const q = '咖啡店开业海报，留出放标题的位置'
  const parts = interpretSearch(q)
  assert.deepEqual(parts.required, ['cafe'])
  assert.deepEqual(parts.unmatched, ['开业海报'])
  assert.deepEqual(parts.include, ['minimal'])
  const cafes = applyTextFilters(all, parts)
  for (const example of [
    'coffee shop opening poster with copy space',
    'poster for a café with copy space',
    '咖啡店开业照片 留白',
  ]) {
    const brief = interpretSearch(example)
    assert.deepEqual(brief.required, ['cafe'])
    assert.deepEqual(brief.include, ['minimal'])
    assert.deepEqual(applyTextFilters(all, brief), cafes)
  }
  assert.deepEqual(interpretSearch('咖啡店 不要海报').blocked, ['poster'])
  assert.deepEqual(interpretSearch('design café poster').required, ['design', 'cafe', 'poster'])
  assert.equal(cafes.length, 5)
  assert.ok(cafes.every((a) => a.url.includes('coffee-shop') || a.url.includes('cafe')))
  assert.deepEqual(applyTextFilters(all, interpretSearch('coffee shop')), cafes)
  assert.deepEqual(applyTextFilters(all, interpretSearch('Café')), cafes)
  const html = render(q)
  assert.equal(count(html), 5)
  assert.match(html, /未纳入搜索/)
  for (const a of cafes) assert.ok(html.includes(a.id + '.webp'))
})

test('format and tone text filters match manual filters before visual ranking', () => {
  const query = interpretSearch('暖色 横图 室内')
  assert.deepEqual(query, interpretSearch('warm horizontal interiors'))
  const result = applyTextFilters(all, query)
  assert.deepEqual(
    result,
    refine(
      all.filter((a) => a.cat === 'space'),
      { tone: 'warm', shape: 'wide' },
      [],
      [],
    ),
  )
  assert.equal(count(render('暖色 横图 室内')), result.length)
  assert.equal(count(render('室内', true, { cat: 'fashion' })), 0)
  const excluded = applyTextFilters(all, interpretSearch('竖版 复古，不要冷色 霓虹 穿搭'))
  assert.ok(excluded.length > 0)
  assert.ok(
    excluded.every(
      (a) => a.w / a.h < 0.8 && a.v[1] > 0.34 && !tags(a).includes('neon') && a.cat !== 'fashion',
    ),
  )
})

test('removing a criterion preserves other concepts and exclusions across languages', () => {
  const parts = interpretSearch('竖版 暖色 咖啡馆，复古街头，不要霓虹 暗调')
  for (const zh of [true, false]) {
    const remaining = interpretSearch(withoutTerm(parts, 'warm', zh))
    assert.deepEqual(remaining, interpretSearch('竖版 咖啡馆 复古街头 不要霓虹 暗调'))
    assert.deepEqual(interpretSearch(withoutTerm(remaining, 'neon', zh)).exclude, [])
    assert.deepEqual(interpretSearch(withoutTerm(remaining, 'dark', zh)).blocked, [])
  }
  assert.equal(withoutTerm(interpretSearch('海'), 'sea', true), '')
  assert.deepEqual(interpretSearch('不要横版，保留横版').required, ['wide'])
  assert.deepEqual(interpretSearch('不要横版，保留横版').blocked, [])
})

test('poster terms find original designs and never trigger the sea concept', () => {
  const posters = all.filter((a) => details[a.id]?.kind === 'poster')
  assert.ok(posters.length > 0)
  for (const q of ['海报', 'Poster', 'posters', '招贴画']) {
    const parts = interpretSearch(q)
    assert.deepEqual(parts.required, ['poster'])
    assert.equal(parts.vector, null)
    assert.deepEqual(applyTextFilters(all, parts), posters)
  }
  assert.equal(count(render('海报')), posters.length)
  assert.equal(count(render('poster', false)), posters.length)
  assert.equal(count(render('海报', true, { cat: 'nature' })), 0)
  const vintage = interpretSearch('复古海报')
  assert.deepEqual(vintage.include, ['vintage'])
  assert.deepEqual(vintage.required, ['poster'])
  assert.equal(count(render('复古海报')), Math.min(24, posters.length))
})

test('conflicting filters and partial scene matches each explain the result', () => {
  assert.equal(count(render('留白 竖图')), 24)
  assert.equal(count(render('咖啡店', true, { cat: 'architecture' })), 0)
  assert.match(render('咖啡店', true, { cat: 'architecture' }), /仅保留搜索词/)
  assert.match(render('café poster', false), /Not used in this search/)
  assert.match(render('café poster', false), /Remove criterion · Filter · Café/)
  assert.equal(count(render('')), all.length)
})

test('title evidence promotes street scenes and removes explicit negative subjects', () => {
  const street = render('复古街头，不要霓虹')
  const firstUrl = street.match(/art\/(\w+)\.webp/)?.[1]
  assert.match(all.find((a) => a.id === firstUrl)!.url, /street/)
  const noStreet = applyTextFilters(all, interpretSearch('city without streets'))
  assert.ok(noStreet.length < all.length)
  assert.ok(noStreet.every((a) => !a.url.includes('street')))
  const noRed = applyTextFilters(all, interpretSearch('不要红色'))
  assert.ok(noRed.every((a) => !a.url.match(/\bred\b/)))
})

test('new categories, design formats, media and subjects constrain the candidate pool', () => {
  const results = (q: string) => applyTextFilters(all, interpretSearch(q))
  for (const [zh, en, cat] of [
    ['艺术绘画', 'fine art', 'art'],
    ['平面设计', 'graphic design', 'design'],
    ['自然风光', 'nature', 'nature'],
    ['生活方式', 'lifestyle', 'life'],
  ]) {
    assert.deepEqual(
      results(zh),
      all.filter((a) => a.cat === cat),
    )
    assert.deepEqual(results(zh), results(en))
  }
  assert.deepEqual(
    results('图案'),
    all.filter((a) => details[a.id]?.kind === 'pattern'),
  )
  assert.deepEqual(results('平面设计 不要海报'), results('design without posters'))
  assert.ok(
    results('平面设计 不要海报').every(
      (a) => a.cat === 'design' && details[a.id]?.kind !== 'poster',
    ),
  )
  for (const [zh, en, medium] of [
    ['油画', 'oil painting', 'oil'],
    ['木版画', 'woodblock prints', 'woodblock'],
    ['水彩', 'watercolour', 'watercolor'],
  ]) {
    const works = all.filter((a) => details[a.id]?.medium?.toLowerCase().includes(medium))
    assert.deepEqual(results(zh), works)
    assert.deepEqual(results(en), works)
  }
  const coffee = results('咖啡')
  assert.deepEqual(coffee, results('coffee'))
  assert.ok(coffee.some((a) => a.cat === 'life'))
  assert.ok(coffee.every((a) => !a.url.includes('coffee-table')))
  assert.ok(
    results('自然风光 瀑布').every((a) => a.cat === 'nature' && !a.url.includes('rain-falls')),
  )
  assert.deepEqual(searchTokens('自然'), ['organic'])
})

test('catalog titles, translated titles and creator names match in full, including punctuation and operators', () => {
  for (const art of all) {
    const meta = details[art.id]
    for (const text of [art.title, meta?.zh, meta?.author, art.credit]) {
      if (!text) continue
      const parts = interpretSearch(text)
      assert.equal(parts.vector, null, text)
      assert.equal(parts.required.length, 1, text)
      assert.deepEqual(parts.unmatched, [], text)
      assert.ok(applyTextFilters([art], parts).includes(art), text)
      for (const zh of [true, false]) {
        const label = searchLabel(parts.required[0], zh)
        assert.deepEqual(interpretSearch(label).required, parts.required, label)
      }
    }
  }
})

test('artist and title searches combine with media, semantic ranking and removable exclusions', () => {
  const results = (q: string) => applyTextFilters(all, interpretSearch(q))
  const monet = all.filter((a) => a.credit === 'Claude Monet')
  assert.deepEqual(results('莫奈'), monet)
  assert.deepEqual(results('MONET'), monet)
  assert.deepEqual(results('ClAuDe Monet'), monet)
  assert.deepEqual(results('van Gogh'), results('梵高'))
  assert.deepEqual(results('Cézanne'), results('塞尚'))
  assert.deepEqual(results('莫奈的睡莲'), results('Water Lilies (Agapanthus)'))
  assert.equal(results('睡莲').length, 1)
  assert.equal(count(render('莫奈的睡莲')), 1)
  assert.equal(count(render('Claude Monet', false)), monet.length)
  assert.deepEqual(results('葛饰北斋 木版画'), results('Hokusai woodblock'))
  const parts = interpretSearch('油画 暖色 复古，不要莫奈')
  assert.deepEqual(parts.include, ['vintage'])
  assert.ok(applyTextFilters(all, parts).every((a) => !monet.includes(a)))
  for (const zh of [true, false]) {
    const next = interpretSearch(withoutTerm(parts, 'warm', zh))
    assert.deepEqual(next, interpretSearch('oil painting vintage without Claude Monet'))
  }
})
