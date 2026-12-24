import type { Art } from '../lib/engine'
import type { VisualSource } from '../lib/visualFusion'
import { galleryReference } from '../lib/advisorSearch'
import { maxBytes, measure, side, validatePhoto, type PhotoProblem } from '../lib/reference'

export const messages = {
  multiple: [
    '最多分析 6 张，请减少图片数量后重试。',
    'Choose fewer photos. Each set can contain up to six.',
  ],
  duplicate: ['跳过了重复画面。', 'Skipped a duplicate image.'],
  format: ['请选择 JPG、PNG 或 WebP 图片。', 'Choose a JPG, PNG or WebP image.'],
  size: ['文件超过 15 MB，请压缩后再试。', 'This file exceeds 15 MB. Try a smaller file.'],
  dimensions: [
    '图片尺寸过大，请缩小到 4000 万像素以内，最长边不超过 16,384 像素。',
    'Resize to at most 40 megapixels and 16,384 pixels per side.',
  ],
  decode: ['无法读取这张图片，请换一张试试。', 'Couldn’t read this photo. Try a different one.'],
  empty: [
    '这张图片完全透明，请换一张试试。',
    'This image is fully transparent. Try a different one.',
  ],
}
export type Result = VisualSource
export type Input = { file: File } | { example: Art }
export async function inspect(source: Input, signal: AbortSignal): Promise<Result | PhotoProblem> {
  signal.throwIfAborted()
  if ('example' in source) return fromGallery(source.example)
  if (source.file.size > maxBytes) return 'size'
  const bytes = await source.file.arrayBuffer()
  signal.throwIfAborted()
  const issue = validatePhoto(bytes)
  if (issue) return issue
  const type = (
    { 0xff: 'image/jpeg', 0x89: 'image/png', 0x52: 'image/webp' } as Record<number, string>
  )[new Uint8Array(bytes)[0]]
  const url = URL.createObjectURL(new Blob([bytes], { type }))

  const image = new Image()
  const stop = () => image.removeAttribute('src')
  signal.addEventListener('abort', stop)
  try {
    image.src = url
    await image.decode()
    signal.throwIfAborted()
    const width = image.naturalWidth,
      height = image.naturalHeight
    if (!width || !height) return 'decode'
    if (width * height > 40e6 || Math.max(width, height) > 16384) return 'dimensions'
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = side
    const ctx = canvas.getContext('2d')
    if (!ctx) return 'decode'
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, side, side)
    const pixels = ctx.getImageData(0, 0, side, side).data
    if (!pixels.some((v, i) => i % 4 === 3 && v > 0)) return 'empty'
    const data = measure(pixels)

    // Keep only a bounded, flattened preview in component state. No filename, EXIF or original object URL.
    const scale = Math.min(1, 1080 / Math.max(width, height))
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return { data, preview: canvas.toDataURL('image/jpeg', 0.87) }
  } finally {
    signal.removeEventListener('abort', stop)
    stop()
    URL.revokeObjectURL(url)
  }
}

export const fromGallery = galleryReference
