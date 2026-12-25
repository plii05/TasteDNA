import { api } from './api'
import { readShelf, type StudioShelf, type Project } from './moodProject'

export const limit = 4 * 1024 * 1024
export const measure = (s: StudioShelf) => new TextEncoder().encode(JSON.stringify(s)).length
export const format = 'TasteDNA/studio-v1'
export function backup(s: StudioShelf) {
  return JSON.stringify({ format, data: s })
}
function valid(value: unknown): StudioShelf {
  if (!value) throw Error('missing')
  const data = readShelf(JSON.stringify(value))
  if (!data.list.length || data.active !== (value as StudioShelf).active)
    throw Error('empty or invalid')
  return data
}
export function fromFile(raw: string) {
  const v = JSON.parse(raw)
  if (v?.format !== format) throw Error('format')
  return valid(v.data)
}
export type Vault = {
  revision: number
  current: StudioShelf | null
  previous: StudioShelf | null
  changed_at: string | null
}
export function parseVault(raw: Vault): Vault {
  if (
    !Number.isSafeInteger(raw.revision) ||
    raw.revision < 0 ||
    (!raw.current && raw.previous) ||
    (raw.current && !raw.revision) ||
    (raw.changed_at !== null && typeof raw.changed_at !== 'string')
  )
    throw Error('revision')
  return {
    revision: raw.revision,
    changed_at: raw.changed_at,
    current: raw.current === null ? null : valid(raw.current),
    previous: raw.previous === null ? null : valid(raw.previous),
  }
}
export async function studioRequest(
  owner: string,
  change?: { revision: number; data: StudioShelf } | { revision: number; password: string },
) {
  if (!owner) throw Error('login')
  const init: RequestInit = { headers: { 'X-Profile-Owner': owner } }
  if (change) {
    if (!Number.isSafeInteger(change.revision) || change.revision < 0) throw Error('revision')
    const expected_revision = change.revision
    if ('data' in change) {
      const data = valid(change.data)
      if (measure(data) > limit || data.list.length > 500) throw Error('limit')
      init.method = 'PUT'
      init.body = JSON.stringify({ expected_revision, data })
    } else {
      init.method = 'DELETE'
      init.body = JSON.stringify({ expected_revision, current_password: change.password })
    }
  }
  return parseVault(await api<Vault>('/studio', init))
}
const content = ({ doc, group, groupName, versions }: Project) =>
  JSON.stringify([doc, group, groupName, versions ?? []])
// Retain both branches. Check earlier copies so comparing twice does not multiply conflicts.
export function compareShelves(local: StudioShelf, incoming: StudioShelf) {
  const list = [...local.list],
    known = new Map(list.map((p) => [p.key, p]))
  const reserved = new Set([...known.keys(), ...incoming.list.map((p) => p.key)])
  const incomingKeys = new Set(incoming.list.map((p) => p.key))
  const conflicts: string[] = []
  let added = 0,
    same = 0
  for (const p of incoming.list) {
    const localProject = known.get(p.key)
    if (!localProject) {
      list.push(p)
      added++
      continue
    }
    if (content(localProject) === content(p)) {
      same++
      continue
    }
    const base = p.key.slice(0, 46) + '-copy-'
    let n = 1
    while (
      reserved.has(base + n) &&
      (!known.has(base + n) || content(known.get(base + n)!) !== content(p))
    )
      n++
    const key = base + n
    if (known.has(key)) {
      same++
      continue
    }
    reserved.add(key)
    conflicts.push(p.doc.title)
    list.push({ ...p, key })
  }
  return {
    merged: { list, active: local.active || incoming.active },
    added,
    same,
    conflicts,
    localOnly: local.list.filter((p) => !incomingKeys.has(p.key)).length,
  }
}
