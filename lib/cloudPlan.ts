import { type Part, parts, type CloudData, validateCloud, isEmpty, mergePart } from './cloudData'
import { BackupError, exportBackup, readBackup } from './transfer'
import { readJournal } from './campJournal'
import { readPractice, serializePractice } from './practiceLog'

export type Choice = 'skip' | 'upload' | 'restore' | 'merge'
export type Picks = Partial<Record<Part, Choice>>
export const fileLimit = 6 * 1024 * 1024
export function bytes(data: string) {
  return new TextEncoder().encode(data).byteLength
}
export type Difference = {
  localEmpty: boolean
  remoteEmpty: boolean
  same: boolean
  combined: string | null
  suggestion: Choice
}
export function differences(device: Required<CloudData>, other: CloudData, writable: boolean) {
  const diff = {} as Record<Part, Difference>
  for (const part of parts) {
    const a = device[part],
      b = other[part]
    const localEmpty = isEmpty(part, a)
    const remoteEmpty = !b || isEmpty(part, b)
    const same = a === b || (localEmpty && remoteEmpty)
    const combined = !same && !localEmpty && !remoteEmpty && b ? mergePart(part, a, b) : null
    // Neither suggestion nor manually selected actions can wipe a populated
    // module using an empty one. Irreconcilable choices stay unselected.
    const suggestion = same
      ? 'skip'
      : localEmpty
        ? 'restore'
        : remoteEmpty
          ? writable
            ? 'upload'
            : 'skip'
          : combined
            ? 'merge'
            : 'skip'
    diff[part] = { localEmpty, remoteEmpty, same, combined, suggestion }
  }
  return diff
}

export type Plan = {
  patch: CloudData
  upload: CloudData | null
  up: Part[]
  down: Part[]
  selected: Part[]
}
export function makePlan(
  device: Required<CloudData>,
  other: CloudData,
  writable: boolean,
  picks: Picks,
): Plan {
  const diffs = differences(device, other, writable)
  const patch: CloudData = {}
  const result: CloudData = { ...other }
  const up: Part[] = [],
    down: Part[] = [],
    selected: Part[] = []
  for (const p of parts) {
    const op = picks[p] ?? 'skip'
    if (op === 'skip') continue
    const d = diffs[p]
    if (d.same) continue
    const value =
      op === 'merge'
        ? d.combined
        : op === 'upload' && writable && !d.localEmpty
          ? device[p]
          : op === 'restore' && !d.remoteEmpty
            ? other[p]
            : null
    if (!value) throw Error('invalid')
    if (value !== device[p]) {
      patch[p] = value
      down.push(p)
    }
    if (writable && value !== other[p]) {
      result[p] = value
      up.push(p)
    }
    if (down.includes(p) || up.includes(p)) selected.push(p)
  }
  return { patch, upload: up.length ? validateCloud(result) : null, up, down, selected }
}

const format = 'TasteDNA/sync'
export function bundle(data: CloudData, at = Date.now()) {
  const raw = JSON.stringify({ format, version: 1, at, data: validateCloud(data, fileLimit) })
  if (bytes(raw) > fileLimit) throw new BackupError('large')
  return raw
}
export function unpack(raw: string): { at: number | null; data: CloudData } {
  if (bytes(raw) > fileLimit) throw new BackupError('large')
  try {
    const value = JSON.parse(raw)
    if (!value || value.version !== 1) throw Error()
    if (value.format === format) {
      if (
        Object.keys(value).length !== 4 ||
        !Number.isSafeInteger(value.at) ||
        value.at < 0 ||
        value.at > 8640000000000000
      )
        throw Error()
      return { at: value.at, data: validateCloud(value.data, fileLimit) }
    }
    if (value.format === 'TasteDNA/backup') {
      const { at, state } = readBackup(raw, { zh: true, night: false })
      return { at, data: { profile: exportBackup(state, 0) } }
    }
    if (value.runs) return { at: null, data: { camp: JSON.stringify(readJournal(raw)) } }
    if (value.attempts)
      return { at: null, data: { practice: serializePractice(readPractice(raw)) } }
  } catch (e) {
    if (e instanceof BackupError && e.code === 'large') throw e
  }
  throw new BackupError('invalid')
}
export function backupName(at: number, source: 'device' | 'previous' | 'cloud') {
  return (
    'TasteDNA-' +
    source +
    '-' +
    new Date(at).toISOString().slice(0, 19).replace(/:/g, '-') +
    '.json'
  )
}
