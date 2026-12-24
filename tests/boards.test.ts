import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { all } from '../lib/gallery'
import {
  frames,
  moveFrame,
  pageFrames,
  parseBoardTags,
  resizeFrame,
  saveFrames,
  templates,
  type Template,
} from '../lib/boards'
import { pdfBlob } from '../lib/pdf'

test('board tags preserve phrases, remove duplicates, reject overflow and strip NUL', () => {
  assert.deepEqual(parseBoardTags('  #蓝调 ， SOFT light,soft light ; 蓝调、 水\0面 , ,'), {
    tags: ['蓝调', 'SOFT light', '水面'],
    error: null,
  })
  assert.equal(parseBoardTags('🌙'.repeat(8)).error, null)
  assert.equal(parseBoardTags('🌙'.repeat(8) + 'a').error, 'length')
  assert.equal(parseBoardTags('a,b,c,d,e,f,g,h,i').error, 'count')
  assert.deepEqual(parseBoardTags(' , ; , #,  ,，'), { tags: [], error: null })
})
test('all six templates keep every image on the page from 1–6 items', () => {
  const styles = Object.keys(templates) as Template[]
  assert.equal(styles.length, 6)
  for (const template of styles) {
    for (let n = 1; n <= 6; n++) {
      for (let k = 0; k < all.length; k += 6) {
        const items = all.slice(k, k + n)
        const boxes = frames(items, template)
        assert.deepEqual(
          boxes.map((b) => b.index),
          items.map((_, i) => i),
        )
        for (const { x, y, w, h } of boxes) {
          assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0)
          assert.ok(x + w <= 1.0000001 && y + h <= 1.0000001)
        }
      }
    }
  }
  assert.throws(() => frames([], 'film'))
  assert.throws(() => frames(all, 'story'))
})
test('free canvas position, scale and stacking survive pagination, edits and page resets', () => {
  const items = all.slice(0, 6)
  const initial = pageFrames(items, 0)
  const first = moveFrame(resizeFrame(initial[0], 0.52), 1, -1)
  assert.equal(first.x, 1 - first.w)
  assert.equal(first.y, 0)
  const modified = [...initial.slice(1), first]
  const page1 = saveFrames(0, modified)!
  const page2 = saveFrames(1, initial, page1)!
  assert.equal(page2.length, 12)
  assert.deepEqual(saveFrames(1, [], page2), page1)
  assert.equal(saveFrames(0, [], page1), undefined)
  const restored = pageFrames(items, 0, JSON.parse(JSON.stringify(page2)))
  assert.equal(restored.at(-1)?.index, 0)
  assert.deepEqual(saveFrames(0, restored), page1)
  const moved = pageFrames(items.slice(0, 2), 0, page2)
  assert.equal(moved.length, 2)
  assert.deepEqual(moved.at(-1), restored.at(-1))
  const last = Math.floor((all.length - 1) / 6)
  const endFrames = pageFrames(all.slice(last * 6), last)
  assert.deepEqual(
    saveFrames(last, endFrames)!.map(([i]) => i),
    all.slice(last * 6).map((_, n) => last * 6 + n),
  )
  for (const width of [0.01, 0.33, 0.63, 1.8]) {
    for (const [slot, x, y, w, h, z] of saveFrames(
      23,
      initial.map((b) => moveFrame(resizeFrame(b, width), 10, 10)),
    )!) {
      assert.ok([slot, x, y, w, h, z].every(Number.isInteger))
      assert.ok(slot >= 138 && slot < 144 && x >= 0 && y >= 0 && x + w <= 10000 && y + h <= 10000)
      assert.ok(w >= 1600 && h >= 1600 && z >= 0 && z <= 5)
    }
  }
})
test('PDF accepts streamed image pages and all byte offsets resolve to the right PDF objects', async () => {
  const jpeg = await sharp('public/art/' + all[0].id + '.webp')
    .resize(60, 80)
    .jpeg()
    .toBuffer()
  const image = new Blob([Uint8Array.from(jpeg)], { type: 'image/jpeg' })
  const canvas = {
    width: 60,
    height: 80,
    toBlob(callback: BlobCallback) {
      callback(image)
    },
  } as HTMLCanvasElement
  const pageCount = Math.ceil(all.length / 6)
  async function* pages() {
    for (let n = 0; n < pageCount; n++) yield canvas
  }
  const blob = await pdfBlob(pages())
  assert.equal(blob.type, 'application/pdf')
  const bytes = Buffer.from(await blob.arrayBuffer())
  const raw = bytes.toString('latin1')
  assert.ok(raw.startsWith('%PDF-1.4'))
  assert.equal(raw.match(/\/Type \/Page\b/g)?.length, pageCount)
  assert.equal(raw.match(/\/DCTDecode/g)?.length, pageCount)
  assert.ok(raw.includes('/Type /Pages /Count ' + pageCount + ' '))
  const offset = Number(raw.match(/startxref\n(\d+)\n%%EOF\n$/)?.[1])
  const lines = raw.slice(offset).split('\n')
  assert.equal(lines[0], 'xref')
  const count = 3 + 3 * pageCount
  assert.equal(lines[1], '0 ' + count)
  for (let n = 1; n < count; n++) {
    const start = Number(lines[2 + n].slice(0, 10))
    assert.ok(raw.startsWith(n + ' 0 obj\n', start))
  }
  assert.ok(bytes.includes(jpeg))
  await assert.rejects(pdfBlob([]))
  await assert.rejects(
    pdfBlob([
      {
        width: 30,
        height: 30,
        toBlob(callback: BlobCallback) {
          callback(null)
        },
      } as HTMLCanvasElement,
    ]),
  )
})
