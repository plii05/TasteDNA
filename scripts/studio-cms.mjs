// Staging stays outside public/. The reviewer signs off on the exact normalized batch digest.
import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { pattern } from './patterns.mjs'
import { pathToFileURL } from 'node:url'
const categories = ['photo', 'fashion', 'space', 'architecture', 'art', 'design', 'nature', 'life']
const hash = (x) => createHash('sha256').update(x).digest('hex')
const read = async (f) => JSON.parse(await fs.readFile(f, 'utf8'))
const atomic = async (file, content) => {
  const temp = file + '.tmp-' + process.pid
  await fs.writeFile(temp, content, { flag: 'wx' })
  await fs.rename(temp, file)
}
const round = (x) => Math.round(x * 1000) / 1000
export function metadata(row) {
  const keys = ['file', 'cat', 'zh', 'title', 'source', 'url', 'credit', 'license', 'tags']
  assert.deepEqual(Object.keys(row).sort(), keys.sort(), 'Check metadata fields')
  for (const key of keys.filter((k) => k !== 'tags')) {
    const s = row[key]
    assert(
      typeof s === 'string' &&
        s.length <= (key === 'url' ? 500 : 120) &&
        s.trim() === s &&
        s &&
        !/[\x00-\x1F\x7F]/.test(s),
      'Missing or invalid ' + key,
    )
  }
  assert(categories.includes(row.cat), 'Unknown category')
  assert(
    /^[\p{L}\p{N}_ -][\p{L}\p{N}_. -]*\.(jpe?g|webp|png)$/iu.test(row.file),
    'Local file name required',
  )
  assert(
    Array.isArray(row.tags) &&
      row.tags.length > 0 &&
      row.tags.length <= 12 &&
      row.tags.every((x) => typeof x === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(x)),
    'Invalid tags',
  )
  if (!/^scripts\/patterns\.mjs#[0-7]-[0-5]$/.test(row.url)) {
    const u = new URL(row.url)
    assert(u.protocol === 'https:' && !u.username && !u.password, 'Use a public HTTPS source')
  }
  assert(!/^(none|unknown|n\/a|tbd|待定|未知)$/i.test(row.license), 'License required')
}
async function analyze(bytes) {
  const raw = await sharp(bytes).resize(32, 32, { fit: 'fill' }).removeAlpha().raw().toBuffer()
  let sat = 0,
    warm = 0,
    sym = 0,
    edge = 0
  const lum = [],
    colors = new Map(),
    layout = Array(16).fill(0)
  for (let i = 0; i < 1024; i++) {
    const [r, g, b] = raw.subarray(3 * i, 3 * i + 3),
      x = i % 32,
      y = Math.floor(i / 32)
    sat += (Math.max(r, g, b) - Math.min(r, g, b)) / 255
    warm += (r - b) / 510 + 0.5
    const l = (r * 0.299 + g * 0.587 + b * 0.114) / 255
    lum.push(l)
    if (x) edge += Math.abs(l - lum[i - 1])
    if (y) edge += Math.abs(l - lum[i - 32])
    if (x >= 16) sym += Math.abs(l - lum[i - 2 * x + 31])
    layout[Math.floor(y / 8) * 4 + Math.floor(x / 8)] += l / 64
    const k = [r, g, b].map((n) => n >> 5).join('-')
    const v = colors.get(k) ?? [0, 0, 0, 0]
    v[0]++
    v[1] += r
    v[2] += g
    v[3] += b
    colors.set(k, v)
  }
  const palette = [...colors.values()]
    .sort((x, y) => y[0] - x[0])
    .slice(0, 5)
    .map(
      (v) =>
        '#' +
        v
          .slice(1)
          .map((n) =>
            Math.round(n / v[0])
              .toString(16)
              .padStart(2, '0'),
          )
          .join(''),
    )
  while (palette.length < 5) palette.push(palette[0])
  const mean = lum.reduce((a, b) => a + b, 0) / 1024
  const visual = await sharp(bytes).resize(9, 8, { fit: 'fill' }).greyscale().raw().toBuffer()
  const fingerprint = Array.from({ length: 64 }, (_, i) => {
    const k = i + Math.floor(i / 8)
    return Number(visual[k] > visual[k + 1])
  }).join('')
  return {
    palette,
    layout: layout.map(round),
    fingerprint,
    v: [
      sat / 1024,
      warm / 1024,
      mean,
      Math.min(1, edge / 520),
      1 - sym / 512,
      0.5,
      0.5,
      Math.min(1, (sat + edge) / 930),
    ].map(round),
  }
}
export async function prepare(dir, existing) {
  const rows = await read(path.join(dir, 'batch.json'))
  assert(Array.isArray(rows) && rows.length && rows.length <= 200, 'Batch must contain 1–200 items')
  const pending = [],
    known = [...existing]
  for (const row of rows) {
    metadata(row)
    const source = path.join(dir, row.file),
      info = await fs.lstat(source)
    assert(info.isFile() && info.size <= 20 * 1024 * 1024, 'Invalid or oversized source')
    const original = await fs.readFile(source)
    if (row.url.startsWith('scripts/')) {
      const [family, color] = row.url.split('#')[1].split('-').map(Number)
      const expected = await sharp(pattern(family, color)).png().toBuffer()
      assert(hash(original) === hash(expected), 'Built-in pattern source mismatch')
    }
    const img = sharp(original, { limitInputPixels: 36000000, failOn: 'warning' })
    const m = await img.metadata()
    assert(
      ['jpeg', 'webp', 'png'].includes(m.format) &&
        (m.pages ?? 1) === 1 &&
        Math.min(m.width, m.height) >= 360,
      'Unsupported image or too small',
    )
    const { data, info: bounds } = await img
      .rotate()
      .resize(1440, 1440, { fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb')
      .flatten({ background: '#fff' })
      .webp({ quality: 88 })
      .toBuffer({ resolveWithObject: true })
    const digest = hash(data),
      id = 's47_' + digest.slice(0, 20),
      sourceHash = hash(original)
    assert(
      !known.some((x) => x.id === id || x.sourceHash === sourceHash || x.digest === sourceHash),
      'Duplicate image: ' + row.file,
    )
    const features = await analyze(data)
    const near = known
      .filter(
        (x) =>
          x.fingerprint &&
          [...x.fingerprint].filter((v, i) => v !== features.fingerprint[i]).length <= 4,
      )
      .map((x) => x.id)
    const { file, ...fields } = row
    const thumb = await sharp(data)
      .resize(320, 320, { fit: 'inside' })
      .webp({ quality: 78 })
      .toBuffer()
    const item = {
      ...fields,
      id,
      digest,
      sourceHash,
      thumbHash: hash(thumb),
      w: bounds.width,
      h: bounds.height,
      ...features,
    }
    known.push(item)
    pending.push({ item, data, thumb, near, file })
  }
  return {
    pending,
    token: hash(JSON.stringify([existing.map((x) => x.id), pending.map((x) => [x.item, x.near])])),
  }
}
// Corrections keep immutable file, feature and image identifiers.
export function correction(current, changes) {
  assert(Array.isArray(changes) && changes.length && changes.length <= 200)
  const fields = ['cat', 'zh', 'title', 'source', 'credit', 'license', 'tags']
  const touched = new Set()
  const rows = changes.map(({ id, ...edits }) => {
    assert(!touched.has(id), 'Repeated ID')
    touched.add(id)
    const before = current.find((x) => x.id === id)
    assert(before, 'Unknown ID')
    assert(
      Object.keys(edits).length && Object.keys(edits).every((k) => fields.includes(k)),
      'Immutable field',
    )
    const after = { ...before, ...edits }
    const { cat, zh, title, source, url, credit, license, tags } = after
    metadata({ file: 'asset.webp', cat, zh, title, source, url, credit, license, tags })
    return { before, after }
  })
  return { token: hash(JSON.stringify([current, changes])), rows }
}
const manifest = 'lib/studioAssets.json'
async function commit(current, next, writeImages = async () => {}) {
  const lock = await fs.open(manifest + '.lock', 'wx')
  try {
    assert.deepEqual(await read(manifest), current, 'Concurrent edit')
    await writeImages()
    await atomic(manifest, JSON.stringify(next, null, 2) + '\n')
  } finally {
    await lock.close()
    await fs.unlink(manifest + '.lock')
  }
}

async function main() {
  const [cmd, dir, token, reviewer] = process.argv.slice(2)
  const current = await read(manifest)
  if (['review-edit', 'edit'].includes(cmd)) {
    const review = correction(current, await read(dir))
    if (cmd === 'review-edit') {
      console.log(JSON.stringify(review, null, 2))
      return
    }
    assert(token === review.token, 'Stale review')
    assert(/^[a-zA-Z0-9_-]{2,48}$/.test(reviewer ?? ''), 'Reviewer ID required')
    const updates = new Map(
      review.rows.map(({ after }) => [after.id, { ...after, review: token, reviewer }]),
    )
    await commit(
      current,
      current.map((x) => updates.get(x.id) ?? x),
    )
    console.log('Updated', updates.size, 'assets')
    return
  }
  if (cmd === 'audit') {
    assert.equal(new Set(current.map((x) => x.id)).size, current.length)
    for (const row of current) {
      const { cat, zh, title, source, url, credit, license, tags } = row
      metadata({ file: 'asset.webp', cat, zh, title, source, url, credit, license, tags })
      assert.equal(row.id, 's47_' + row.digest.slice(0, 20))
      assert(row.reviewer && row.review && row.v.length === 8 && row.layout.length === 16)
      for (const [suffix, digest] of [
        ['', row.digest],
        ['-sm', row.thumbHash],
      ])
        assert.equal(hash(await fs.readFile('public/studio/' + row.id + suffix + '.webp')), digest)
    }
    console.log(
      JSON.stringify({
        count: current.length,
        categories: Object.fromEntries(
          categories.map((c) => [c, current.filter((x) => x.cat === c).length]),
        ),
        sources: [...new Set(current.map((x) => x.source))],
      }),
    )
    return
  }
  assert(
    ['review', 'publish'].includes(cmd) && dir,
    'studio-cms.mjs review DIR | publish DIR TOKEN REVIEWER | audit',
  )
  const core = await read('lib/art.json')
  const base = await Promise.all(
    core.map(async (x) => ({
      id: x.id,
      digest: hash(await fs.readFile('public/art/' + x.id + '.webp')),
    })),
  )
  const { pending, token: expected } = await prepare(dir, [...base, ...current])
  if (cmd === 'review') {
    console.log(
      JSON.stringify(
        {
          token: expected,
          items: pending.map(({ file, item, near }) => ({ file, ...item, near })),
        },
        null,
        2,
      ),
    )
    return
  }
  assert(token === expected, 'Stale review. Run review again.')
  assert(/^[a-zA-Z0-9_-]{2,48}$/.test(reviewer ?? ''), 'Reviewer ID required')
  await fs.mkdir('public/studio', { recursive: true })
  const next = current.concat(pending.map(({ item }) => ({ ...item, reviewer, review: token })))
  await commit(current, next, async () => {
    for (const { item, data, thumb } of pending)
      for (const [suffix, bytes] of [
        ['', data],
        ['-sm', thumb],
      ])
        await atomic('public/studio/' + item.id + suffix + '.webp', bytes)
  })
  console.log('Published', pending.length, 'assets')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
