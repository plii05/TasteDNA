import type { Book } from './book'
import { byId, desc } from './gallery'

export type Cursor = { index: number; playing: boolean }
type Command = { to: number } | { elapsed: number } | 'pause' | 'toggle'

export function clampPage(index: number, count: number) {
  return Number.isFinite(index) ? Math.max(0, Math.min(count - 1, Math.trunc(index))) : 0
}

// A timer belongs to the page that scheduled it. A manual turn cancels playback.
export function turn(current: Cursor, count: number, command: Command): Cursor {
  const last = count - 1
  if (command === 'pause') return { ...current, playing: false }
  if (command === 'toggle') {
    if (current.playing) return { ...current, playing: false }
    return { index: current.index === last ? 0 : current.index, playing: true }
  }
  if ('to' in command) return { index: clampPage(command.to, count), playing: false }
  if (!current.playing || current.index !== command.elapsed) return current
  const index = Math.min(last, current.index + 1)
  return { index, playing: index < last }
}

export function swipeTurn(dx: number, dy: number) {
  if (Math.abs(dx) < Math.max(46, Math.abs(dy) * 1.4)) return 0
  return dx < 0 ? 1 : -1
}

// Cover and optional introduction precede the first photo. The final page is the index.
export function readerPhoto(book: Book, index: number): string | undefined {
  return book.order[index - 1 - Number(Boolean(book.intro.trim()))]
}

export function readerText(book: Book, zh: boolean, index: number) {
  const { title, subtitle, ids } = book.cover
  if (!index)
    return [title, subtitle, ...ids.map((id) => desc(byId[id], zh))].filter(Boolean).join(' · ')
  const id = readerPhoto(book, index)
  if (id)
    return [desc(byId[id], zh), book.captions[id], byId[id].credit].filter(Boolean).join(' · ')
  if (index === 1) return book.intro
  const names = [...new Set([...book.order, ...ids].map((key) => byId[key].credit))]
  return names.join(' · ')
}
