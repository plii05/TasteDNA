import {
  armFor,
  validateSubject,
  dateShift,
  pulseDate,
  type Subject,
  type Experiment,
  rankingExperiment,
  varietyExperiment,
} from '../lib/pulseTypes'
import { summarize } from '../lib/pulseStats'

type Result = { results: Record<string, unknown>[] }
type Statement = { bind(...args: (string | number)[]): Statement; all(): Promise<Result> }
export type Database = { prepare(q: string): Statement; batch(s: Statement[]): Promise<Result[]> }
const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
const error = (status: number) => reply({ error: status }, status)
const maxBytes = 92 * 1024

// Anonymous capability. Only the digest is stored, never returned to clients.
async function visitor(token: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode('pulse-28/' + token),
  )
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function read(req: Request) {
  const reader = req.body?.getReader()
  if (!reader) throw Error()
  let size = 0
  const bytes = new Uint8Array(maxBytes)
  while (true) {
    const part = await reader.read()
    if (part.done) break
    if (size + part.value.length > maxBytes) {
      await reader.cancel()
      throw Error()
    }
    bytes.set(part.value, size)
    size += part.value.length
  }
  return JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)))
}

async function report(db: Database, span: number, today: string, experiment: Experiment) {
  const minDate = dateShift(today, -89)
  // Limit the whole window rather than silently sampling a subset of people.
  const query = db
    .prepare(
      'SELECT visitor,arm,metrics FROM pulse_days WHERE date BETWEEN ? AND ? ORDER BY date,visitor LIMIT 10001',
    )
    .bind(minDate, today)
  const { results } = await query.all()
  if (results.length > 10000) return error(503)
  const users = new Map<string, Subject>()
  for (const r of results) {
    const key = String(r.visitor)
    let item = users.get(key)
    if (!item) users.set(key, (item = { arm: r.arm === 'A' ? 'A' : 'B', days: [] }))
    item.days.push(JSON.parse(String(r.metrics)))
  }
  return reply({ asOf: today, stats: summarize([...users.values()], today, span, 5, experiment) })
}

export async function handleStudy(req: Request, db: Database): Promise<Response> {
  const url = new URL(req.url)
  const today = pulseDate()
  const earliest = dateShift(today, -89)
  if (req.headers.has('origin') && req.headers.get('origin') !== url.origin) return error(403)
  try {
    if (url.pathname === '/study/v1/report') {
      if (req.method !== 'GET') return error(405)
      const span = Number(url.searchParams.get('span'))
      if (![7, 30, 90].includes(span)) return error(400)
      // Unversioned v2 clients must never label a ranking result as 35% vs 65%.
      const experiment = url.searchParams.get('experiment') ?? varietyExperiment
      if (experiment !== rankingExperiment && experiment !== varietyExperiment) return error(400)
      return await report(db, span, today, experiment)
    }
    const exit = url.pathname === '/study/v1/withdraw'
    if (!exit && url.pathname !== '/study/v1/share') return error(404)
    if (req.method !== 'POST') return error(405)
    if (req.headers.get('X-TasteDNA-Study') !== '1' || req.headers.get('origin') !== url.origin)
      return error(403)
    if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') return error(415)
    if (Number(req.headers.get('content-length')) > maxBytes) return error(413)
    let token: string, revision: number, subject: Subject | undefined
    try {
      const raw = await read(req)
      token = raw.token
      revision = raw.revision
      if (
        typeof token !== 'string' ||
        !/^[a-f0-9]{64}$/.test(token) ||
        !Number.isSafeInteger(revision) ||
        revision < 1 ||
        Object.keys(raw).length !== (exit ? 2 : 3)
      )
        return error(400)
      if (!exit) {
        subject = validateSubject(raw.subject, today, token)
        if (
          subject.arm !== armFor(token) ||
          !subject.days.length ||
          subject.days.length !== raw.subject.days.length
        )
          return error(400)
        if (
          subject.days.some(
            (d) =>
              d.steps.includes('register') ||
              Object.values(d.counts).some((c) => c.views > 0 && !d.steps.includes('feed')),
          )
        )
          return error(400)
      }
    } catch {
      return error(400)
    }
    const key = await visitor(token)
    const sql = (query: string, ...values: (string | number)[]) => db.prepare(query).bind(...values)
    // One D1 transaction. Replacing a complete snapshot lets the participant
    // retract feedback and makes retries idempotent. Older uploads cannot
    // undo a withdrawal, even if requests are delivered out of order.
    const batch = [
      sql('DELETE FROM pulse_days WHERE date < ?', earliest),
      sql('DELETE FROM pulse_participants WHERE touched < ?', earliest),
      sql(
        `INSERT INTO pulse_participants(visitor,revision,touched,withdrawn) VALUES(?,?,?,?)
        ON CONFLICT(visitor) DO UPDATE SET revision=excluded.revision,touched=excluded.touched,withdrawn=excluded.withdrawn
        WHERE excluded.revision>pulse_participants.revision
        OR (excluded.revision=pulse_participants.revision AND excluded.withdrawn=1)`,
        key,
        revision,
        today,
        exit ? 1 : 0,
      ),
      sql(
        'DELETE FROM pulse_days WHERE visitor=? AND EXISTS (SELECT 1 FROM pulse_participants WHERE visitor=? AND revision=? AND withdrawn=?)',
        key,
        key,
        revision,
        exit ? 1 : 0,
      ),
    ]
    if (subject)
      batch.push(
        sql(
          `INSERT INTO pulse_days(visitor,date,arm,metrics)
      SELECT ?,json_extract(j.value,'$.date'),?,j.value FROM json_each(?) j
      WHERE EXISTS (SELECT 1 FROM pulse_participants WHERE visitor=? AND revision=? AND withdrawn=0)`,
          key,
          subject.arm,
          JSON.stringify(subject.days),
          key,
          revision,
        ),
      )
    batch.push(sql('SELECT revision,withdrawn FROM pulse_participants WHERE visitor=?', key))
    const result = (await db.batch(batch)).at(-1)?.results[0]
    if (!result || result.revision !== revision || result.withdrawn !== (exit ? 1 : 0))
      return error(409)
    return reply({ ok: true })
  } catch {
    return error(503)
  }
}
