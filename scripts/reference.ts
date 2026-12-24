import { writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { measure, side, type Visual } from '../lib/reference'
import gallery from '../lib/art.json'

async function rebuild() {
  const index: Record<string, Visual> = {}
  for (const { id } of gallery) {
    const pixels = await sharp('public/art/' + id + '.webp')
      .rotate()
      .resize(side, side, { fit: 'fill' })
      .toColourspace('srgb')
      .ensureAlpha()
      .raw()
      .toBuffer()
    index[id] = measure(pixels)
  }
  writeFileSync('lib/reference-index.json', JSON.stringify(index) + '\n')
  console.log('Indexed', gallery.length, 'images for local visual search')
}

rebuild().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
