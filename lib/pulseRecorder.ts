import {
  armFor,
  rankingArmFor,
  blankCount,
  pulseDate,
  validateSubject,
  pulseModes,
  reasons,
  steps,
  type Counter,
  type Day,
  type Mode,
  type Reason,
  type Step,
  type Subject,
} from './pulseTypes'

export const pulseKey = 'tastedna.pulse.v1'
export type Local = {
  enabled: boolean
  rank3Enabled?: boolean
  share: boolean
  token: string
  subject: Subject
  revision: number
}
type Snapshot = { raw: string | null; date: string; value?: Local }
let cache: Snapshot | undefined
const listeners = new Set<() => void>()

// Never repair unverifiable consent by assuming it was enabled. An explicit
// reset can clear malformed storage. Keep the snapshot stable for React.
function snapshot(): Snapshot {
  const raw = localStorage.getItem(pulseKey)
  const date = pulseDate()
  if (cache && cache.raw === raw && cache.date === date) return cache
  if (raw === null) return (cache = { raw, date })
  if (raw.length > 128 * 1024) throw Error('invalid')
  const parsed = JSON.parse(raw)
  const { enabled, share, token, revision, rank3Enabled } = parsed
  if (
    typeof enabled !== 'boolean' ||
    typeof share !== 'boolean' ||
    (!enabled && share) ||
    typeof token !== 'string' ||
    !/^[0-9a-f]{64}$/.test(token) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    (rank3Enabled !== undefined && typeof rank3Enabled !== 'boolean') ||
    (!enabled && rank3Enabled) ||
    Object.keys(parsed).length !== (rank3Enabled === undefined ? 5 : 6)
  )
    throw Error('invalid')
  const subject = validateSubject(parsed.subject, date, token)
  if (subject.arm !== armFor(token)) throw Error('invalid')
  return (cache = {
    raw,
    date,
    value: {
      enabled,
      share,
      token,
      revision,
      subject,
      ...(rank3Enabled !== undefined ? { rank3Enabled } : {}),
    },
  })
}

export function readPulse(): Local | undefined {
  try {
    return snapshot().value
  } catch {
    return undefined
  }
}
export function activePulse(): boolean {
  return !!readPulse()?.enabled
}
export function trialArm() {
  const local = readPulse()
  return local?.enabled && local.rank3Enabled ? rankingArmFor(local.token) : undefined
}
function notify() {
  for (const fn of listeners) fn()
}
function external(event: StorageEvent) {
  if (event.key === pulseKey || event.key === null) notify()
}
export function subscribePulse(fn: () => void) {
  if (!listeners.size && typeof window !== 'undefined') window.addEventListener('storage', external)
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
    if (!listeners.size && typeof window !== 'undefined')
      window.removeEventListener('storage', external)
  }
}

// Re-read before committing. This also prevents callbacks from an old grid
// from reviving a cleared or paused study.
function change(edit: (current: Local | undefined, date: string) => Local | undefined): boolean {
  try {
    const prior = snapshot()
    const next = edit(prior.value, prior.date)
    if (!next) return true
    next.revision++
    if (!Number.isSafeInteger(next.revision)) return false
    const raw = JSON.stringify(next)
    if (localStorage.getItem(pulseKey) !== prior.raw) return false
    localStorage.setItem(pulseKey, raw)
    cache = { raw, date: prior.date, value: next }
  } catch {
    return false
  }
  notify()
  return true
}

function dayFor(subject: Subject, date: string): Day {
  const last = subject.days.at(-1)
  return last?.date === date
    ? { ...last, steps: [...last.steps], counts: { ...last.counts }, trial: { ...last.trial } }
    : { date, steps: ['visit'], counts: {}, trial: blankCount() }
}
function withDay(local: Local, day: Day): Local {
  const days = local.subject.days.filter((d) => d.date !== day.date)
  return { ...local, subject: { arm: local.subject.arm, days: [...days, day] } }
}
export function configurePulse(enabled: boolean, share: boolean) {
  if (typeof enabled !== 'boolean' || typeof share !== 'boolean') return false
  return change((local, date) => {
    if (!enabled)
      return local?.enabled
        ? { ...local, enabled: false, share: false, rank3Enabled: false }
        : undefined
    if (!local) {
      const bytes = crypto.getRandomValues(new Uint8Array(32))
      const token = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('')
      local = { enabled, share, token, subject: { arm: armFor(token), days: [] }, revision: 0 }
    } else if (local.enabled && local.share === share && local.subject.days.at(-1)?.date === date)
      return
    return withDay({ ...local, enabled: true, share }, dayFor(local.subject, date))
  })
}
// Joining the ranking trial is independent from local recording and from
// sharing. An old recorder or a resumed one needs a fresh, explicit choice.
export function configureRanking(enabled: boolean) {
  if (typeof enabled !== 'boolean' || !activePulse()) return false
  return change((local) => {
    if (!local?.enabled || !!local.rank3Enabled === enabled) return
    return { ...local, rank3Enabled: enabled }
  })
}
export function clearPulse() {
  try {
    localStorage.removeItem(pulseKey)
    cache = undefined
  } catch {
    return false
  }
  notify()
  return true
}

function updateToday(edit: (day: Day, token: string, ranked: boolean) => boolean) {
  return change((local, date) => {
    if (!local?.enabled) return
    const day = dayFor(local.subject, date)
    if (edit(day, local.token, !!local.rank3Enabled)) return withDay(local, day)
  })
}
export function stepPulse(step: Step) {
  if (!steps.includes(step)) return
  change((local, date) => {
    if (!local?.enabled) return
    const last = local.subject.days.at(-1)
    if (last?.date === date && last.steps.includes(step)) return
    const day = dayFor(local.subject, date)
    if (step !== 'visit') day.steps.push(step)
    return withDay(local, day)
  })
}
export function feedbackPulse(reason?: Reason) {
  if (reason !== undefined && !reasons.includes(reason)) return
  updateToday((day) => {
    if (day.feedback === reason) return false
    if (reason === undefined) delete day.feedback
    else day.feedback = reason
    return true
  })
}

type Signal = 'view' | 'open' | 'save'
type Seen = { opened: boolean; saved: boolean }
// The map is private to one mounted grid. Work IDs and filter values never
// enter the persisted daily totals or cross-device data.
export function createPulseLedger() {
  const seen = new Map<string, Seen>()
  let owner = '',
    today = ''
  return (mode: Mode, eligible: boolean, signature: string, id: string, kind: Signal) => {
    if (!id || !pulseModes.includes(mode) || !['view', 'open', 'save'].includes(kind)) return
    let key = ''
    let next: Seen | undefined
    const ok = updateToday((day, token, ranked) => {
      const trial = eligible && ranked && mode === 'personal'
      key = JSON.stringify([mode, trial, signature, id])
      if (owner !== token || today !== day.date) {
        seen.clear()
        owner = token
        today = day.date
      }
      const prior = seen.get(key)
      if (prior && (kind === 'view' || (kind === 'open' ? prior.opened : prior.saved))) return false
      const count = { ...(day.counts[mode] ?? blankCount()) }
      if (!prior && count.views >= 100000) return false
      const add = (c: Counter) => {
        if (!prior) c.views++
        if (kind === 'open') c.opens++
        if (kind === 'save') {
          c.saves++
          if (prior?.opened) c.both++
        }
      }
      if (!day.steps.includes('feed')) day.steps.push('feed')
      add(count)
      day.counts[mode] = count
      if (trial) {
        const counts = { ...(day.rank3?.counts ?? blankCount()) }
        add(counts)
        day.rank3 = { arm: rankingArmFor(token), counts }
      }
      next = {
        opened: !!prior?.opened || kind === 'open',
        saved: !!prior?.saved || kind === 'save',
      }
      return true
    })
    if (ok && next) seen.set(key, next)
  }
}
