import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, path, tags, workTitle } from '../lib/gallery'
import index from '../lib/reference-index.json'
import { side, maxBytes } from '../lib/reference'
import { inspect, fromGallery } from '../app/readVisual'
require.extensions['.css'] = () => {}
const { default: VisualReference, referenceChoices } =
  require('../app/VisualReference') as typeof import('../app/VisualReference')

const city = byId.p4572
const options = { positive: [city], hidden: [], muted: [], change: () => {} }
test('the reference picker opens with eight distinct domains and filters the full gallery and deduplicated likes alike', () => {
  const { gallery } = referenceChoices([], [], [])
  assert.equal(new Set(gallery.map((a) => a.id)).size, all.length)
  assert.equal(gallery.length, all.length)
  assert.equal(new Set(gallery.slice(0, 8).map((a) => a.cat)).size, 8)
  const muted = tags(gallery[1])[0]
  const shown = referenceChoices([...gallery, ...gallery], [city.id], [muted])
  assert.ok(shown.gallery.length > 8)
  assert.ok(shown.gallery.every((a) => a !== city && !tags(a).includes(muted)))
  assert.deepEqual(shown.likes, shown.gallery)
})

test('sample selection reuses the original index and offline path, keeps one file input and skips hidden previews', async () => {
  const value = fromGallery(city)
  assert.equal(value.data, index.p4572)
  assert.deepEqual(await inspect({ example: city }, new AbortController().signal), value)
  assert.equal(value.preview, path(city))
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(createElement(VisualReference, { ...options, zh, value }))
    assert.ok(html.includes(zh ? '移除参考图' : 'Remove reference'))
    assert.ok(html.includes(zh ? '替换图片' : 'Replace image'))
    assert.ok(html.includes(zh ? '仅在本机处理' : 'On-device only'))
    assert.ok(html.includes(workTitle(city, zh)))
    assert.ok(html.includes('15 MB'))
    assert.ok(html.includes(value.data.palette[0].hex))
    assert.match(html, /accept="image\/jpeg,image\/png,image\/webp"/)
    assert.doesNotMatch(html, /multiple=/)
    const empty = renderToStaticMarkup(
      createElement(VisualReference, { ...options, zh, value, hidden: all.map((a) => a.id) }),
    )
    assert.ok(!empty.includes(path(city)))
    assert.ok(empty.includes(zh ? '添加参考图' : 'Add reference'))
    assert.doesNotMatch(empty, /vr33-select|vr33-current|vr33-stack/)
  }
})

test('rejects oversized, spoofed and aborted references before decoding', async () => {
  const submit = (file: File) => inspect({ file }, new AbortController().signal)
  assert.equal(
    await submit(new File(['<svg>fake file</svg>'], 'photo.jpg', { type: 'image/jpeg' })),
    'format',
  )
  assert.equal(await submit({ size: maxBytes + 1 } as File), 'size')
  const request = new AbortController()
  request.abort()
  await assert.rejects(inspect({ example: city }, request.signal), { name: 'AbortError' })
})

function stub(t: TestContext, key: string, value: unknown) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { value, writable: true, configurable: true })
  t.after(() => {
    if (saved) Object.defineProperty(globalThis, key, saved)
    else Reflect.deleteProperty(globalThis, key)
  })
}
test('a local upload retains measured pixels and a bounded JPEG only, releasing object URLs on success, transparency and cancellation', async (t) => {
  const file = new File(
    [Uint8Array.from(readFileSync('public/art/p4572.webp'))],
    'private-photo.webp',
  )
  let blank = false,
    abort = false
  const controller = new AbortController()
  const released = t.mock.method(URL, 'revokeObjectURL')
  class ImageStub {
    src = ''
    naturalWidth = 2400
    naturalHeight = 1200
    removeAttribute(name: string) {
      assert.equal(name, 'src')
    }
    async decode() {
      assert.ok(this.src.startsWith('blob:'))
      if (abort) controller.abort()
    }
  }
  stub(t, 'Image', ImageStub)
  stub(t, 'document', {
    createElement: (tag: string) => {
      assert.equal(tag, 'canvas')
      return {
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage() {},
          fillRect() {},
          getImageData: () => ({
            data: new Uint8ClampedArray(side * side * 4).fill(blank ? 0 : 255),
          }),
        }),
        toDataURL(type: string) {
          assert.equal(type, 'image/jpeg')
          assert.equal(this.width, 1080)
          assert.equal(this.height, 540)
          return 'data:image/jpeg;base64,ZW1wdHk='
        },
      }
    },
  })
  const read = () => inspect({ file }, controller.signal)
  const loaded = await read()
  assert.ok(typeof loaded !== 'string')
  assert.deepEqual(Object.keys(loaded).sort(), ['data', 'preview'])
  assert.deepEqual(loaded.data.palette, [{ hex: '#ffffff', weight: 1 }])
  assert.doesNotMatch(JSON.stringify(loaded), /private-photo|blob:/)
  blank = true
  assert.equal(await read(), 'empty')
  abort = true
  await assert.rejects(read(), { name: 'AbortError' })
  assert.equal(released.mock.callCount(), 3)
})
