import { initialFrame, type Frame, type Folio, type SavedFolio, folioIds } from './folio'
import { byId } from './gallery'

type Chapters = Folio['sections']
export type Slot = { section: number; position: number }
export const maxChapterSize = 6

export function moveChapter(parts: Chapters, from: number, to: number) {
  if (!parts[from] || !parts[to] || from === to) return parts
  const copy = [...parts]
  copy.splice(to, 0, ...copy.splice(from, 1))
  return copy
}

// Dropping on a full chapter exchanges two works. Never remove a work to make room.
export function placePhoto(parts: Chapters, from: Slot, to: Slot) {
  const id = parts[from.section]?.ids[from.position]
  const target = parts[to.section]?.ids
  if (
    !id ||
    !target ||
    !Number.isInteger(to.position) ||
    to.position < 0 ||
    to.position > target.length
  )
    return parts
  const same = from.section === to.section
  if (
    same &&
    (from.position === to.position ||
      (from.position === target.length - 1 && to.position === target.length))
  )
    return parts
  const full = !same && target.length === maxChapterSize
  if (full && !target[to.position]) return parts
  const copy = parts.map((s) => ({ ...s, ids: [...s.ids] }))
  const a = copy[from.section].ids,
    b = copy[to.section].ids
  if (full) {
    a[from.position] = target[to.position]
    b[to.position] = id
  } else {
    a.splice(from.position, 1)
    b.splice(to.position, 0, id)
  }
  return copy
}

export function frameOf(v: Folio, id: string): Frame {
  return v.frames?.[id] ?? { ...initialFrame, y: byId[id]?.cat === 'fashion' ? 22 : 50 }
}
export function frameStyle(frame: Frame) {
  const anchor = frame.x + '% ' + frame.y + '%'
  return {
    objectPosition: anchor,
    transformOrigin: anchor,
    transform: 'scale(' + frame.zoom / 100 + ')',
  }
}
export function changeFocus(
  frame: Frame,
  dx: number,
  dy: number,
  overflowX: number,
  overflowY: number,
) {
  const move = (value: number, delta: number, amount: number) =>
    amount < 1 ? value : Math.min(100, Math.max(0, Math.round(value - (100 * delta) / amount)))
  return { ...frame, x: move(frame.x, dx, overflowX), y: move(frame.y, dy, overflowY) }
}
export function revisionDraft(row: SavedFolio, i: number, allowed: (ids: string[]) => string[]) {
  const value = row.versions?.[i]?.value
  if (!value || allowed(folioIds(value)).length !== folioIds(value).length) return
  return { id: row.id, value, signed: !!(value.name || value.bio), dirty: true, preview: false }
}
