import { useEffect, useRef, useState } from 'react'
import type { Art } from '../lib/engine'
import { byId } from '../lib/studioGallery'
import { type Mood } from '../lib/moodTypes'
import {
  moodKey,
  newId,
  readShelf,
  put,
  start,
  back,
  forward,
  apply,
  cleanDoc,
  createDoc,
  fromSeries,
  type Seed,
  type Project,
  type StudioShelf,
  parseMood,
} from '../lib/moodProject'
import { brandMood } from '../lib/brandStore'
import { moodStyle } from '../lib/moodStyle'
import { checkpoint, editDraft } from '../lib/creativeHistory'

type Problem = 'blocked' | 'stale' | 'invalid'
function init(seed: Seed | undefined, pool: Art[], zh: boolean) {
  let raw: string | null = null
  let shelf: StudioShelf = { active: '', list: [] }
  let problem: Problem | undefined
  try {
    raw = localStorage.getItem(moodKey)
    shelf = readShelf(raw)
  } catch {
    problem = raw ? 'invalid' : 'blocked'
  }
  const allowed = new Set(pool.map((a) => a.id))
  const stored = shelf.list.find((p) => p.key === shelf.active)
  const visible =
    seed?.ids
      .filter((id) => allowed.has(id))
      .slice(0, 12)
      .map((id) => byId[id]) ?? []
  let doc: Mood
  if (visible.length) {
    const styles = moodStyle(visible, [], zh)
    doc = createDoc(
      visible,
      seed?.name?.trim() || (zh ? '灵感选集' : 'Selected works'),
      seed?.caption ?? styles.tags.join('  ·  '),
      seed?.brand?.composition === 'gallery'
        ? 'collage'
        : seed?.brand?.composition === 'frame'
          ? 'grid'
          : 'editorial',
      seed?.portrait ? 'portrait' : 'landscape',
    )
    if (seed?.brand) doc = brandMood(doc, seed.brand)
  } else if (stored) doc = cleanDoc(stored.doc, allowed)
  else doc = fromSeries(0, pool, zh)
  const filtered = !visible.length && !!stored && stored.doc !== doc
  const entry =
    stored && !visible.length && !filtered ? stored : { doc, key: newId(), at: Date.now() }
  return { ref: raw, shelf: put(shelf, entry), entry, problem, filtered }
}
// A separate device-only shelf. A project file provides a portable editable
// copy without changing the format of synced taste profiles and board lists.
export function useMoodShelf(seed: Seed | undefined, pool: Art[], zh: boolean) {
  const [initial] = useState(() => init(seed, pool, zh))
  const raw = useRef(initial.ref)
  const [problem, flag] = useState(initial.problem)
  const [filtered, mark] = useState(initial.filtered)
  const [snapshot, render] = useState({ shelf: initial.shelf, timeline: start(initial.entry.doc) })
  // Keep batched edits available to a save in the same event, without putting
  // storage writes inside a state updater that React can execute twice.
  const latest = useRef(snapshot)
  function store(next: typeof snapshot) {
    latest.current = next
    render(next)
  }
  const { shelf, timeline } = snapshot
  const doc = timeline.present
  const current = shelf.active
  function persist(shelf: StudioShelf) {
    if (problem) return false
    try {
      if (localStorage.getItem(moodKey) !== raw.current) {
        flag('stale')
        return false
      }
      const value = JSON.stringify(shelf)
      if (value !== raw.current) localStorage.setItem(moodKey, value)
      raw.current = value
      return true
    } catch {
      flag('blocked')
      return false
    }
  }
  useEffect(() => {
    if (snapshot === latest.current) persist(snapshot.shelf)
  }, [snapshot, problem])
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (e.key === moodKey || !e.key) flag('stale')
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  function open(next: Mood, key = newId()) {
    const safe = cleanDoc(next, new Set(pool.map((a) => a.id)))
    mark(safe !== next)
    const p: Project = { key: safe !== next ? newId() : key, doc: safe, at: Date.now() }
    store({ shelf: put(latest.current.shelf, p), timeline: start(safe) })
  }
  function update(f: (old: typeof timeline) => typeof timeline) {
    const prev = latest.current
    const next = f(prev.timeline)
    if (prev.timeline === next) return
    const active = prev.shelf.list.find((p) => p.key === prev.shelf.active)!
    const draft = editDraft(active, prev.timeline, next.present, zh, Date.now())
    store({ shelf: put(prev.shelf, draft), timeline: next })
  }
  function commit(value: Mood, group?: string) {
    if (!parseMood(value)) throw new Error('Invalid canvas state')
    update((old) => apply(old, value, group))
  }
  // A comparison only counts as a choice once its new draft is on disk.
  function adopt(doc: Mood) {
    if (problem || !parseMood(doc) || cleanDoc(doc, new Set(pool.map((a) => a.id))) !== doc)
      return false
    const next = put(latest.current.shelf, { key: newId(), doc, at: Date.now() })
    if (!persist(next)) return false
    store({ shelf: next, timeline: start(doc) })
    mark(false)
    return true
  }
  function saveVersion(label: string) {
    const prev = latest.current
    if (problem || prev.shelf.active !== current) return false
    const active = prev.shelf.list.find((p) => p.key === current)
    if (!active) return false
    let next: StudioShelf
    try {
      next = put(prev.shelf, checkpoint(active, label, Date.now()))
    } catch {
      return false
    }
    if (!persist(next)) return false
    store({ shelf: next, timeline: { ...prev.timeline, group: undefined } })
    return true
  }
  function forget(id: string) {
    const prev = latest.current
    if (id === prev.shelf.active) return
    store({
      ...prev,
      shelf: { ...prev.shelf, list: prev.shelf.list.filter((e) => e.key !== id) },
    })
  }
  return {
    doc,
    current,
    list: shelf.list,
    problem,
    filtered,
    open,
    forget,
    saveVersion,
    adopt,
    commit,
    undo: () => update(back),
    redo: () => update(forward),
    canUndo: !!timeline.past.length,
    canRedo: !!timeline.future.length,
  }
}
