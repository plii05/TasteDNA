import test from 'node:test'
import assert from 'node:assert/strict'
import { all, attribution, byId } from '../lib/gallery'
import { coverSizes, type Format } from '../lib/coverArt'
import { newBook, type Book } from '../lib/book'
import { pageCount, pageTitle, renderPage, saveBookPDF } from '../lib/bookPages'
import { boardColors } from '../lib/poster'

const ids = all.map((a) => a.id)
const book = newBook('潮汐', ids.slice(0, 24))
book.intro = '风落在这里。'.repeat(40)
book.cover.ids = ids.slice(24, 27)
book.cover.brand = false

test('page numbers follow the photo sequence, omitting blank introductions', async () => {
  const simple = { ...newBook('One', [ids[0]]), intro: '  ' }
  assert.equal(pageCount(simple), 3)
  assert.deepEqual(
    [0, 1, 2].map((i) => pageTitle(simple, false, i)),
    ['Cover', 'Work 01', 'Credits'],
  )
  assert.equal(pageCount(book), 27)
  assert.equal(pageTitle(book, true, 1), '序言')
  assert.equal(pageTitle(book, true, 25), '作品 24')
  for (const i of [NaN, 1.5, -1, 27]) {
    assert.throws(() => pageTitle(book, true, i), RangeError)
    await assert.rejects(renderPage(book, true, i), RangeError)
  }
  await assert.rejects(renderPage(book, true, 1, 0), RangeError)
})

// Collect drawing commands without a browser. Use one em per character to
// stress the space reserved for captions, names and unbroken strings.
class Photo {
  src = ''
  naturalWidth = 0
  naturalHeight = 0
  async decode() {
    const id = this.src.slice(4, -5)
    this.naturalWidth = byId[id].w
    this.naturalHeight = byId[id].h
  }
}
class Surface {
  width = 0
  height = 0
  sx = 1
  sy = 1
  text: string[] = []
  font = ''
  textAlign = ''
  photos: string[] = []
  getContext() {
    return this
  }
  scale(x: number, y: number) {
    this.sx = x
    this.sy = y
  }
  save() {}
  restore() {}
  bounds(x: number, y: number, w: number, h: number) {
    assert.ok(x >= -0.001 && y >= -0.001 && w > 0 && h > 0)
    assert.ok((x + w) * this.sx <= this.width + 0.001 && (y + h) * this.sy <= this.height + 0.001)
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.bounds(x, y, w, h)
  }
  drawImage(image: Photo | Surface, ...args: number[]) {
    const [x, y, w, h] = args.slice(-4)
    this.bounds(x, y, w, h)
    if (image instanceof Photo && args.length === 4) {
      assert.ok(Math.abs(w / h - image.naturalWidth / image.naturalHeight) < 1e-6)
      this.photos.push(image.src)
    }
  }
  get size() {
    return Number(this.font.match(/([0-9.]+)px/)?.[1])
  }
  measureText(s: string) {
    return { width: Array.from(s).length * this.size }
  }
  fillText(s: string, x: number, y: number, max: number) {
    const width = Math.min(this.measureText(s).width, max)
    const offset = this.textAlign === 'right' ? width : this.textAlign === 'center' ? width / 2 : 0
    this.bounds(x - offset, y - this.size / 2, width, this.size)
    this.text.push(s)
  }
  toBlob(cb: BlobCallback) {
    cb(new Blob(['fixture'], { type: 'image/jpeg' }))
  }
}
const canvas = async (b: Book, i: number, max = 840) =>
  (await renderPage(b, true, i, max)) as unknown as Surface
const formats = Object.keys(coverSizes) as Format[]
// A long credit can wrap in portrait mode. Compare its words across drawing commands.
const compact = (text: string) => text.replace(/\s+/g, '')

test('all formats preserve the art, long copy and every creator, including the separate cover credits', async (t) => {
  const surfaces: Surface[] = []
  function createElement(tag: string) {
    if (tag === 'a') return { click() {}, remove() {} }
    assert.equal(tag, 'canvas')
    const element = new Surface()
    surfaces.push(element)
    return element
  }
  Object.assign(globalThis, {
    document: { createElement, body: { appendChild() {} } },
    Image: Photo,
    window: { setTimeout: (fn: () => void) => fn() },
  })
  t.after(() => {
    for (const k of ['document', 'Image', 'window']) Reflect.deleteProperty(globalThis, k)
  })
  const extreme = all.slice().sort((a, b) => a.w / a.h - b.w / b.h)
  const order = [extreme[0].id, extreme[1].id, extreme.at(-1)!.id]
  const captions = Object.fromEntries(
    order.map((id, i) => [id, ['橘色。', '🏮', 'A'][i].repeat([40, 60, 120][i])]),
  )
  for (const [n, format] of formats.entries()) {
    const b: Book = {
      ...book,
      theme: (['paper', 'linen', 'night'] as const)[n],
      cover: { ...book.cover, format, title: '海'.repeat(64) },
    }
    const [w, h] = coverSizes[format]
    const front = await canvas(b, 0)
    assert.equal(Math.max(front.width, front.height), 840)
    assert.ok(Math.abs(front.width / front.height - w / h) < 0.002)
    const preface = await canvas(b, 1)
    assert.ok(preface.text.join('').endsWith(b.cover.title + b.intro))
    const credits = await canvas(b, 26)
    const entries = [
      ...b.cover.ids.map((id, i) => '封' + (i + 1) + attribution(byId[id])),
      ...b.order.map((id, i) => String(i + 1).padStart(2, '0') + attribution(byId[id])),
    ]
    assert.equal(compact(credits.text.slice(2, -5).join('')), compact(entries.join('')))
    assert.deepEqual(
      credits.text.slice(-5),
      boardColors([...b.cover.ids, ...b.order].map((id) => byId[id])).map((c) => c.toUpperCase()),
    )
    for (const [j, id] of order.entries()) {
      const sample = { ...b, order, captions }
      const photo = await canvas(sample, j + 2)
      assert.deepEqual(photo.photos, ['art/' + id + '.webp'])
      assert.ok(photo.text.join('').includes(captions[id]))
      assert.ok(compact(photo.text.join('')).includes(compact(attribution(byId[id]))))
      const print = await canvas(sample, j + 2, 1800)
      assert.deepEqual(print.text, photo.text)
    }
  }
  await t.test(
    'mixed books identify the museum, design archive and Burst with each work’s actual license',
    async () => {
      const art = all.find((a) => a.cat === 'art')!
      const print = all.find((a) => a.source === 'Artvee')!
      const design = all.find((a) => a.source?.startsWith('Cooper Hewitt'))!
      const life = all.find((a) => a.cat === 'life' && a.license === 'CC0')!
      const legacy = all.find((a) => !a.source)!
      const mixed = newBook('Collection', [art.id, print.id, life.id, legacy.id])
      mixed.cover.ids = [design.id]
      const sources = [
        art.credit + ' · The Cleveland Museum of Art · CC0',
        print.credit + ' · Artvee · Public domain',
        life.credit + ' · Burst · CC0',
        legacy.credit + ' · Burst',
      ]
      for (const format of formats) {
        mixed.cover.format = format
        const last = await canvas(mixed, pageCount(mixed) - 1)
        const index = compact(last.text.join(''))
        assert.ok(
          index.includes(
            compact(design.credit + ' · Cooper Hewitt, Smithsonian Design Museum · CC0'),
          ),
        )
        for (const [i, credit] of sources.entries()) {
          assert.ok(index.includes(compact(credit)))
          const page = await canvas(mixed, i + 1)
          assert.ok(compact(page.text.join('')).endsWith(compact(credit)))
        }
        assert.ok(!index.includes('Burst·Burst'))
      }
    },
  )
  await t.test('PDF streams the pages in reading order and releases each surface', async () => {
    surfaces.length = 0
    const progress: number[] = []
    await saveBookPDF(book, false, (n, total) => {
      assert.equal(total, 27)
      assert.ok(surfaces.every((s) => s.width === 0 && s.height === 0))
      progress.push(n)
    })
    assert.deepEqual(
      progress,
      Array.from({ length: 27 }, (_, i) => i + 1),
    )
    assert.ok(surfaces.every((s) => s.width === 0 && s.height === 0))
  })
})
