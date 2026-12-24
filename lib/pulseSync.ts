import { clearPulse, configurePulse, readPulse, subscribePulse, type Local } from './pulseRecorder'
import { rankingExperiment } from './pulseTypes'
import type { PulseSummary } from './pulseStats'

export type SyncState = 'local' | 'scheduled' | 'syncing' | 'synced' | 'error' | 'withdraw'
const marker = 'tastedna.study.participated'
let state: SyncState = 'local'
const events = new Set<() => void>()
let active: AbortController | undefined
let busy = false
export function studyAvailable() {
  return (
    typeof document !== 'undefined' &&
    location.protocol === 'https:' &&
    !!document.querySelector('meta[name="tastedna-study"][content="v1"]')
  )
}
export function owesWithdrawal() {
  try {
    return localStorage.getItem(marker) === '1'
  } catch {
    return false
  }
}
export const syncState = () => state
function notify(s: SyncState) {
  state = s
  events.forEach((f) => f())
}
export function onSync(f: () => void) {
  events.add(f)
  return () => {
    events.delete(f)
  }
}

async function send(row: Local, withdraw: boolean, signal: AbortSignal) {
  if (!studyAvailable()) throw Error()
  const res = await fetch('/study/v1/' + (withdraw ? 'withdraw' : 'share'), {
    method: 'POST',
    credentials: 'omit',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    referrerPolicy: 'origin',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-TasteDNA-Study': '1' },
    body: JSON.stringify({
      token: row.token,
      revision: row.revision,
      ...(withdraw ? {} : { subject: row.subject }),
    }),
  })
  if (!res.ok || !(await res.json()).ok) throw Error()
}
export async function syncPulse() {
  if (busy || !studyAvailable()) return
  const row = readPulse()
  if (!row?.share || !row.enabled) return
  active?.abort()
  const run = new AbortController()
  active = run
  const timer = setTimeout(() => run.abort(), 12000)
  notify('syncing')
  try {
    localStorage.setItem(marker, '1')
    await send(row, false, run.signal)
    if (active === run && readPulse()?.revision === row.revision) notify('synced')
  } catch {
    if (active === run && readPulse()?.revision === row.revision) notify('error')
  } finally {
    clearTimeout(timer)
    if (active === run) active = undefined
  }
}

export function scheduleStudy() {
  if (!studyAvailable()) return
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    clearTimeout(timer)
    if (!readPulse()?.share) {
      active?.abort()
      active = undefined
      notify(owesWithdrawal() ? 'withdraw' : 'local')
      return
    }
    notify('scheduled')
    timer = setTimeout(syncPulse, 1300)
  }
  schedule()
  const off = subscribePulse(schedule)
  window.addEventListener('online', schedule)
  return () => {
    off()
    window.removeEventListener('online', schedule)
    clearTimeout(timer)
  }
}

// Pause first even when offline. Retain the capability until deletion is acknowledged.
export async function stopStudy(action: 'pause' | 'local' | 'clear') {
  if (busy) return false
  busy = true
  const run = new AbortController()
  const timer = setTimeout(() => run.abort(), 12000)
  try {
    const before = readPulse()
    if (before?.enabled && !configurePulse(action === 'local', false)) return false
    active?.abort()
    active = undefined
    if (owesWithdrawal()) {
      const row = readPulse()
      if (!row || row.share) throw Error()
      notify('withdraw')
      await send(row, true, run.signal)
      if (readPulse()?.share || row.token !== readPulse()?.token) throw Error()
      localStorage.removeItem(marker)
    }
    notify('local')
    return action === 'clear' ? clearPulse() : true
  } catch {
    notify('withdraw')
    return false
  } finally {
    busy = false
    clearTimeout(timer)
  }
}

export async function groupReport(
  span: number,
  signal: AbortSignal,
): Promise<{ stats: PulseSummary | null; asOf: string }> {
  if (!studyAvailable()) throw Error()
  const response = await fetch(
    '/study/v1/report?span=' + span + '&experiment=' + rankingExperiment,
    {
      signal,
      credentials: 'omit',
      cache: 'no-store',
      mode: 'same-origin',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    },
  )
  if (!response.ok) throw Error()
  const body = await response.json()
  if (
    !body ||
    !/^\d{4}-\d{2}-\d{2}$/.test(body.asOf) ||
    !(
      body.stats === null ||
      (body.stats?.experiment === rankingExperiment &&
        body.stats?.span === span &&
        body.stats?.totals?.people >= 5 &&
        body.stats?.to === body.asOf)
    )
  )
    throw Error()
  return body
}
