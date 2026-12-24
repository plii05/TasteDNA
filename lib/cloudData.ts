import type { AppState } from './archive'
import { countDone, readJournal, type Journal, type Round } from './campJournal'
import { grade, type Attempt } from './practice'
import { readPractice, serializePractice } from './practiceLog'
import { BackupError, exportBackup, readBackup } from './transfer'

export type Part = 'profile' | 'camp' | 'practice'
export const parts: Part[] = ['profile', 'camp', 'practice']
export type CloudData = Partial<Record<Part, string>>
export const CLOUD_LIMIT = 768 * 1024
const preferences = { zh: true, night: false }

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new BackupError('invalid')
}

function profile(raw: string) {
  return readBackup(raw, preferences).state
}

function canonical(part: Part, raw: string) {
  switch (part) {
    case 'profile':
      return exportBackup(profile(raw), 0)
    case 'camp':
      return JSON.stringify(readJournal(raw))
    case 'practice':
      return serializePractice(readPractice(raw))
  }
}

// The older backup reader tolerates extra fields. Require an exact round-trip
// on the wire so the database cannot keep unrecognized fields it would strip.
export function validateCloud(input: unknown, limit = CLOUD_LIMIT): CloudData {
  requireValid(Number.isSafeInteger(limit) && limit > 0)
  requireValid(input && typeof input === 'object' && !Array.isArray(input))
  const keys = Reflect.ownKeys(input)
  requireValid(keys.length && keys.length <= parts.length)
  const data: CloudData = {}
  for (const key of keys) {
    requireValid(key === 'profile' || key === 'camp' || key === 'practice')
    const field = Object.getOwnPropertyDescriptor(input, key)
    requireValid(field?.enumerable && typeof field.value === 'string')
    if (field.value.length > limit) throw new BackupError('large')
    data[key] = field.value
  }
  if (new TextEncoder().encode(JSON.stringify(data)).length > limit) throw new BackupError('large')
  for (const part of parts) {
    const raw = data[part]
    if (raw !== undefined) requireValid(canonical(part, raw) === raw)
  }
  return data
}

// The device can hold a larger archive. Enforce the smaller transport limit
// only on the selected modules when constructing a request.
export function makeCloud(
  state: AppState,
  journal: Journal,
  attempts: Attempt[],
): Required<CloudData> {
  return {
    profile: exportBackup(state, 0),
    camp: JSON.stringify(readJournal(JSON.stringify(journal))),
    practice: serializePractice(attempts),
  }
}

const initialProfile = exportBackup(
  {
    ...preferences,
    boards: [{ id: 'main', name: '', ids: [] }],
    history: [],
    draft: null,
    done: null,
    hidden: [],
  },
  0,
)

export function isEmpty(part: Part, raw: string): boolean {
  requireValid(canonical(part, raw) === raw)
  switch (part) {
    case 'profile':
      return raw === initialProfile
    case 'camp':
      return readJournal(raw).runs.length === 0
    case 'practice':
      return readPractice(raw).length === 0
  }
}

export function counts(data: CloudData): Record<Part, number[]> {
  const s = data.profile === undefined ? undefined : profile(data.profile)
  const runs = data.camp === undefined ? [] : readJournal(data.camp).runs
  const attempts = data.practice === undefined ? [] : readPractice(data.practice)
  const dates = runs.flatMap((r) => r.answers.flatMap((a) => (a.date ? [a.date] : [])))
  return {
    profile: [
      s?.boards.find((b) => b.id === 'main')?.ids.length ?? 0,
      s ? s.boards.length - 1 : 0,
      s?.history.length ?? 0,
      s?.draft?.votes.length ?? s?.done?.votes.length ?? 0,
      s?.showcase?.folios.length ?? 0,
      s?.calendar?.length ?? 0,
    ],
    camp: [runs.length, dates.length, new Set(dates).size],
    practice: [attempts.length, attempts.filter((a) => grade(a, true).pass).length],
  }
}

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// Interleave additions around the same anchors, preserving both sequences.
// Reordering shared items in conflicting ways requires a manual choice.
function ordered(a: string[], b: string[]) {
  const left = new Set(a),
    right = new Set(b)
  requireValid(left.size === a.length && right.size === b.length)
  const out: string[] = []
  let i = 0
  for (const id of a) {
    if (right.has(id)) {
      while (i < b.length && !left.has(b[i])) out.push(b[i++])
      requireValid(b[i++] === id)
    }
    out.push(id)
  }
  return out.concat(b.slice(i))
}

function union<T>(a: T[], b: T[], key: (row: T) => unknown) {
  // A key repeated on a single device need not represent the same event.
  // Only deduplicate a record shared by the two devices.
  requireValid(new Set(a.map(key)).size === a.length && new Set(b.map(key)).size === b.length)
  const rows = new Map<unknown, T>()
  for (const row of [...a, ...b]) {
    const id = key(row)
    if (rows.has(id)) requireValid(equal(rows.get(id), row))
    else rows.set(id, row)
  }
  return [...rows.values()]
}

function mergeProfile(a: AppState, b: AppState) {
  if (a.done && b.done) requireValid(equal(a.done, b.done))
  if (a.draft && b.draft) requireValid(equal(a.draft, b.draft))
  // Never restore a stale partial test on top of the same completed test.
  const done = a.done ?? b.done
  const draft = a.draft ?? b.draft
  if (done && draft && done.seed === draft.seed)
    requireValid((a.done && a.draft) || (b.done && b.draft))
  if (a.showcase && b.showcase) requireValid(equal(a.showcase, b.showcase))
  const left = new Map(a.boards.map((x) => [x.id, x]))
  const right = new Map(b.boards.map((x) => [x.id, x]))
  const boards = ordered([...left.keys()], [...right.keys()]).map((id) => {
    const l = left.get(id),
      r = right.get(id)
    if (!l || !r) return (l ?? r)!
    const { ids: before, ...metadata } = l
    const { ids: after, ...other } = r
    requireValid(equal(metadata, other))
    // Layout coordinates and book frames may refer to existing image positions.
    if (l.layout || l.book || l.recipe) requireValid(equal(before, after))
    return { ...metadata, ids: ordered(before, after) }
  })
  const hidden = [...new Set([...a.hidden, ...b.hidden])]
  const shortlist = ordered(a.shortlist ?? [], b.shortlist ?? [])
  const positive = new Set([
    ...shortlist,
    ...boards.flatMap((board) => (board.projectOnly ? [] : board.ids)),
  ])
  requireValid(!hidden.some((id) => positive.has(id)))
  const history = union(a.history, b.history, (x) => x.at).sort(
    (x, y) => (x.at ?? -1) - (y.at ?? -1),
  )
  const calendar = union(a.calendar ?? [], b.calendar ?? [], (x) => x.day).sort((x, y) =>
    y.day.localeCompare(x.day),
  )
  return exportBackup(
    {
      ...a,
      boards,
      hidden,
      done,
      draft,
      history,
      calendar,
      shortlist,
      showcase: a.showcase ?? b.showcase,
    },
    0,
  )
}

function mergeCamp(a: Journal, b: Journal) {
  const key = (r: Round) => JSON.stringify([r.seed, r.goal, r.plan])
  const runs = new Map<string, Round>()
  for (const r of [...a.runs, ...b.runs]) {
    const id = key(r)
    const other = runs.get(id)
    if (!other) {
      runs.set(id, r)
      continue
    }
    const answers = r.answers.map((answer, index) => {
      const previous = other.answers[index]
      for (const field of Object.keys(answer) as (keyof typeof answer)[])
        if (Object.hasOwn(previous, field)) requireValid(previous[field] === answer[field])
      return { ...previous, ...answer }
    })
    const focus = countDone(r) > countDone(other) ? r.focus : other.focus
    runs.set(id, { ...r, answers, focus })
  }
  const combined = ordered(a.runs.map(key), b.runs.map(key)).map((id) => runs.get(id)!)
  const active = combined.filter((r) => countDone(r) < 7)
  requireValid(active.length <= 1)
  return canonical(
    'camp',
    JSON.stringify({
      version: 1,
      runs: [...active, ...combined.filter((r) => countDone(r) === 7)],
    }),
  )
}

// Explicit merge only. A conflict, invalid source or over-limit result disables
// this option. Do not truncate collections to fit or choose a winner by time.
export function mergePart(part: Part, local: string, remote: string): string | null {
  try {
    validateCloud({ [part]: local })
    validateCloud({ [part]: remote })
    if (local === remote) return local
    if (isEmpty(part, local)) return remote
    if (isEmpty(part, remote)) return local
    let merged: string
    switch (part) {
      case 'profile':
        merged = mergeProfile(profile(local), profile(remote))
        break
      case 'camp':
        merged = mergeCamp(readJournal(local), readJournal(remote))
        break
      case 'practice':
        merged = serializePractice(
          union(readPractice(local), readPractice(remote), (a) =>
            [a.day, ...a.before, ...a.after].join(','),
          ),
        )
    }
    validateCloud({ [part]: merged })
    return merged
  } catch {
    return null
  }
}
