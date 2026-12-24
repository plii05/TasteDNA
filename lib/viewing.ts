import type { Art } from './engine'
import { edits } from './edits'
import { byId } from './gallery'
import { eligible } from './recipes'

export type Screening = { works: Art[]; at: number; title: string }

// A fixed queue prevents a save or a re-rank from skipping the following print.
export function screening(
  input: Art[] | undefined,
  start: Art | undefined,
  hidden: string[],
  muted: string[],
  title = '',
): Screening {
  const prints = input ?? edits.flatMap((e) => e.ids.map((id) => byId[id]))
  const works = eligible([...new Map(prints.map((a) => [a.id, a])).values()], hidden, muted)
  return {
    works,
    at: Math.max(
      0,
      works.findIndex((a) => a.id === start?.id),
    ),
    title,
  }
}

export function filmstrip(at: number, size: number, limit = 7) {
  const count = Math.max(0, Math.min(limit, size))
  const start = Math.max(0, Math.min(at - Math.floor(count / 2), size - count))
  return Array.from({ length: count }, (_, i) => start + i)
}

export function swipeStep(dx: number, dy: number) {
  return Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.4 ? (dx < 0 ? 1 : -1) : 0
}

export type Position = { x: number; y: number }
export const origin = { x: 0, y: 0 }
export function boundPan(
  offset: Position,
  zoom: number,
  view: { width: number; height: number },
  print: Art,
) {
  const scale = Math.min(view.width / print.w, view.height / print.h) * zoom
  const bound = (n: number, span: number) =>
    Math.sign(n) * Math.min(Math.abs(n), Math.max(0, span) / 2) || 0
  return {
    x: bound(offset.x, print.w * scale - view.width),
    y: bound(offset.y, print.h * scale - view.height),
  }
}
