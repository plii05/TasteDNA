import assert from 'node:assert/strict'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { sampleBooks, sampleSlugs } from '../lib/bookSamples'
import { newBook } from '../lib/book'
import { all } from '../lib/gallery'
import { readerPhoto } from '../lib/reader'
import { pageCount } from '../lib/bookPages'
import { editionKey, editionUrl, readerHash, printableCopy, openEdition } from '../lib/bookShare'

test('public samples resolve every page in both languages without any local board', async () => {
  assert.equal(new Set(sampleSlugs).size, 3)
  for (const zh of [true, false]) {
    const samples = sampleBooks(zh)
    for (const [i, book] of samples.entries()) {
      for (let n = 0; n < pageCount(book); n++) {
        const key = sampleSlugs[i]
        assert.deepEqual(await openEdition(readerHash(key, n, zh)), { key, book, index: n, zh })
      }
    }
  }
  const example = await openEdition('#read/low-tide/3')
  assert.equal(example?.book.cover.title, '退潮以后')
  assert.equal(readerPhoto(example!.book, example!.index), 'p7523')
})

test('snapshot contains only the book, retains the exact page and cannot change with subsequent edits', async () => {
  const book = sampleBooks(true)[1]
  book.cover.title = '私家画册 · 🌙'
  book.intro = '我的序言'
  const key = await editionKey(book)
  const url = editionUrl('https://example.org/path/?ref=personal#books/private-board', key, 6, true)
  assert.match(url, /^https:\/\/example.org\/path\/#read\/[zb]1\.[A-Za-z0-9_-]+\/7$/)
  assert.ok(url.length < 2000)
  assert.throws(() => editionUrl('file:///home/me/photo.html', key, 6, true))
  const opened = await openEdition(new URL(url).hash)
  assert.deepEqual(opened?.book, book)
  assert.equal(opened?.index, 6)
  book.cover.title = 'edited'
  assert.equal(opened?.book.cover.title, '私家画册 · 🌙')
  assert.deepEqual(await openEdition(new URL(url).hash), opened)
  await assert.rejects(editionKey({ ...book, note: 'private' } as typeof book))
})

test('omitting book text strips all user text and remaps the selected photo or credits', async () => {
  const book = sampleBooks(true)[0]
  for (let i = 0; i < pageCount(book); i++) {
    const result = printableCopy(book, i, false)
    assert.equal(result.index, Math.max(0, i - 1))
    assert.equal(readerPhoto(result.book, result.index), readerPhoto(book, i))
    const key = await editionKey(result.book)
    const direct = await openEdition(readerHash(key, result.index, false))
    assert.deepEqual(direct?.book.captions, {})
    assert.equal(direct?.book.intro, '')
    assert.equal(direct?.book.cover.title, '')
    assert.equal(direct?.book.cover.subtitle, '')
    assert.equal(direct?.zh, false)
  }
  assert.equal(printableCopy({ ...book, intro: '' }, 2, false).index, 2)
  assert.equal(book.cover.title, '退潮以后')
  assert.throws(() => printableCopy(book, -1, false))
})

test('largest legal edition with multilingual text, separate cover photos and captions round-trips', async () => {
  const book = newBook(
    '潮'.repeat(64),
    all.slice(0, 24).map((a) => a.id),
  )
  book.cover.ids = all.slice(27, 30).map((a) => a.id)
  book.cover.subtitle = '夜'.repeat(64)
  book.intro = '城'.repeat(240)
  book.captions = Object.fromEntries(
    book.order.map((id, i) => [id, String.fromCodePoint(0x4e00 + i).repeat(120)]),
  )
  const key = await editionKey(book)
  assert.deepEqual((await openEdition(readerHash(key, 26, true)))?.book, book)
  assert.equal(await openEdition(readerHash(key, 27, true)), null)
  const plain = 'b1.' + Buffer.from(JSON.stringify(book)).toString('base64url')
  assert.deepEqual((await openEdition(readerHash(plain, 0, true)))?.book, book)
})

test('invalid, truncated, oversized and out-of-range shares never become editable data', async () => {
  const book = sampleBooks(true)[2]
  const key = await editionKey(book)
  const badData = [
    'not a book',
    { ...book, order: ['unknown'] },
    { ...book, cover: { ...book.cover, src: 'other' } },
    { ...book, intro: 'x'.repeat(241) },
  ]
  for (const data of badData) {
    const raw = Buffer.from(JSON.stringify(data)).toString('base64url')
    assert.equal(await openEdition('#read/b1.' + raw + '/1'), null)
  }
  const overflow = gzipSync(' '.repeat(30000) + JSON.stringify(book)).toString('base64url')
  for (const hash of [
    '#books/set-34',
    '#read/low-tide/0',
    '#read/low-tide/10',
    '#read/low-tide/2/a',
    '#read/unknown/3',
    '#read/low-tide/1?x',
    'x'.repeat(40000),
    readerHash(key.slice(0, -3), 0, true),
    '#read/z1.' + overflow + '/1',
  ]) {
    assert.equal(await openEdition(hash), null)
  }
})
