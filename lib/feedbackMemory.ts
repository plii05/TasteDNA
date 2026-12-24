import gallery from './art.json'

export const reasons = ['color', 'light', 'layout', 'mood', 'subject', 'overall'] as const
export type Reason = (typeof reasons)[number]
export type FeedbackEntry = {
  id: string
  at: number
  marks: Partial<Record<Reason, 1 | -1>>
}
export type FeedbackMemory = { enabled: boolean; entries: FeedbackEntry[] }
export const feedbackKey = 'tastedna.feedback.v1'
export const feedbackFileLimit = 256 * 1024
const format = 'TasteDNA/feedback'
const ids = new Set(gallery.map((art) => art.id))

export function emptyFeedback(): FeedbackMemory {
  return { enabled: true, entries: [] }
}

function object(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function validEntry(entry: unknown, now: number): entry is FeedbackEntry {
  if (!object(entry) || Object.keys(entry).length !== 3) return false
  const { id, at, marks } = entry
  if (
    typeof id !== 'string' ||
    !ids.has(id) ||
    typeof at !== 'number' ||
    !Number.isSafeInteger(at) ||
    at <= 0 ||
    at > now ||
    !object(marks)
  )
    return false
  const pairs = Object.entries(marks)
  return (
    pairs.length > 0 &&
    pairs.every(
      ([reason, value]) => reasons.includes(reason as Reason) && (value === 1 || value === -1),
    )
  )
}

function validMemory(memory: unknown): memory is FeedbackMemory {
  if (!object(memory) || Object.keys(memory).length !== 2) return false
  const { enabled, entries } = memory
  if (typeof enabled !== 'boolean' || !Array.isArray(entries) || entries.length > ids.size)
    return false
  const seen = new Set<string>()
  const now = Date.now()
  for (const entry of entries) {
    if (!validEntry(entry, now) || seen.has(entry.id)) return false
    seen.add(entry.id)
  }
  return true
}

// Editing a work replaces its entire set of marks. A removed reason must
// stop contributing, even when the work still has other marks.
export function withFeedback(memory: FeedbackMemory, entry: FeedbackEntry): FeedbackMemory {
  if (!validEntry(entry, Date.now())) return memory
  const previous = memory.entries.find((item) => item.id === entry.id)
  if (previous && previous.at > entry.at) return memory
  const entries = memory.entries.filter((item) => item.id !== entry.id)
  entries.unshift({ ...entry, marks: { ...entry.marks } })
  entries.sort((a, b) => b.at - a.at)
  return { enabled: memory.enabled, entries }
}

export function withoutFeedback(memory: FeedbackMemory, id: string): FeedbackMemory {
  const entries = memory.entries.filter((entry) => entry.id !== id)
  return entries.length === memory.entries.length ? memory : { enabled: memory.enabled, entries }
}

export function encodeFeedback(memory: FeedbackMemory): string {
  if (!validMemory(memory)) throw new Error('Invalid TasteDNA feedback')
  return JSON.stringify({ format, version: 1, memory })
}

export function decodeFeedback(text: string): FeedbackMemory | null {
  if (typeof text !== 'string' || !text || text.length > feedbackFileLimit) return null
  try {
    if (new TextEncoder().encode(text).length > feedbackFileLimit) return null
    const envelope: unknown = JSON.parse(text)
    if (
      !object(envelope) ||
      Object.keys(envelope).length !== 3 ||
      envelope.format !== format ||
      envelope.version !== 1 ||
      !validMemory(envelope.memory)
    )
      return null
    const memory = envelope.memory
    // JSON.parse silently discards repeated keys. This closed format has no
    // free text or colons in any allowed string, so every colon names a field.
    const fields = memory.entries.reduce((n, row) => n + 3 + Object.keys(row.marks).length, 5)
    if (text.split(':').length !== fields + 1) return null
    memory.entries.sort((a, b) => b.at - a.at)
    return memory
  } catch {
    return null
  }
}
