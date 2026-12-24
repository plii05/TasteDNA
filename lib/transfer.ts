import { readCalendar } from './calendar'
import { readShowcase } from './folio'
import { migrate, historyLimit, boardLimit, type AppState } from './archive'
import type { Cat, Vote } from './engine'
import { all, categories } from './gallery'
import { visibleStyles } from './discovery'
import { readBook, type Book } from './book'
import { shortlistLimit } from './shortlist'
import type { Recipe } from './recipes'

export const BACKUP_LIMIT = 4 * 1024 * 1024
const format = 'TasteDNA/backup'
const photoIds = new Set(all.map((photo) => photo.id))
const choices = new Set<Vote['choice']>(['a', 'b', 'both', 'none', 'skip'])

export class BackupError extends Error {
  constructor(public readonly code: 'large' | 'profile' | 'invalid') {
    super(code)
  }
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new BackupError('invalid')
}

function record(value: unknown): Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value))
  return value as Record<string, unknown>
}

function list(value: unknown, max: number): unknown[] {
  check(Array.isArray(value) && value.length <= max)
  return value
}

function integer(value: unknown, max: number): number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max)
  return value
}

function unique<T>(items: T[]) {
  check(items.length === new Set(items).size)
  return items
}

function readId(value: unknown) {
  check(typeof value === 'string' && photoIds.has(value))
  return value
}
function ids(value: unknown) {
  return unique(list(value, photoIds.size).map(readId))
}
function readCats(value: unknown) {
  return unique(
    list(value, categories.length).map((cat) => {
      check(categories.includes(cat as Cat))
      return cat as Cat
    }),
  )
}

function recipe(value: unknown): Recipe {
  const row = record(value)
  check(Object.keys(row).length === 5)
  const axes = list(row.axes, 8).map((v) => integer(v, 100))
  check(axes.length === 8)
  const cat = row.cat as Cat | ''
  check(cat === '' || categories.includes(cat))
  const images = ids(row.ids)
  const pinned = ids(row.pinned)
  check(images.length >= 1 && images.length <= 6 && pinned.every((id) => images.includes(id)))
  return { axes, cat, ids: images, pinned, diversity: integer(row.diversity, 100) }
}

function session(value: unknown, complete: boolean): AppState['done'] {
  if (value === null) return null
  const src = record(value)
  const cats = readCats(src.cats)
  const allowed = new Set(all.filter((a) => !cats.length || cats.includes(a.cat)).map((a) => a.id))
  const votes = list(src.votes, 20).map((raw) => {
    const v = record(raw)
    const a = readId(v.a)
    const b = readId(v.b)
    const choice = v.choice as Vote['choice']
    check(a !== b && allowed.has(a) && allowed.has(b) && choices.has(choice))
    return { a, b, choice }
  })
  check(complete ? votes.length === 20 : votes.length < 20)
  return { seed: integer(src.seed, 0xffffffff), cats, votes }
}

function entry(raw: unknown): AppState['history'][number] {
  const v = record(raw)
  const { kind } = v
  check(kind === 'previous' || kind === 'manual' || kind === 'test')
  const target = list(v.target, 8).map((n) => {
    check(typeof n === 'number' && n >= 0 && n <= 1)
    return n
  })
  check(target.length === 8)
  const picks = ids(v.ids)
  const cats = readCats(v.cats)
  const effective = integer(v.effective, 20)
  check(picks.length && cats.length && effective > 0)
  check((kind === 'previous') === (v.at === null))
  return {
    at: v.at === null ? null : integer(v.at, 8640000000000000),
    kind,
    target,
    ids: picks,
    cats,
    effective,
  }
}

// Explicitly reconstruct each record. Extra fields never enter React state or the exported file.
function data(raw: unknown) {
  const source = record(raw)
  let calendar
  try {
    calendar = readCalendar(source.calendar === undefined ? [] : source.calendar)
  } catch {
    throw new BackupError('invalid')
  }
  let showcase
  if (source.showcase !== undefined) {
    try {
      showcase = readShowcase(source.showcase)
    } catch {
      throw new BackupError('invalid')
    }
  }
  const shortlist = source.shortlist === undefined ? [] : ids(source.shortlist)
  check(shortlist.length <= shortlistLimit)
  const boards = list(source.boards, boardLimit).map((row) => {
    const {
      id,
      name,
      ids: picks,
      note,
      tags,
      template,
      layout,
      recipe: settings,
      projectOnly,
    } = record(row)
    check(projectOnly === undefined || typeof projectOnly === 'boolean')
    check(id !== 'main' || !projectOnly)
    check(typeof id === 'string' && /^[a-z0-9_-]{1,80}$/i.test(id))
    check(
      typeof name === 'string' && name.length <= 64 && (id === 'main' ? name === '' : name.trim()),
    )
    check(!name.includes('\0') && !/[\ud800-\udfff]/u.test(name))
    const validText = (v: unknown, max: number) => {
      check(
        typeof v === 'string' &&
          v.length <= max &&
          !v.includes('\0') &&
          !/[\ud800-\udfff]/u.test(v),
      )
      return v
    }
    const caption = note === undefined ? '' : validText(note, 280)
    const labels =
      tags === undefined
        ? []
        : unique(
            list(tags, 8).map((raw) => {
              const label = validText(raw, 16)
              check(label.length && label === label.trim())
              return label
            }),
          )
    const types = ['editorial', 'grid', 'film', 'waterfall', 'story', 'free'] as const
    const style = types.find((t) => t === template)
    check(template === undefined || style)
    const positions =
      layout === undefined
        ? []
        : list(layout, photoIds.size).map((raw) => {
            const values = list(raw, 6).map((v) => integer(v, 10000))
            const [slot, x, y, w, h, depth] = values
            check(
              values.length === 6 &&
                slot < photoIds.size &&
                x + w <= 10000 &&
                y + h <= 10000 &&
                w >= 1600 &&
                h >= 1600 &&
                depth <= 5,
            )
            return values
          })
    unique(positions.map((row) => row[0]))
    const photos = ids(picks)
    let book: Book | undefined
    const value = record(row).book
    if (value !== undefined) {
      try {
        book = readBook(value, photos)
      } catch {
        throw new BackupError('invalid')
      }
    }
    return {
      id,
      name,
      ids: photos,
      ...(projectOnly ? { projectOnly: true } : {}),
      ...(book ? { book } : {}),
      ...(settings === undefined ? {} : { recipe: recipe(settings) }),
      ...(style ? { template: style } : {}),
      ...(positions.length ? { layout: positions } : {}),
      ...(caption ? { note: caption } : {}),
      ...(labels.length ? { tags: labels } : {}),
    }
  })
  const keys = unique(boards.map((b) => b.id))
  check(keys.includes('main'))
  return {
    boards,
    ...(calendar.length ? { calendar } : {}),
    ...(showcase ? { showcase } : {}),
    ...(shortlist.length ? { shortlist } : {}),
    draft: session(source.draft, false),
    done: session(source.done, true),
    hidden: ids(source.hidden),
    history: list(source.history, historyLimit).map(entry),
  }
}

function checkSize(json: string) {
  if (new TextEncoder().encode(json).length > BACKUP_LIMIT) throw new BackupError('large')
}

export function exportBackup(state: AppState, at = Date.now()) {
  const json = JSON.stringify({ format, version: 1, at, data: data(state) })
  checkSize(json)
  return json
}

export function readBackup(json: string, preferences: Pick<AppState, 'zh' | 'night'>) {
  checkSize(json)
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new BackupError('invalid')
  }
  const src = record(parsed)
  if (!src.format && Array.isArray(src.target) && Array.isArray(src.votes))
    throw new BackupError('profile')
  check(src.format === format && src.version === 1)
  const state: AppState = { ...data(src.data), zh: preferences.zh, night: preferences.night }
  return { at: integer(src.at, 8640000000000000), state }
}

export function readLocal(raw: string) {
  const source = record(JSON.parse(raw))
  const saved = data({ ...source, history: source.history === undefined ? [] : source.history })
  const state: AppState = { ...saved, zh: source.zh !== false, night: source.night === true }
  if (source.muted !== undefined) state.muted = visibleStyles(source.muted)
  return source.history === undefined ? migrate({ ...state, history: undefined }) : state
}
