import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { metadata, prepare, correction } from './studio-cms.mjs'
const row = {
  file: 'item.png',
  cat: 'art',
  source: 'test',
  credit: 'test',
  title: 'Blue',
  zh: '蓝色',
  tags: ['blue'],
  url: 'https://example.com/image',
  license: 'Test fixture',
}
test('reject missing rights, unsafe provenance, directory traversal and unrecognized categories', () => {
  metadata(row)
  for (const bad of [
    { credit: ' ' },
    { license: 'unknown' },
    { url: 'javascript:alert(1)' },
    { file: '../wrong.png' },
    { cat: 'x' },
    { tags: ['#000'] },
    { other: 3 },
  ])
    assert.throws(() => metadata({ ...row, ...bad }))
})
test('normalized preview strips metadata, rejects duplicates, binds review to the edit', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const write = (rows) => fs.writeFile(path.join(dir, 'batch.json'), JSON.stringify(rows))
  await sharp({ create: { width: 460, height: 360, channels: 3, background: '#0099bb' } })
    .withMetadata()
    .png()
    .toFile(path.join(dir, row.file))
  await write([row])
  const { token, pending } = await prepare(dir, [])
  const { item, data, thumb } = pending[0]
  assert.equal((await sharp(data).metadata()).exif, undefined)
  assert.equal((await sharp(thumb).metadata()).width, 320)
  assert.equal(item.palette.length, 5)
  assert.equal(item.layout.length, 16)
  await assert.rejects(prepare(dir, [item]), /Duplicate/)
  await write([{ ...row, title: 'Updated' }])
  assert.notEqual((await prepare(dir, [])).token, token)
  await write([row, row])
  await assert.rejects(prepare(dir, []), /Duplicate/)
})
test('approved metadata corrections preserve binaries and reject invalid batch edits', () => {
  const before = [{ ...row, id: 'p1', digest: 'keep', review: 'v1' }]
  const changes = [{ id: 'p1', credit: 'Original artist' }]
  const review = correction(before, changes)
  assert.equal(review.rows[0].after.digest, 'keep')
  assert.equal(review.rows[0].after.credit, 'Original artist')
  assert.equal(before[0].credit, 'test')
  assert.notEqual(correction([{ ...before[0], review: 'v2' }], changes).token, review.token)
  for (const edit of [
    { id: 'p1', digest: 'new' },
    { id: 'p1', license: '' },
    { id: 'bad', title: 'changed' },
  ])
    assert.throws(() => correction(before, [edit]))
  assert.throws(() => correction(before, [...changes, ...changes]))
})
