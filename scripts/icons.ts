import { writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { vectorIcon } from '../lib/mark'

writeFileSync('public/tastedna.svg', vectorIcon('mark'))
writeFileSync('public/favicon.svg', vectorIcon('tab'))
sharp(Buffer.from(vectorIcon('touch')))
  .resize(180, 180)
  .png()
  .toFile('public/apple-touch-icon.png')
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
for (const size of [192, 512]) {
  sharp(Buffer.from(vectorIcon('touch')))
    .resize(size, size)
    .png()
    .toFile('public/taste-' + size + '.png')
    .catch((e) => {
      console.error(e)
      process.exitCode = 1
    })
}
