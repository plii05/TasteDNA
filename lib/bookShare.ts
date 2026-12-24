import { readBook, type Book } from './book'
import { pageCount } from './bookPages'
import { sampleBooks, sampleSlugs } from './bookSamples'
import { byId } from './gallery'

// Paths stay entirely inside the URL fragment. Do not serialize parent boards,
// history, local identifiers, arbitrary image URLs or other application state.
export type Edition = { book: Book; zh: boolean; index: number; key: string }
const catalog = Object.keys(byId)
const maxBytes = 24 * 1024
const maxKey = Math.ceil((maxBytes * 4) / 3) + 3

export function printableCopy(book: Book, index: number, withText: boolean) {
  const copy = readBook(book, catalog)
  if (!Number.isInteger(index) || index < 0 || index >= pageCount(copy)) throw Error('Invalid page')
  if (withText) return { book: copy, index }
  // The intro disappears, so the current photo and the credits move up one page.
  const shifted = index > 0 && !!copy.intro.trim()
  return {
    book: { ...copy, cover: { ...copy.cover, title: '', subtitle: '' }, intro: '', captions: {} },
    index: index - Number(shifted),
  }
}

export function readerHash(key: string, index: number, zh: boolean) {
  return '#read/' + key + '/' + (index + 1) + (zh ? '' : '/en')
}

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

async function readBounded(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader()
  const output = new Uint8Array(maxBytes)
  let size = 0
  try {
    while (true) {
      const row = await reader.read()
      if (row.done) return output.subarray(0, size)
      if (size + row.value.length > maxBytes) throw Error('Edition too large')
      output.set(row.value, size)
      size += row.value.length
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function editionKey(book: Book) {
  const bytes = new TextEncoder().encode(JSON.stringify(readBook(book, catalog)))
  if (bytes.length > maxBytes) throw Error('Edition too large')
  if (typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined') {
    const zipped = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))
    return 'z1.' + encode(await readBounded(zipped))
  }
  return 'b1.' + encode(bytes)
}

async function decodeKey(key: string) {
  const sample = sampleSlugs.indexOf(key)
  if (sample !== -1) return sample
  if (!/^[zb]1\.[a-zA-Z0-9_-]+$/.test(key)) throw Error('Invalid edition')
  const encoded = key.slice(3)
  const decoded = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'))
  const raw = Uint8Array.from(decoded, (c) => c.charCodeAt(0))
  if (raw.length > maxBytes || encode(raw) !== encoded) throw Error('Invalid edition')
  const data = key.startsWith('z1.')
    ? await readBounded(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip')))
    : raw
  return readBook(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)), catalog)
}

export async function openEdition(hash: string): Promise<Edition | null> {
  if (hash.length > maxKey + 16) return null
  const parts = /^#read\/([\w.-]+)\/([1-9]\d?)(\/en)?$/.exec(hash)
  if (!parts) return null
  const [, key, number, language] = parts
  try {
    const zh = !language
    const item = await decodeKey(key)
    const book = typeof item === 'number' ? sampleBooks(zh)[item] : item
    const index = Number(number) - 1
    if (index >= pageCount(book)) return null
    return { book, index, key, zh }
  } catch {
    return null
  }
}

// Never append query strings, a local editor ID or an invitation to a shared link.
export function editionUrl(base: string, key: string, index: number, zh: boolean) {
  const url = new URL(base)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw Error('Local file')
  return url.origin + url.pathname + readerHash(key, index, zh)
}
