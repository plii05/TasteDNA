import { readPrivateFolio } from './folio'
import { readStyles } from './styleArchive'
import type { PersonalPhoto, ShelfData } from './photoTypes'
import { maxBytes, measure, side, validatePhoto, type Visual } from './reference'

export const photoLimit = 120
export const showLimit = 24
export const photoSide = 1440
export const backupLimit = 128 * 1024 ** 2
const photoBudget = 1024 ** 2
const jpegPrefix = 'data:image/jpeg;base64,'
const backupType = 'TasteDNA.personal-gallery'

export type VaultCode =
  | 'format'
  | 'size'
  | 'dimensions'
  | 'decode'
  | 'empty'
  | 'quota'
  | 'storage'
  | 'conflict'
  | 'invalid'
  | 'capacity'
  | 'backupSize'
  | 'cancelled'

export class VaultError extends Error {
  constructor(public readonly code: VaultCode) {
    super(code)
    this.name = 'VaultError'
  }
}

function check(condition: unknown, code: VaultCode = 'invalid'): asserts condition {
  if (!condition) throw new VaultError(code)
}
function record(data: unknown, keys: string[]) {
  check(
    data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      Object.keys(data).length === keys.length &&
      keys.every((k) => Object.hasOwn(data, k)),
  )
  return data as Record<string, unknown>
}
function count(n: unknown, max: number, min = 0) {
  check(typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max)
  return n
}
function text(x: unknown, limit: number) {
  check(
    typeof x === 'string' &&
      x.length <= limit &&
      !/[\u0000-\u001f\u007f\u2028\u2029\ud800-\udfff]/u.test(x),
  )
  return x
}
function vector(values: unknown, length: number): number[] {
  check(Array.isArray(values) && values.length === length)
  return Array.from(values, (v) => {
    check(typeof v === 'number' && v >= -1 && v <= 1)
    return v
  })
}
function features(data: unknown): Visual {
  const v = record(data, ['raw', 'palette', 'layout'])
  const raw = vector(v.raw, 5)
  check(raw.every((n, i) => i === 1 || n >= 0))
  check(Array.isArray(v.palette) && v.palette.length >= 1 && v.palette.length <= 5)
  const palette = Array.from(v.palette, (p) => {
    const { hex, weight } = record(p, ['hex', 'weight'])
    check(typeof hex === 'string' && /^#[\da-f]{6}$/i.test(hex))
    check(typeof weight === 'number' && weight > 0 && weight <= 1)
    return { hex, weight }
  })
  check(Math.abs(palette.reduce((sum, p) => sum + p.weight, 0) - 1) < 0.0001)
  return { raw, layout: vector(v.layout, 16), palette }
}

// Only the flattened, bounded JPEG produced by the canvas belongs in the gallery.
// Check the actual JPEG frame dimensions before a decoder ever sees a restored file.
function inspectJPEG(src: string, w: number, h: number, fromCanvas = false) {
  check(src.startsWith(jpegPrefix) && src.length <= photoBudget)
  const encoded = src.slice(jpegPrefix.length)
  check(encoded.length % 4 === 0 && !/[^A-Za-z0-9+/=]/.test(encoded))
  const bytes = atob(encoded)
  check(bytes.startsWith('\xff\xd8') && bytes.endsWith('\xff\xd9'))
  const word = (i: number) => bytes.charCodeAt(i) * 256 + bytes.charCodeAt(i + 1)
  let pos = 2,
    keptFrom = 0,
    clean = '',
    found = false
  while (pos < bytes.length - 2) {
    const start = pos
    check(bytes.charCodeAt(pos++) === 255)
    while (bytes.charCodeAt(pos) === 255) pos++
    const marker = bytes.charCodeAt(pos++)
    const length = word(pos)
    check(length >= 2 && pos + length <= bytes.length - 2)
    if (marker === 0xda) {
      check(found)
      return keptFrom ? jpegPrefix + btoa(clean + bytes.slice(keptFrom)) : src
    }
    // Some native encoders add metadata during canvas export. Strip it there
    // and reject EXIF, XMP, IPTC or comment segments in imported backups.
    if (marker === 0xe1 || marker === 0xed || marker === 0xfe) {
      check(fromCanvas)
      clean += bytes.slice(keptFrom, start)
      keptFrom = pos + length
    }
    if (marker >= 0xc0 && marker <= 0xc2) {
      check(!found && length >= 8 && word(pos + 3) === h && word(pos + 5) === w)
      found = true
    }
    pos += length
  }
  throw new VaultError('invalid')
}

type Snapshot = {
  revision: string | null
  pictures: Map<string, Pick<PersonalPhoto, 'src' | 'w' | 'h'>>
}
const revisions = new WeakMap<ShelfData, Snapshot>()
function track(data: ShelfData, revision: string | null) {
  revisions.set(data, {
    revision,
    pictures: new Map(data.photos.map(({ id, src, w, h }) => [id, { src, w, h }])),
  })
  return data
}

function parseShelf(data: unknown, known?: Snapshot): ShelfData {
  const hasStyles = !!data && typeof data === 'object' && Object.hasOwn(data, 'styles')
  const root = record(data, hasStyles ? ['photos', 'shows', 'styles'] : ['photos', 'shows'])
  check(Array.isArray(root.photos) && Array.isArray(root.shows))
  check(root.photos.length <= photoLimit && root.shows.length <= showLimit, 'capacity')
  const localIds = new Set<string>(),
    showIds = new Set<string>()
  const photos = Array.from(root.photos, (p) => {
    const { id, at, w, h, src, visual, label, favorite, album } = record(p, [
      'id',
      'at',
      'w',
      'h',
      'src',
      'visual',
      'label',
      'favorite',
      'album',
    ])
    check(typeof id === 'string' && /^local-[a-z0-9-]{1,60}$/.test(id) && !localIds.has(id))
    localIds.add(id)
    check(typeof src === 'string' && typeof favorite === 'boolean')
    const width = count(w, photoSide, 1),
      height = count(h, photoSide, 1)
    const previous = known?.pictures.get(id)
    if (previous?.src !== src || previous.w !== width || previous.h !== height)
      inspectJPEG(src, width, height)
    return {
      id,
      at: count(at, 8640000000000000),
      w: width,
      h: height,
      src,
      visual: features(visual),
      label: text(label, 36),
      favorite,
      album: text(album, 20),
    }
  })
  const shows = Array.from(root.shows, (s) => {
    const { id, at, value } = record(s, ['id', 'at', 'value'])
    check(typeof id === 'string' && /^mix-[a-z0-9-]{1,60}$/.test(id) && !showIds.has(id))
    showIds.add(id)
    return { id, at: count(at, 8640000000000000), value: readPrivateFolio(value, localIds) }
  })
  return hasStyles ? { photos, shows, styles: readStyles(root.styles) } : { photos, shows }
}
export function validateShelf(data: unknown): ShelfData {
  return checkedShelf(data)
}
function checkedShelf(data: unknown, known?: Snapshot): ShelfData {
  try {
    return parseShelf(data, known)
  } catch (error) {
    throw error instanceof VaultError ? error : new VaultError('invalid')
  }
}

function unique() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
}
function storageFailure(error: unknown) {
  if (error instanceof VaultError) return error
  return new VaultError(
    (error as { name?: string })?.name === 'QuotaExceededError' ? 'quota' : 'storage',
  )
}

const storeName = 'shelf'
const manifestKey = 'index'
function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('tastedna.personal.v1', 1)
    let blocked = false
    request.onblocked = () => {
      blocked = true
      reject(new VaultError('storage'))
    }
    request.onerror = () => reject(storageFailure(request.error))
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => {
      const db = request.result
      if (blocked) {
        db.close()
        return
      }
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}

// Keep the revision check, all changed image payloads and the new manifest in one
// transaction. A failed request or failed commit leaves the previous shelf intact.
async function transact<T>(
  mode: IDBTransactionMode,
  start: (
    store: IDBObjectStore,
    accept: (value: T) => void,
    abort: (reason: unknown) => void,
  ) => void,
): Promise<T> {
  let db: IDBDatabase | undefined
  try {
    db = await connect()
    const tx = db.transaction(storeName, mode)
    return await new Promise<T>((resolve, reject) => {
      let result: T
      let failure: VaultError | undefined
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(failure ?? storageFailure(tx.error))
      tx.onerror = (event) => {
        failure ??= storageFailure((event.target as IDBRequest).error)
      }
      const abort = (reason: unknown) => {
        failure = storageFailure(reason)
        try {
          tx.abort()
        } catch {
          reject(failure)
        }
      }
      try {
        start(
          tx.objectStore(storeName),
          (v) => {
            result = v
          },
          abort,
        )
      } catch (error) {
        abort(error)
      }
    })
  } catch (error) {
    throw storageFailure(error)
  } finally {
    db?.close()
  }
}

export function loadShelf(): Promise<ShelfData> {
  return transact<ShelfData>('readonly', (store, accept, abort) => {
    const read = store.getAll()
    read.onsuccess = () => {
      try {
        const rows = read.result
        if (!rows.length) {
          accept(track({ photos: [], shows: [] }, null))
          return
        }
        const meta = rows.find((row) => row.key === manifestKey)
        check(meta && typeof meta.revision === 'string' && Array.isArray(meta.photos))
        const sources = new Map(rows.filter((row) => row !== meta).map((row) => [row.id, row.src]))
        check(sources.size === meta.photos.length)
        const photos = meta.photos.map((photo: Omit<PersonalPhoto, 'src'>) => ({
          ...photo,
          src: sources.get(photo.id),
        }))
        const shelf = {
          photos,
          shows: meta.shows,
          ...(Object.hasOwn(meta, 'styles') ? { styles: meta.styles } : {}),
        }
        accept(track(validateShelf(shelf), meta.revision))
      } catch (error) {
        abort(error instanceof VaultError ? error : new VaultError('invalid'))
      }
    }
  })
}

export async function saveShelf(next: ShelfData, previous: ShelfData): Promise<void> {
  const known = revisions.get(previous)
  // An untracked empty shelf can only initialize a genuinely empty database.
  check(
    known || (!previous.photos.length && !previous.shows.length && !previous.styles?.length),
    'conflict',
  )
  const data = checkedShelf(next, known)
  const revision = unique()
  const ids = new Set(data.photos.map((p) => p.id))
  await transact<void>('readwrite', (store, accept, abort) => {
    const read = store.get(manifestKey)
    read.onsuccess = () => {
      try {
        check((read.result?.revision ?? null) === (known?.revision ?? null), 'conflict')
        for (const id of known?.pictures.keys() ?? []) if (!ids.has(id)) store.delete(id)
        const photos = data.photos.map(({ src, ...photo }) => {
          if (known?.pictures.get(photo.id)?.src !== src) store.put({ id: photo.id, src }, photo.id)
          return photo
        })
        const styles = data.styles ? { styles: data.styles } : {}
        store.put({ key: manifestKey, revision, photos, shows: data.shows, ...styles }, manifestKey)
        accept()
      } catch (error) {
        abort(error)
      }
    }
  })
  track(next, revision)
}
export function clearShelf(): Promise<void> {
  return transact<void>('readwrite', (store, accept) => {
    store.clear()
    accept()
  })
}

async function decoded<T>(
  src: string,
  signal: AbortSignal | undefined,
  run: (img: HTMLImageElement) => T,
): Promise<T> {
  const image = new Image()
  const release = () => image.removeAttribute('src')
  signal?.addEventListener('abort', release, { once: true })
  try {
    check(!signal?.aborted, 'cancelled')
    image.src = src
    await image.decode()
    check(!signal?.aborted, 'cancelled')
    check(image.naturalWidth > 0 && image.naturalHeight > 0, 'decode')
    return run(image)
  } finally {
    signal?.removeEventListener('abort', release)
    release()
  }
}

function flatten(image: HTMLImageElement): PersonalPhoto {
  const width = image.naturalWidth,
    height = image.naturalHeight
  check(width * height <= 40e6 && Math.max(width, height) <= 16384, 'dimensions')
  const canvas = document.createElement('canvas')
  try {
    canvas.width = canvas.height = side
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    check(ctx, 'decode')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, side, side)
    const pixels = ctx.getImageData(0, 0, side, side).data
    check(
      pixels.some((v, i) => i % 4 === 3 && v > 0),
      'empty',
    )
    const visual = measure(pixels)
    for (let size = photoSide; size >= 360; size = Math.floor(size * 0.8)) {
      const ratio = Math.min(1, size / Math.max(width, height))
      const w = (canvas.width = Math.max(1, Math.round(width * ratio)))
      const h = (canvas.height = Math.max(1, Math.round(height * ratio)))
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, h)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, 0, 0, w, h)
      const src = canvas.toDataURL('image/jpeg', 0.86)
      check(src.startsWith(jpegPrefix), 'decode')
      if (src.length > photoBudget) continue
      const copy = inspectJPEG(src, w, h, true)
      return {
        id: 'local-' + unique(),
        at: Date.now(),
        w,
        h,
        src: copy,
        visual,
        label: '',
        favorite: false,
        album: '',
      }
    }
    throw new VaultError('size')
  } finally {
    canvas.width = canvas.height = 0
  }
}

export async function importPhoto(file: File, signal: AbortSignal): Promise<PersonalPhoto> {
  check(!signal.aborted, 'cancelled')
  check(file.size <= maxBytes, 'size')
  try {
    const bytes = await file.arrayBuffer()
    check(!signal.aborted, 'cancelled')
    const problem = validatePhoto(bytes)
    if (problem) throw new VaultError(problem === 'multiple' ? 'format' : problem)
    const first = new Uint8Array(bytes)[0]
    const type = first === 0xff ? 'image/jpeg' : first === 0x89 ? 'image/png' : 'image/webp'
    const src = URL.createObjectURL(new Blob([bytes], { type }))
    try {
      return await decoded(src, signal, flatten)
    } finally {
      URL.revokeObjectURL(src)
    }
  } catch (error) {
    check(!signal.aborted, 'cancelled')
    throw error instanceof VaultError && error.code !== 'invalid' ? error : new VaultError('decode')
  }
}

export function shelfBackup(data: ShelfData): Blob {
  const checked = validateShelf(data)
  const blob = new Blob(
    [JSON.stringify({ type: backupType, version: checked.styles ? 2 : 1, data: checked })],
    { type: 'application/json' },
  )
  check(blob.size <= backupLimit, 'backupSize')
  return blob
}

export async function restoreShelf(file: File): Promise<ShelfData> {
  check(file.size <= backupLimit, 'backupSize')
  try {
    const raw = record(
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())),
      ['type', 'version', 'data'],
    )
    check(raw.type === backupType && (raw.version === 1 || raw.version === 2))
    const data = validateShelf(raw.data)
    check(raw.version === (data.styles ? 2 : 1))
    // Decode sequentially so a large backup never expands every bitmap at once.
    for (const photo of data.photos) {
      await decoded(photo.src, undefined, (image) =>
        check(image.naturalWidth === photo.w && image.naturalHeight === photo.h),
      )
    }
    return data
  } catch (error) {
    throw error instanceof VaultError ? error : new VaultError('invalid')
  }
}
