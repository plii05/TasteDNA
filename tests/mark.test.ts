import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { vectorIcon } from '../lib/mark'

test('standalone vector, tab and touch icons match the app geometry', async () => {
  assert.equal(readFileSync('public/tastedna.svg', 'utf8'), vectorIcon('mark'))
  assert.equal(readFileSync('public/favicon.svg', 'utf8'), vectorIcon('tab'))
  const icon = sharp('public/apple-touch-icon.png')
  const { width, height } = await icon.metadata()
  assert.equal(width, 180)
  assert.equal(height, 180)
  const expected = await sharp(Buffer.from(vectorIcon('touch')))
    .resize(180, 180)
    .removeAlpha()
    .raw()
    .toBuffer()
  const actual = await icon.removeAlpha().raw().toBuffer()
  // Allow for small antialiasing differences across platforms.
  const diff = actual.reduce((sum, n, i) => sum + Math.abs(n - expected[i]), 0)
  assert.ok(diff / actual.length < 1)
})
