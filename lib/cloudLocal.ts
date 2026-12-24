import type { AppState } from './archive'
import { campKey, emptyJournal, readJournal } from './campJournal'
import { isEmpty, makeCloud, parts, validateCloud, type CloudData, type Part } from './cloudData'
import { fileLimit } from './cloudPlan'
import { visibleStyles } from './discovery'
import { practiceKey, readPractice } from './practiceLog'
import { exportBackup, readBackup, readLocal } from './transfer'

const keys = { profile: 'tastedna.v1', camp: campKey, practice: practiceKey }
type Raw = Record<Part, string | null>
type Preferences = Pick<AppState, 'zh' | 'night' | 'muted'>

export type LocalView = {
  // Only selected fields of data may cross the account boundary.
  data: Required<CloudData>
  raw: Raw
  preferences: Preferences
}

function checked<T>(read: () => T): T {
  try {
    return read()
  } catch {
    throw new Error('invalid')
  }
}

function get(storage: Storage, part: Part) {
  try {
    return storage.getItem(keys[part])
  } catch {
    throw new Error('storage')
  }
}

function assertRaw(storage: Storage, raw: Raw) {
  for (const part of parts) {
    if (get(storage, part) !== raw[part]) throw new Error('stale')
  }
}

export function assertCurrent(storage: Storage, snapshot: LocalView): void {
  assertRaw(storage, snapshot.raw)
}

export function captureLocal(storage: Storage, state: AppState): LocalView {
  const raw = {
    profile: get(storage, 'profile'),
    camp: get(storage, 'camp'),
    practice: get(storage, 'practice'),
  }
  const data = checked(() =>
    makeCloud(
      state,
      raw.camp === null ? emptyJournal() : readJournal(raw.camp),
      raw.practice === null ? [] : readPractice(raw.practice),
    ),
  )
  const preferences: Preferences = { zh: state.zh, night: state.night }
  if (state.muted !== undefined) preferences.muted = visibleStyles(state.muted)

  // Compare canonical exports, not the property order in an older local record.
  // If a different tab deleted the profile, do not revive the copy held by React.
  const matches = checked(() => {
    if (raw.profile === null) return isEmpty('profile', data.profile)
    const saved = readLocal(raw.profile)
    return (
      saved.zh === preferences.zh &&
      saved.night === preferences.night &&
      JSON.stringify(saved.muted ?? []) === JSON.stringify(preferences.muted ?? []) &&
      exportBackup(saved, 0) === data.profile
    )
  })
  if (!matches) throw new Error('stale')
  assertRaw(storage, raw)
  return { data, raw, preferences }
}

// Web Storage only guarantees a single-key write. Undo in reverse order and
// never replace another tab's value if a write or verification fails midway.
function rollback(storage: Storage, written: Part[], expected: Raw, before: Raw) {
  let incomplete = false
  let conflict = false
  for (const part of written.reverse()) {
    const key = keys[part]
    const old = before[part]
    try {
      const value = storage.getItem(key)
      if (value === old) continue
      if (value !== expected[part]) {
        conflict = true
        continue
      }
      if (old === null) storage.removeItem(key)
      else storage.setItem(key, old)
      if (storage.getItem(key) !== old) incomplete = true
    } catch {
      incomplete = true
    }
  }
  if (incomplete) throw new Error('rollback')
  if (conflict) throw new Error('stale')
}

export function restoreLocal(storage: Storage, snapshot: LocalView, changes: CloudData): void {
  // Validate the entire selection and prepare native representations before
  // touching any key. Leave local-only settings and unselected modules intact.
  const pending = checked(() => {
    const selected = validateCloud(changes, fileLimit)
    const entries = []
    for (const part of parts) {
      const raw = selected[part]
      if (raw === undefined || raw === snapshot.data[part]) continue
      const value =
        part === 'profile'
          ? JSON.stringify({
              ...readBackup(raw, snapshot.preferences).state,
              muted: snapshot.preferences.muted,
            })
          : raw
      entries.push({ part, value, growth: value.length - (snapshot.raw[part]?.length ?? 0) })
    }
    // Release space before growing another key on near-quota devices.
    return entries.sort((a, b) => a.growth - b.growth)
  })

  const expected = { ...snapshot.raw }
  const written: Part[] = []
  assertCurrent(storage, snapshot)
  try {
    for (const { part, value } of pending) {
      if (get(storage, part) !== expected[part]) throw new Error('stale')
      try {
        storage.setItem(keys[part], value)
      } catch {
        throw new Error('storage')
      }
      written.push(part)
      expected[part] = value
      assertRaw(storage, expected)
    }
  } catch (error) {
    rollback(storage, written, expected, snapshot.raw)
    throw error
  }
}
