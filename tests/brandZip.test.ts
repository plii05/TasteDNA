import assert from 'node:assert/strict'
import test from 'node:test'
import { brandZip } from '../lib/brandZip'

test('Brand ZIP stores the original bytes and points each directory entry to the correct local header', async () => {
  const files = [
    'wallpaper.png',
    'social.png',
    'poster.png',
    'portfolio.png',
    'guide.html',
    'brand.json',
  ].map((name, i) => ({
    name,
    data: new Blob([
      i === 0
        ? '123456789'
        : i === 1
          ? ''
          : i === 2
            ? new Uint8Array(270241).fill(238)
            : name + '潮汐手记',
    ]),
  }))
  const zip = await brandZip(files)
  assert.equal(zip.type, 'application/zip')
  const b = Buffer.from(await zip.arrayBuffer())
  const end = b.length - 22
  assert.equal(b.readUInt32LE(end), 0x06054b50)
  assert.equal(b.readUInt16LE(end + 10), files.length)
  const start = b.readUInt32LE(end + 16)
  assert.equal(start + b.readUInt32LE(end + 12), end)
  let pos = start,
    offset = 0
  for (const { name, data } of files) {
    assert.equal(b.readUInt32LE(pos), 0x02014b50)
    assert.equal(b.readUInt32LE(pos + 42), offset)
    assert.equal(b.readUInt32LE(offset), 0x04034b50)
    assert.equal(b.readUInt16LE(offset + 8), 0)
    const crc = b.readUInt32LE(pos + 16)
    assert.equal(crc, b.readUInt32LE(offset + 14))
    if (name === 'wallpaper.png') assert.equal(crc, 0xcbf43926)
    if (name === 'social.png') assert.equal(crc, 0)
    assert.equal(b.readUInt32LE(offset + 18), data.size)
    assert.equal(b.readUInt32LE(pos + 24), data.size)
    const n = b.readUInt16LE(pos + 28)
    assert.equal(b.toString('utf8', pos + 46, pos + 46 + n), name)
    assert.equal(b.toString('utf8', offset + 30, offset + 30 + n), name)
    offset += 30 + n
    assert.deepEqual(b.subarray(offset, offset + data.size), Buffer.from(await data.arrayBuffer()))
    offset += data.size
    pos += 46 + n
  }
  assert.equal(pos, end)
  assert.equal(offset, start)
})

test('Brand ZIP rejects empty, unsafe or colliding paths and files that would exceed ZIP32', async () => {
  const data = new Blob()
  await assert.rejects(brandZip([]))
  for (const name of ['../test.json', 'a/b.html', 'a\\b.png', ' ', 'script.', 'A.PNG'])
    await assert.rejects(
      brandZip([
        { name: 'a.png', data },
        { name, data },
      ]),
    )
  await assert.rejects(
    brandZip([{ name: 'large.png', data: { size: 0xffffffff } as Blob }]),
    RangeError,
  )
})
