import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { layoutKeys, initialFrame, readFolio, type Folio } from '../lib/folio'
import { coverRatios, customEdition, folioPlates, folioRatios, folioPNG } from '../lib/folioPrint'
import { all, byId, path } from '../lib/gallery'
require.extensions['.css'] = () => {}
const { default: FolioView } = require('../app/FolioView') as typeof import('../app/FolioView')

const ids = all.slice(0, 6).map((a) => a.id)
const base: Folio = {
  title: '海上星辰',
  name: '',
  bio: '',
  layout: 'story',
  paper: 'ink',
  sections: [{ title: '暮色', ids }],
}
const styles = ['inset', 'bleed', 'type'] as const
const sample = (patch: Partial<Folio> = {}) =>
  readFolio({
    ...base,
    cover: ids[2],
    frames: { [ids[2]]: { x: 10, y: 80, zoom: 220, span: 2 } },
    ...patch,
  })
const noop = () => {}
const render = (folio: Folio, zh: boolean) =>
  renderToStaticMarkup(
    createElement(FolioView, { folio, tools: { open: noop, toggle: noop, saved: [], zh } }),
  )
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' close to ' + b)

test('all 6 templates preserve sequence and nonoverlapping crops for every chapter length and wide-photo combination', () => {
  for (const layout of layoutKeys)
    for (let n = 1; n <= 6; n++) {
      const sequence = ids.slice(0, n)
      for (let mask = 0; mask < 2 ** n; mask++) {
        const forced = sequence.filter((_, i) => mask & (1 << i))
        const frames = Object.fromEntries(
          forced.map((key) => [key, { ...initialFrame, span: 2 as const }]),
        )
        const folio = { ...base, layout, frames, sections: [{ title: '一', ids: sequence }] }
        const plates = folioPlates(folio, sequence)
        assert.deepEqual(
          plates.flatMap((p) => p.tiles.map((tile) => tile.id)),
          sequence,
        )
        for (const { tiles, w, h } of plates) {
          for (const [i, tile] of tiles.entries()) {
            if (forced.includes(tile.id)) {
              assert.equal(tiles.length, 1)
              near(tile.w, w)
            }
            assert.ok(tile.x >= 0 && tile.y >= 0 && tile.w > 0 && tile.h > 0)
            assert.ok(tile.x + tile.w <= w + 1e-6 && tile.y + tile.h <= h + 1e-6)
            if (n > 1) near(folioRatios(folio, tile.id).chapter, tile.w / tile.h)
            for (const other of tiles.slice(i + 1)) {
              assert.ok(
                tile.x + tile.w <= other.x ||
                  other.x + other.w <= tile.x ||
                  tile.y + tile.h <= other.y ||
                  other.y + other.h <= tile.y,
              )
            }
          }
        }
      }
    }
})

test('poster opens on a full-width image, spreads use facing pages, mosaic alternates stacked tiles', () => {
  const groups = (layout: Folio['layout']) => folioPlates({ ...base, layout }, ids)
  assert.equal(groups('cover')[0].tiles.length, 1)
  assert.deepEqual(
    groups('spread').map((p) => p.tiles.length),
    [2, 2, 2],
  )
  const [a, b] = groups('mosaic')
  assert.equal(a.tiles[0].h, a.h)
  assert.equal(b.tiles[2].h, b.h)
  assert.ok(a.tiles[2].y > 0 && b.tiles[1].y > 0)
  assert.equal(customEdition(base), false)
  assert.ok(customEdition({ ...base, cover: ids[0] }))
  assert.ok(customEdition({ ...base, coverStyle: 'inset' }))
  assert.ok(customEdition({ ...base, frames: { [ids[0]]: initialFrame } }))
})

test('bilingual covers use their own lead image, share frame coordinates and preserve the section order', () => {
  for (const layout of layoutKeys)
    for (const coverStyle of styles) {
      const folio = sample({ layout, coverStyle })
      const html = render(folio, coverStyle !== 'type')
      assert.ok(html.includes('data-cover="' + coverStyle + '"'))
      assert.ok(html.includes('data-layout="' + layout + '"'))
      assert.ok(
        html.match(/object-position:10% 80%;transform-origin:10% 80%;transform:scale\(2.2\)/g)!
          .length >= 2,
      )
      assert.match(html, /data-wide="true"/)
      const paths = Array.from(html.matchAll(/<img [^>]*src="([^"]+)"/g), (m) => m[1])
      assert.deepEqual(
        paths.slice(0, 7),
        [ids[2], ...ids].map((key) => path(byId[key])),
      )
      const solo = sample({ layout, coverStyle, sections: [{ title: '夜', ids: [ids[2]] }] })
      const rendered = render(solo, true)
      assert.equal(rendered.match(/<img /g)?.length, 1)
      assert.ok(rendered.includes('夜'))
      assert.deepEqual(folioRatios(solo, ids[2]), {
        cover: coverRatios[coverStyle],
        chapter: coverRatios[coverStyle],
      })
    }
})

test('PNG renders the independent cover and all chapter images with the cropper’s exact framing, even with long copy', async (t) => {
  const images: { src: string; rect: number[] }[] = [],
    words: string[] = []
  let height = 0,
    scale = 1
  const ctx = {
    font: '',
    measureText(value: string) {
      return { width: value.length * parseInt(this.font.split(' ')[1]) }
    },
    scale(value: number) {
      scale = value
    },
    fillRect() {},
    fillText(value: string) {
      words.push(value)
    },
    drawImage(img: { src: string }, ...rect: number[]) {
      images.push({ src: img.src, rect })
    },
  }
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
    toBlob(done: (png: Blob) => void) {
      height = this.height
      done(new Blob(['png'], { type: 'image/png' }))
    },
  }
  class MockImage {
    src = ''
    naturalWidth = 900
    naturalHeight = 1600
    async decode() {}
  }
  const { document, Image } = globalThis
  Object.assign(globalThis, { document: { createElement: () => canvas }, Image: MockImage })
  t.after(() => {
    Object.assign(globalThis, { document, Image })
  })
  for (const layout of layoutKeys)
    for (const coverStyle of styles) {
      images.length = words.length = 0
      const folio = sample({
        layout,
        coverStyle,
        name: '晨'.repeat(20),
        bio: '川'.repeat(96),
        title: '潮'.repeat(36),
      })
      await folioPNG(folio, true)
      assert.ok(words.join('').includes(folio.title) && words.join('').includes(folio.bio))
      assert.deepEqual(
        images.map((im) => im.src),
        [ids[2], ...ids].map((id) => path(byId[id])),
      )
      for (const [i, { rect }] of images.entries()) {
        const [sx, sy, sw, sh, x, y, w, h] = rect
        assert.ok(x >= 0 && y >= 0 && x + w <= 1200.001 && (y + h) * scale <= height + 0.001)
        near(sw / sh, w / h)
        if (i === 0 || i === 3) {
          near(sx, (900 - sw) * 0.1)
          near(sy, (1600 - sh) * 0.8)
          near(sw, 900 / 2.2)
          near(w / h, i === 0 ? coverRatios[coverStyle] : 16 / 9)
        }
      }
    }
})
