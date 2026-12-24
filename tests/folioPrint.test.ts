import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Tools } from '../app/ui'
import type { Folio } from '../lib/folio'
import { folioPaper, folioPNG } from '../lib/folioPrint'
import { all, byId, path } from '../lib/gallery'
require.extensions['.css'] = () => {}
const { default: FolioView } = require('../app/FolioView') as typeof import('../app/FolioView')

const layouts = ['story', 'grid', 'film'] as const
const papers = ['white', 'sand', 'ink'] as const
const picks = all.slice(0, 18).reverse()
const fixture: Folio = {
  title: '暮色中的光影',
  name: '南风',
  bio: '观察城市角落的颜色。',
  layout: 'story',
  paper: 'sand',
  sections: ['街角', '晚风', '孤灯'].map((title, i) => ({
    title,
    ids: picks.slice(i * 6, i * 6 + 6).map((a) => a.id),
  })),
}
const solo: Folio = {
  ...fixture,
  title: '<b>Hello</b>',
  name: '',
  bio: '',
  sections: [{ title: 'A single work', ids: [picks[0].id] }],
}
const noop = () => {}
const view = (folio: Folio, zh: boolean, extras: Partial<Tools> = {}) =>
  renderToStaticMarkup(
    createElement(FolioView, {
      folio,
      tools: { zh, saved: [], open: noop, immerse: noop, toggle: noop, ...extras },
    }),
  )

test('visitor rendering follows section order and ignores private viewer state', () => {
  for (const zh of [true, false])
    for (const layout of layouts) {
      const folio = { ...fixture, layout }
      const html = view(folio, zh)
      assert.equal(
        html,
        view(folio, zh, {
          saved: [picks[0].id],
          shortlist: [picks[1].id],
          synced: { owner: 'private', revision: 22 },
        }),
      )
      for (const text of [
        folio.title,
        folio.name,
        folio.bio,
        ...folio.sections.map((s) => s.title),
        zh ? '沉浸看展' : 'Immersive view',
        zh ? '保存长图 PNG' : 'Save PNG poster',
      ])
        assert.ok(html.includes(text))
      const frames = html.split('class="fv-art"').slice(1)
      assert.equal(frames.length, picks.length)
      frames.forEach((part, i) =>
        assert.ok(part.split('</button>')[0].includes('src="' + path(picks[i]) + '"')),
      )
      assert.equal(html.match(/aria-controls=/g)?.length, 3)
    }
})

test('single-work anonymous view escapes labels and omits author, jump controls and duplicate cover', () => {
  const html = view(solo, false, { immerse: undefined })
  assert.ok(html.includes('&lt;b&gt;Hello&lt;/b&gt;'))
  assert.ok(html.includes(solo.sections[0].title))
  assert.doesNotMatch(html, /Curated by|fv-bio|fv-index|Immersive view|fv-art/)
  assert.equal(html.match(/<img /g)?.length, 1)
})

function recordingCanvas(t: TestContext) {
  const copies: string[] = []
  const images: string[] = []
  const boxes: number[][] = []
  let size: number[] = [],
    scale = 1,
    failure = '',
    paper = ''
  const ctx = {
    font: '',
    fillStyle: '',
    measureText(s: string) {
      const px = Number(this.font.match(/(\d+)px/)?.[1])
      return { width: Array.from(s).length * px }
    },
    scale(k: number) {
      scale = k
    },
    fillRect(x: number, y: number) {
      if (!x && !y) paper = this.fillStyle
    },
    fillText(s: string, _x: number, y: number) {
      copies.push(s)
      boxes.push([0, 0, 0, y * scale])
    },
    drawImage(im: { src: string }, ...rect: number[]) {
      images.push(im.src)
      boxes.push(rect.slice(-4).map((k) => k * scale))
    },
  }
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => (failure === 'canvas' ? null : ctx),
    toBlob(done: (blob: Blob | null) => void, type: string) {
      size = [this.width, this.height]
      done(failure === 'encode' ? null : new Blob(['data'], { type }))
    },
  }
  class ImageMock {
    src = ''
    naturalWidth = 0
    naturalHeight = 0
    async decode() {
      if (failure === 'image') throw Error('Image failed')
      const art = picks.find((a) => path(a) === this.src)!
      this.naturalWidth = art.w
      this.naturalHeight = art.h
    }
  }
  const { document, Image } = globalThis
  Object.assign(globalThis, { document: { createElement: () => canvas }, Image: ImageMock })
  t.after(() => {
    Object.assign(globalThis, { document, Image })
  })
  return async (folio: Folio, fail = '', zh = true) => {
    failure = fail
    copies.length = images.length = boxes.length = 0
    const png = await folioPNG(folio, zh)
    assert.equal(png.type, 'image/png')
    assert.deepEqual([canvas.width, canvas.height], [0, 0])
    const [width, height] = size
    assert.ok(width > 0 && width <= 1200 && height >= width && height <= 4096)
    assert.equal(paper, folioPaper[folio.paper].paper)
    boxes.forEach(([x, y, w, h]) =>
      assert.ok(x >= 0 && y >= 0 && x + w <= width && y + h <= height),
    )
    const works = folio.sections.flatMap((s) => s.ids.map((id) => byId[id]))
    assert.deepEqual(images, works.map(path))
    for (const work of works) assert.ok(copies.includes(work.credit))
    return copies.join('')
  }
}

test('poster uses each local work once, preserves long titles and bio, and fits a mobile canvas', async (t) => {
  const print = recordingCanvas(t)
  for (const [i, layout] of layouts.entries()) {
    const folio = {
      ...fixture,
      layout,
      paper: papers[i],
      title: '月'.repeat(36),
      name: '风'.repeat(20),
      bio: '树'.repeat(96),
      sections: fixture.sections.map((s) => ({ ...s, title: s.title.repeat(12) })),
    }
    const text = await print(folio)
    for (const phrase of [
      folio.title,
      folio.name,
      folio.bio,
      ...folio.sections.map((s) => s.title),
    ])
      assert.ok(text.includes(phrase))
    assert.doesNotMatch(await print({ ...solo, layout }), /策展|南风|观察/)
    await print({
      ...folio,
      sections: folio.sections.map((s, i) => ({ ...s, ids: s.ids.slice(0, [2, 3, 5][i]) })),
    })
  }
})

test('short anonymous English portfolios print vertically from one to six works', async (t) => {
  const print = recordingCanvas(t)
  for (const layout of layouts) {
    for (let n = 1; n <= 6; n++) {
      const folio = {
        ...solo,
        title: 'Late light',
        layout,
        sections: [{ title: 'Open air', ids: picks.slice(0, n).map((a) => a.id) }],
      }
      const text = await print(folio, '', false)
      assert.ok(text.includes('VISUAL PORTFOLIO'))
      assert.doesNotMatch(text, /Curated by/)
    }
  }
})

test('poster reports canvas, image and encoding failures and supports a clean retry', async (t) => {
  const print = recordingCanvas(t)
  await assert.rejects(print(solo, 'canvas'), /No canvas/)
  await assert.rejects(print(solo, 'image'), /Image failed/)
  await assert.rejects(print(solo, 'encode'), /No output/)
  const task = new AbortController()
  task.abort()
  await assert.rejects(folioPNG(solo, true, task.signal), { name: 'AbortError' })
  assert.ok((await print(solo)).includes(solo.title))
})
