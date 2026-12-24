import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { stylePrototypes, byId, path } from '../lib/gallery'
import { paperInk } from '../lib/coverArt'
import { persona } from '../lib/persona'
import {
  cardProfile,
  cardSizes,
  paintCard,
  printCaption,
  shareablePNG,
  visiblePicks,
  type CardOptions,
} from '../lib/shareCard'
require.extensions['.css'] = () => {}
const ShareCard = (require('../app/ShareCard') as typeof import('../app/ShareCard')).default
const works = ['r136510', 'g9367027', 'n61058', 'l10028'].map((id) => byId[id])

test('a short caption removes controls, bidi overrides and incomplete surrogates without breaking ordinary Unicode text', () => {
  assert.equal(printCaption('  昏黄\r\n\u0001\u202e    🌿 \u2066  '), '昏黄 🌿')
  assert.equal(printCaption('🎈'.repeat(33)), '🎈'.repeat(32))
  assert.equal(printCaption('x'.repeat(63) + '🎈'), 'x'.repeat(63))
  assert.equal(printCaption('  '), '')
})

test('persona entry shows the right style in the right language and three print sizes, without changing other card defaults', () => {
  const target = stylePrototypes[0][2].map((x) => x / 10)
  for (const zh of [true, false]) {
    const props = { zh, target, positive: works, close() {} }
    const html = renderToStaticMarkup(createElement(ShareCard, { ...props, personaFirst: true }))
    const identity = persona(target, zh)
    assert.ok(html.includes(identity.title))
    assert.ok(html.includes(identity.subtitle))
    assert.ok(html.includes(zh ? '保存海报 PNG' : 'Save poster as PNG'))
    assert.ok(['1:1', '3:4', '9:16'].every((x) => html.includes(x)))
    const standard = renderToStaticMarkup(createElement(ShareCard, props))
    assert.ok(!standard.includes('sc-draft'))
    assert.ok(!standard.includes(identity.subtitle))
  }
})

class Print {
  width = 0
  height = 0
  font = ''
  fillStyle = ''
  textAlign = ''
  text: string[] = []
  petals: string[] = []
  images: string[] = []
  ink: string[] = []
  paper = ''
  getContext() {
    return this
  }
  save() {}
  restore() {}
  translate() {}
  rotate() {}
  scale() {}
  beginPath() {}
  arc() {}
  stroke() {}
  fill() {
    this.petals.push(this.fillStyle)
  }
  fillRect() {
    if (!this.paper) this.paper = this.fillStyle
  }
  measureText(s: string) {
    return { width: Array.from(s).length * this.size }
  }
  get size() {
    return Number(this.font.match(/([0-9.]+)px/)?.[1])
  }
  fillText(s: string, x: number, y: number, max: number) {
    const width = Math.min(max, this.measureText(s).width)
    const left = x - (this.textAlign === 'right' ? width : 0)
    assert.ok(left >= 0 && left + width <= this.width)
    assert.ok(this.size > 0 && y - this.size > 0 && y + this.size * 0.3 < this.height)
    this.text.push(s)
    this.ink.push(this.fillStyle)
  }
  drawImage(im: HTMLImageElement, ...coords: number[]) {
    const [x, y, w, h] = coords.slice(-4)
    const [sx, sy, sw, sh] =
      coords.length === 8 ? coords : [0, 0, im.naturalWidth, im.naturalHeight]
    const inset = this.height === 2560 ? 120 : 0
    assert.ok(
      sx >= 0 &&
        sy >= 0 &&
        sx + sw <= im.naturalWidth + 0.001 &&
        sy + sh <= im.naturalHeight + 0.001,
    )
    assert.ok(
      x >= -0.001 &&
        x + w <= 1440.001 &&
        y >= 151.999 + inset &&
        y + h <= this.height - inset - 517.999,
    )
    assert.ok(Math.abs(sw / sh - w / h) < 1e-6)
    this.images.push(im.src)
  }
}

test('every persona keeps the selected artwork undistorted, shows only its credit, and uses the matching palette and contrast in all formats', () => {
  Object.assign(globalThis, { Path2D: class {} })
  assert.deepEqual(cardSizes.story, [1440, 2560])
  assert.deepEqual(visiblePicks('persona', works), [works[0]])
  for (const [, , coordinates] of stylePrototypes)
    for (const zh of [true, false]) {
      const target = coordinates.map((x) => x / 10)
      const { info, choices } = cardProfile(target, works, zh)
      const primary = choices[0]
      const image = {
        naturalWidth: primary.w,
        naturalHeight: primary.h,
        src: path(primary),
      } as HTMLImageElement
      for (const format of ['portrait', 'square', 'story'] as const)
        for (const fit of [true, false]) {
          const cv = new Print()
          const swatch = fit ? 0 : info.palette.length - 1
          const options: CardOptions = {
            layout: 'persona',
            format,
            dark: false,
            fit,
            swatch,
            caption: fit ? '我的新海报' : '水'.repeat(64),
          }
          paintCard(cv as unknown as HTMLCanvasElement, info, options, choices, [image])
          assert.deepEqual([cv.width, cv.height], cardSizes[format])
          assert.deepEqual(cv.images, [path(primary)])
          assert.ok(cv.text.includes(info.title) && cv.text.includes(info.line))
          assert.ok(cv.text.includes(primary.credit))
          assert.ok(cv.text.join('').includes(options.caption!))
          assert.ok(!cv.text.includes(info.subtitle))
          assert.ok(
            !choices.some(
              (a) => cv.text.join('').includes(a.id) || cv.text.join('').includes(a.url),
            ),
          )
          assert.equal(cv.paper, info.palette[swatch])
          assert.ok(cv.ink.every((c) => c === paperInk(cv.paper)))
          assert.deepEqual(cv.petals, [...info.palette, ...info.palette])
        }
    }
})

test('native sharing only offers the canvas pixels as a generically named PNG after a positive capability check', async () => {
  const cv = {
    toBlob(cb: BlobCallback, type: string) {
      assert.equal(type, 'image/png')
      cb(new Blob(['preview'], { type }))
    },
  } as HTMLCanvasElement
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  let allowed = false
  let shares = 0
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      share() {
        shares++
      },
      canShare(payload: ShareData) {
        assert.deepEqual(Object.keys(payload), ['files'])
        assert.equal(payload.files?.length, 1)
        return allowed
      },
    },
  })
  try {
    assert.equal(await shareablePNG(cv, 'story'), undefined)
    allowed = true
    const file = await shareablePNG(cv, 'story')
    assert.ok(file)
    assert.equal(file.type, 'image/png')
    assert.equal(file.name, 'TasteDNA-story.png')
    assert.equal(await file.text(), 'preview')
    assert.equal(
      await shareablePNG(
        {
          toBlob(cb: BlobCallback) {
            cb(null)
          },
        } as HTMLCanvasElement,
        'story',
      ),
      undefined,
    )
    assert.equal(shares, 0)
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else Reflect.deleteProperty(globalThis, 'navigator')
  }
})
