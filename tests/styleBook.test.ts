import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { byId, tags } from '../lib/gallery'
import { signals, shares } from '../lib/insightSignals'
import { samplePhotos } from '../lib/photoShelf'
import { spaceIndex } from '../lib/space'
import { styleIdentity } from '../lib/styleIdentity'
import { caption, printData } from '../lib/stylePrint'

require.extensions['.css'] = () => {}
const { default: PhotoInsights } =
  require('../app/PhotoInsights') as typeof import('../app/PhotoInsights')

const samples = samplePhotos((ids) => ids)
const privateSet = samples.map((photo, i) => ({
  ...photo,
  id: 'local-private-' + i,
  label: 'Private name ' + i,
  album: 'Private album',
  src: 'data:image/jpeg;base64,PrivateBytes',
  favorite: i === 0,
}))
const collection = (hidden: string[] = [], muted: string[] = []) =>
  spaceIndex({ boards: [], opened: [], votes: [], shortlist: [], hidden, muted })
const index = collection()
const noop = () => {}
function render(zh: boolean, guest: boolean, selected: string[] = [], catalog = index) {
  return renderToStaticMarkup(
    createElement(PhotoInsights, {
      photos: guest ? samples : privateSet,
      selected,
      zh,
      guest,
      tools: { zh, open: noop, toggle: noop, pick: noop, saved: [] },
      stylebook: true,
      switchView: noop,
      index: catalog,
      editable: true,
      hasOwn: !guest,
      test: noop,
      library: noop,
      upload: noop,
      study: noop,
      color: noop,
      mix: noop,
    }),
  )
}
const works = (html: string) => [...html.matchAll(/src="art\/([^"]+)\.webp"/g)].map((m) => m[1])

for (const zh of [true, false]) {
  const lang = zh ? 'zh' : 'en'
  test(
    lang + ' opens the sample style profile, labels the demo and excludes its source works',
    () => {
      const html = render(zh, true)
      assert.match(html, zh ? /个人风格档案/ : /Style profile/)
      assert.match(html, zh ? /公开样片示例 · 12 张/ : /Public sample · 12 photos/)
      assert.match(html, zh ? /雾蓝漫游/ : /Mist Blue Wanderings/)
      assert.match(html, zh ? /制作身份卡/ : /Create style card/)
      assert.match(html, zh ? /导入我的照片/ : /Import photos/)
      assert.match(html, zh ? /加入灵感夹/ : /Add to shortlist/)
      assert.doesNotMatch(html, /导出报告|Export report|NaN|Infinity/)
      const first = works(html)
      assert.equal(new Set(first).size, 4)
      assert.ok(first.every((id) => !samples.some((p) => p.id === 'local-sample-' + id)))
    },
  )

  test(
    lang + ' profiles only the selected photo, not its filename, source or surrounding album',
    () => {
      const current = privateSet[1]
      const html = render(zh, false, [current.id])
      const identity = styleIdentity(signals([current]), zh)!
      assert.match(html, zh ? /仅在本机分析 · 1 张/ : /Analyzed locally · 1 photo/)
      assert.match(html, zh ? /样本较少/ : /small sample/)
      assert.ok(html.includes(identity.name) && html.includes(identity.statement))
      assert.ok(html.includes(identity.prompt))
      assert.ok(identity.keywords.every((word) => html.includes(word)))
      assert.doesNotMatch(html, /公开样片示例|Public sample|Private name|local-private-|data:image/)
      // An album can appear in the local filter only, never in public-facing profile content.
      assert.match(html, /Private album/)
      assert.doesNotMatch(html.replace(/<select\b.*?<\/select>/gs, ''), /Private album/)
    },
  )

  test(lang + ' stale picks show the reset option without a fabricated style or sample', () => {
    const html = render(zh, false, ['local-deleted'])
    assert.match(html, zh ? /分析全部照片/ : /Analyze all photos/)
    assert.doesNotMatch(html, /制作身份卡|Create style card|<canvas|公开样片示例|Public sample/)
    assert.deepEqual(works(html), [])
  })

  test(
    lang + ' card and caption retain the palette but exclude personal metadata and evidence',
    () => {
      const s = signals(privateSet)
      const identity = styleIdentity(s, zh)!
      const p = printData(s, identity, zh, false)
      assert.deepEqual(p, {
        name: identity.name,
        subtitle: zh ? identity.english : '',
        words: identity.keywords,
        zh,
        guest: false,
        colors: s.palette.map(({ hex }) => hex),
        portions: shares(s.palette),
        axes: s.axes,
      })
      const text = caption(p)
      assert.ok(text.includes(identity.name))
      assert.ok(p.words.every((w) => text.includes('#' + w.replaceAll(' ', ''))))
      assert.ok(p.colors.every((hex) => text.includes(hex)))
      assert.doesNotMatch(
        JSON.stringify([p, text]),
        /Private|local-private-|data:image|https?:|#folio/,
      )
      assert.doesNotMatch(text, /公开样片示例|Public sample/)
      assert.match(caption({ ...p, guest: true }), zh ? /公开样片示例/ : /Public sample/)
      assert.ok(!text.includes(identity.prompt) && !text.includes(identity.clues[0].body))
    },
  )
}

test('Style profile honors hidden works and muted tags, with no fallback into filtered works', () => {
  const [hidden, muted] = works(render(true, true))
  const tag = tags(byId[muted])[0]
  const filtered = collection([hidden], [tag])
  const visible = works(render(true, true, [], filtered))
  assert.equal(visible.length, 4)
  assert.ok(visible.every((id) => id !== hidden && !tags(byId[id]).includes(tag)))
  const empty = render(false, true, [], collection(index.groups.catalog))
  assert.deepEqual(works(empty), [])
  assert.match(empty, /No matches among visible works/)
  assert.match(empty, /Create style card/)
})

import { scoped } from '../lib/photoInsights'

test('Relative temperature filters produce two equal, distinct profiles without changing the source', () => {
  const original = samples.slice()
  for (const n of [11, 12]) {
    const rows = samples.slice(0, n)
    const cool = scoped(rows, 'cooler', [], '')
    const warm = scoped(rows, 'warmer', [], '')
    assert.equal(cool.length, Math.floor(n / 2))
    assert.equal(warm.length, cool.length)
    assert.equal(new Set([...cool, ...warm]).size, cool.length * 2)
    assert.ok(
      Math.max(...cool.map((p) => p.visual.raw[1])) <=
        Math.min(...warm.map((p) => p.visual.raw[1])),
    )
    assert.ok(signals(cool).axes[1] < signals(warm).axes[1])
    assert.notEqual(
      styleIdentity(signals(cool), true)?.name,
      styleIdentity(signals(warm), true)?.name,
    )
  }
  assert.deepEqual(samples, original)
  assert.deepEqual(scoped(samples.slice(0, 5), 'warmer', [], ''), [])
  assert.deepEqual(scoped(Array(6).fill(samples[0]), 'cooler', [], ''), [])
})
