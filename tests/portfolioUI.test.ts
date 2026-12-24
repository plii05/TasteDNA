import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { sampleFolio, folioIds, folioCode, readFolioCode, emptyShowcase } from '../lib/folio'
import { all, path } from '../lib/gallery'
import { spaceIndex } from '../lib/space'
require.extensions['.css'] = () => {}
const { default: Profile } = require('../app/Profile') as typeof import('../app/Profile')
const { default: Portfolio, PublicFolio } =
  require('../app/Portfolio') as typeof import('../app/Portfolio')
const noop = () => {}
const index = (hidden: string[] = []) =>
  spaceIndex({ boards: [], shortlist: [], opened: [], votes: [], hidden, muted: [] })
const defaults = {
  tools: { zh: true, open: noop, toggle: noop, saved: [] },
  index: index(),
  profile: { ...emptyShowcase, name: 'private-1234', bio: 'hidden-bio-456' },
  save: noop,
  compose: noop,
}
for (const zh of [true, false]) {
  const props = { ...defaults, tools: { ...defaults.tools, zh } }
  const sample = sampleFolio(zh)
  test('bilingual sample, profile and anonymous preview ' + zh, () => {
    const profile = renderToStaticMarkup(createElement(Profile, { ...props, visit: noop }))
    assert.ok(profile.includes(zh ? '示例展墙' : 'Sample selection'))
    assert.ok(profile.includes('#folio/sample'))
    const edit = renderToStaticMarkup(
      createElement(Portfolio, { ...props, open: noop, set: noop, home: noop }),
    )
    assert.ok(edit.includes(zh ? '预览与分享' : 'Preview &amp; share'))
    assert.doesNotMatch(edit, /private-1234|hidden-bio-456/)
    const preview = renderToStaticMarkup(
      createElement(Portfolio, {
        ...props,
        open: noop,
        set: noop,
        home: noop,
        draft: { value: sample, preview: true, signed: false },
      }),
    )
    assert.ok(preview.includes(zh ? '匿名分享' : 'Anonymous sharing'))
    const code = preview.match(/value="(F1\.[\w-]+)"/)?.[1]
    assert.ok(code)
    assert.deepEqual(readFolioCode(code), { ...sample, name: '', bio: '' })
    assert.doesNotMatch(preview, /private-1234|hidden-bio-456/)
  })
  test('recipient sees every chapter w/o editor and filters suppress all works ' + zh, () => {
    const source = '#folio/' + folioCode(sample)
    const recipient = (s: string, hidden: string[] = []) =>
      renderToStaticMarkup(
        createElement(PublicFolio, {
          tools: props.tools,
          index: index(hidden),
          source: s,
          copy: noop,
          back: noop,
        }),
      )
    const guest = recipient(source)
    assert.equal(guest, recipient('#folio/sample'))
    assert.equal(new Set(folioIds(sample)).size, 18)
    for (const id of folioIds(sample))
      assert.ok(guest.includes(path(all.find((a) => a.id === id)!)))
    assert.doesNotMatch(guest, /private-1234|hidden-bio-456|<input|pf-editor/)
    for (const bad of [recipient(source, [folioIds(sample)[10]]), recipient(source + '9')]) {
      assert.doesNotMatch(bad, /<img|fv-cover/)
      assert.ok(bad.includes(zh ? '无法显示作品集' : 'Portfolio unavailable'))
    }
  })
}
