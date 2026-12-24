import { startCover, neutral, editText, type Cover } from './coverArt'
import { byId } from './gallery'
import type { Board } from '../app/Boards'
import { matchColor } from './colorMatch'

export const bookLimit = 24
export type Book = {
  cover: Cover
  order: string[]
  captions: Record<string, string>
  intro: string
  theme: 'paper' | 'night' | 'linen'
}
export const bookThemes = ['paper', 'linen', 'night'] as const
export const bookText = (s: string, max: number) => editText(s.slice(0, max))
export function newBook(title: string, ids: string[]): Book {
  const order = [...new Set(ids)].slice(0, bookLimit)
  // Notes on the board can be private. Only user-written book text goes to print.
  return { cover: startCover(title, order), order, captions: {}, intro: '', theme: 'paper' }
}

export function captionsFor(book: Book, order: string[]) {
  return Object.fromEntries(
    order.filter((id) => Object.hasOwn(book.captions, id)).map((id) => [id, book.captions[id]]),
  )
}

// A board may also be edited from a lightbox or the Saved heart. Preserve an
// independent page order and keep captions attached to the correct photo.
export function reconcileBoard(board: Board): Board {
  const book = board.book
  if (!book) return board
  if (!board.ids.length) {
    const { book: removed, ...rest } = board
    return rest
  }
  if ([...book.order, ...book.cover.ids].every((id) => board.ids.includes(id))) return board
  let order = book.order.filter((id) => board.ids.includes(id))
  if (!order.length) order = board.ids.slice(0, bookLimit)
  const ids = book.cover.ids.filter((id) => board.ids.includes(id))
  if (!ids.length) ids.push(order[0])
  const cover = {
    ...book.cover,
    ids,
    focus: ids[0] === book.cover.ids[0] ? book.cover.focus : neutral,
  }
  return { ...board, book: { ...book, order, cover, captions: captionsFor(book, order) } }
}
export function sequence(order: string[], mode: 'color' | 'light' | 'reverse') {
  if (mode === 'reverse') return order.slice().reverse()
  if (mode === 'light') return order.slice().sort((a, b) => byId[a].v[2] - byId[b].v[2])
  // Keep the opening frame and follow its dominant hue with the closest remaining work.
  const pool = order.slice(1).map((id) => byId[id])
  const result = order.slice(0, 1)
  while (pool.length) {
    const next = matchColor(pool, byId[result.at(-1)!].palette[0])[0]
    result.push(next.id)
    pool.splice(pool.indexOf(next), 1)
  }
  return result
}

// Rebuild only the whitelisted schema. Imported files cannot add arbitrary
// photo links, HTML, layout attributes or a new object prototype.
export function readBook(raw: unknown, parent: string[]): Book {
  function valid(ok: unknown): asserts ok {
    if (!ok) throw new Error('Invalid photo book')
  }
  function record(value: unknown, size?: number) {
    valid(typeof value === 'object' && value !== null && !Array.isArray(value))
    if (size !== undefined) valid(Object.keys(value).length === size)
    return value as Record<string, unknown>
  }
  function text(value: unknown, max: number) {
    valid(typeof value === 'string' && value.length <= max && value === editText(value))
    return value
  }
  function field<T extends string>(s: unknown, options: readonly T[]) {
    valid(options.includes(s as T))
    return s as T
  }
  function photos(input: unknown, max: number) {
    valid(
      Array.isArray(input) &&
        input.length > 0 &&
        input.length <= max &&
        new Set(input).size === input.length,
    )
    return input.map((id) => {
      valid(typeof id === 'string' && Object.hasOwn(byId, id) && parent.includes(id))
      return id
    })
  }
  function range(n: unknown, min: number, max: number) {
    valid(typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max)
    return n
  }
  const source = record(raw, 5),
    c = record(source.cover, 10),
    f = record(c.focus, 3)
  const order = photos(source.order, bookLimit)
  const lines = record(source.captions)
  valid(Object.keys(lines).every((id) => order.includes(id)))
  const captions = Object.fromEntries(
    order.filter((id) => Object.hasOwn(lines, id)).map((id) => [id, text(lines[id], 120)]),
  )
  valid(
    typeof c.paper === 'string' && /^#[0-9a-f]{6}$/i.test(c.paper) && typeof c.brand === 'boolean',
  )
  return {
    cover: {
      ids: photos(c.ids, 3),
      format: field(c.format, ['portrait', 'square', 'landscape'] as const),
      layout: field(c.layout, ['album', 'poster', 'spread'] as const),
      position: field(c.position, ['top', 'bottom'] as const),
      align: field(c.align, ['left', 'center', 'right'] as const),
      focus: { x: range(f.x, 0, 1), y: range(f.y, 0, 1), zoom: range(f.zoom, 1, 3) },
      paper: c.paper,
      brand: c.brand,
      title: text(c.title, 64),
      subtitle: text(c.subtitle, 64),
    },
    order,
    captions,
    intro: text(source.intro, 240),
    theme: field(source.theme, bookThemes),
  }
}
export const bookFileLimit = 64 * 1024
// Independent, editable project. A book file contains no board notes, profile,
// shortlist, timestamps or account information.
export function writeBookFile(book: Book) {
  return JSON.stringify(
    { format: 'TasteDNA/photobook', version: 1, book: readBook(book, Object.keys(byId)) },
    null,
    2,
  )
}
export function readBookFile(raw: string) {
  if (new TextEncoder().encode(raw).length > bookFileLimit) throw new Error('File too large')
  const data = JSON.parse(raw)
  if (data?.format !== 'TasteDNA/photobook' || data?.version !== 1)
    throw new Error('Invalid photo book file')
  return readBook(data.book, Object.keys(byId))
}
export function bookPhotos(book: Book) {
  return [...new Set([...book.order, ...book.cover.ids])]
}
