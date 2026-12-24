import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, path, style } from '../lib/gallery'
import { match } from '../lib/engine'
import { boardColors, downloadPNG } from '../lib/poster'
import {
  cardSizes,
  cardProfile,
  setCardImage,
  visiblePicks,
  papers,
  paintCard,
  loadCardImages,
  type CardOptions,
} from '../lib/shareCard'
require.extensions['.css'] = () => {}
const ShareCard = (require('../app/ShareCard') as typeof import('../app/ShareCard')).default
const picks = ['r136510', 'g9367027', 'n61058', 'l10028'].map((id) => byId[id])
const neutral = Array(8).fill(0.5)
const target = [0.96, 0.4, 0.43, 0.42, 0.06, 0.5, 0.4, 0.15]

test('profile label, strongest visible traits and palette use the current distinct picks', () => {
  const input = [...picks, picks[0]]
  const { info, choices } = cardProfile(target, input, true)
  assert.equal(info.cn, style(target)[1])
  assert.equal(info.en, style(target)[0])
  assert.equal(info.line, '浓郁   /   自由   /   宁静')
  assert.deepEqual(info.palette, boardColors(picks))
  assert.equal(choices.length, 4)
  assert.ok(choices.every((a, i) => !i || match(choices[i - 1], target) >= match(a, target)))
  assert.deepEqual(input, [...picks, picks[0]])
  assert.equal(cardProfile(neutral, picks, false).info.line, 'An even mix of traits')
  assert.equal(cardProfile([0.45, ...neutral.slice(1)], picks, true).info.line, '柔和')
})

test('replacement swaps existing works, and each template limits visible slots', () => {
  const [a, b, c, d] = picks
  const previous = [a, b, c]
  assert.deepEqual(setCardImage(previous, 0, c), [c, b, a])
  assert.deepEqual(setCardImage(previous, 2, d), [a, b, d])
  assert.equal(setCardImage(previous, 3, d), previous)
  assert.equal(setCardImage(previous, 0.4, d), previous)
  assert.deepEqual(previous, [a, b, c])
  assert.deepEqual(visiblePicks('cover', picks), [a])
  assert.deepEqual(visiblePicks('spread', picks), [a, b, c])
  assert.deepEqual(visiblePicks('colors', picks), [])
})

test('both paper tones provide legible text at least 4.5:1 against their background', () => {
  const luminance = (hex: string) =>
    [1, 3, 5].reduce((value, index, i) => {
      const c = parseInt(hex.slice(index, index + 2), 16) / 255
      return (
        value +
        [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
      )
    }, 0.05)
  for (const { paper, ink, secondary } of Object.values(papers)) {
    for (const text of [ink, secondary]) {
      const ratio = luminance(text) / luminance(paper)
      assert.ok(Math.max(ratio, 1 / ratio) >= 4.5)
    }
  }
})

class ImageFixture {
  src = ''
  naturalWidth = 0
  naturalHeight = 0
  async decode() {
    const art = all.find((a) => path(a) === this.src)!
    this.naturalWidth = art.w
    this.naturalHeight = art.h
  }
}
class Surface {
  width = 0
  height = 0
  images: string[] = []
  copy: string[] = []
  font = ''
  textAlign = ''
  src = ''
  getContext() {
    return this
  }
  save() {}
  restore() {}
  translate() {}
  rotate() {}
  scale() {}
  stroke() {}
  strokeRect() {}
  fill() {}
  fillRect() {}
  clip() {}
  beginPath() {}
  rect() {}
  arc() {}
  get size() {
    return Number(this.font.match(/([0-9.]+)px/)?.[1])
  }
  measureText(s: string) {
    return { width: Array.from(s).length * this.size }
  }
  fillText(s: string, x: number, y: number, max: number) {
    const width = Math.min(max, this.measureText(s).width)
    const left =
      x - (this.textAlign === 'right' ? width : this.textAlign === 'center' ? width / 2 : 0)
    assert.ok(this.size > 0 && left >= 0 && left + width <= this.width)
    assert.ok(y - this.size > 0 && y + this.size * 0.3 < this.height)
    this.copy.push(s)
  }
  drawImage(im: ImageFixture, ...coords: number[]) {
    const [x, y, w, h] = coords.slice(-4)
    const [sx, sy, sw, sh] =
      coords.length === 8 ? coords : [0, 0, im.naturalWidth, im.naturalHeight]
    assert.ok(
      sx >= 0 &&
        sy >= 0 &&
        sw + sx <= im.naturalWidth + 0.001 &&
        sh + sy <= im.naturalHeight + 0.001,
    )
    assert.ok(x >= 79.999 && y >= 463.999 && x + w <= 1360.001 && y + h <= this.height - 307.999)
    assert.ok(Math.abs(sw / sh - w / h) < 1e-6)
    this.images.push(im.src)
  }
}

test('single, paired, triptych and private artwork render in square and portrait without distorted images or private fields', async () => {
  Object.assign(globalThis, { Image: ImageFixture, Path2D: class {}, document: {} })
  for (const zh of [true, false])
    for (const n of [1, 2, 3])
      for (const fit of [true, false])
        for (const format of ['portrait', 'square'] as const)
          for (const layout of ['cover', 'spread', 'colors'] as const) {
            const selection = picks.slice(0, n)
            const { info } = cardProfile(target, picks, zh)
            const cv = new Surface()
            const options: CardOptions = { layout, format, dark: zh, fit }
            const visible = visiblePicks(layout, selection)
            const images = await loadCardImages(layout, selection)
            assert.equal(images.length, visible.length)
            paintCard(cv as unknown as HTMLCanvasElement, info, options, selection, images)
            assert.deepEqual([cv.width, cv.height], cardSizes[format])
            assert.deepEqual(cv.images, visible.map(path))
            assert.ok(cv.copy.includes(info.line))
            assert.ok(info.palette.every((c) => cv.copy.includes(c.toUpperCase())))
            for (const a of picks) {
              assert.equal(
                cv.copy.some((s) => s.includes(a.credit)),
                visible.includes(a),
              )
              assert.equal(
                cv.copy.some((s) => s.includes(a.id) || s.includes(a.url)),
                false,
              )
            }
          }
})

test('image-free mode never loads images, even with missing fonts and a failed image decoder', async () => {
  let requests = 0
  Object.assign(globalThis, {
    Image: class {
      async decode() {
        requests++
        throw new Error('Broken image')
      }
    },
    document: {
      fonts: {
        load: async () => {
          throw new Error('No font')
        },
      },
    },
    Path2D: class {},
  })
  assert.deepEqual(await loadCardImages('colors', picks), [])
  assert.equal(requests, 0)
  await assert.rejects(loadCardImages('cover', picks), /Broken image/)
  const cv = new Surface() as unknown as HTMLCanvasElement
  const { info } = cardProfile(target, picks, true)
  const options: CardOptions = { layout: 'cover', format: 'square', dark: false, fit: true }
  assert.throws(() => paintCard(cv, info, options, picks, []), /Missing artwork/)
  assert.throws(() => paintCard(cv, info, options, picks, [new Image()]), /Image unavailable/)
  assert.doesNotThrow(() => paintCard(cv, info, { ...options, layout: 'colors' }, picks, []))
})

test('the dialog renders in both languages with one work, an empty collection, or multiple pages of picks', () => {
  for (const zh of [true, false])
    for (const positive of [[], picks.slice(0, 1), all]) {
      const html = renderToStaticMarkup(
        createElement(ShareCard, { zh, target, positive, close() {} }),
      )
      assert.ok(html.includes(zh ? '制作分享卡' : 'Make a share card'))
      if (!positive.length) assert.doesNotMatch(html, /<canvas/)
      else {
        assert.match(html, /<canvas/)
        assert.ok(html.includes(zh ? '无图色谱' : 'Colors only'))
        assert.ok(html.includes(zh ? '保存分享卡 PNG' : 'Save card as PNG'))
        assert.equal(html.includes(zh ? '下一组' : 'Next'), positive.length > 6)
      }
    }
})

test('download serializes the current preview canvas only as PNG and rejects a failed encoder', async () => {
  const saved: string[] = []
  const link = {
    download: '',
    href: '',
    click() {
      saved.push(this.download)
    },
    remove() {},
  }
  Object.assign(globalThis, {
    document: {
      createElement: (tag: string) => {
        assert.equal(tag, 'a')
        return link
      },
      body: { appendChild() {} },
    },
    window: {
      setTimeout(cb: () => void) {
        cb()
      },
    },
  })
  const preview = {
    toBlob(callback: BlobCallback, type: string) {
      assert.equal(type, 'image/png')
      callback(new Blob(['canvas'], { type }))
    },
  }
  await downloadPNG(preview as HTMLCanvasElement, 'Quiet Minimalist square')
  assert.deepEqual(saved, ['TasteDNA-Quiet Minimalist square.png'])
  await assert.rejects(
    downloadPNG(
      {
        toBlob(cb: BlobCallback) {
          cb(null)
        },
      } as HTMLCanvasElement,
      'failed',
    ),
    /Export failed/,
  )
  assert.equal(saved.length, 1)
})
