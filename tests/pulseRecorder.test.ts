import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { observePulseGrid } from '../app/usePulseGrid'
import {
  armFor,
  rankingArmFor,
  validateSubject,
  blankCount,
  dateShift,
  pulseDate,
} from '../lib/pulseTypes'
import {
  activePulse,
  configureRanking,
  clearPulse,
  configurePulse,
  createPulseLedger,
  feedbackPulse,
  pulseKey,
  readPulse,
  stepPulse,
  subscribePulse,
  trialArm,
} from '../lib/pulseRecorder'

function replace(t: TestContext, name: string, value: unknown) {
  const before = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, value })
  t.after(() => {
    if (before) Object.defineProperty(globalThis, name, before)
    else Reflect.deleteProperty(globalThis, name)
  })
}
function install(t: TestContext) {
  const storage = {
    raw: null as string | null,
    blocked: false,
    getItem(key: string) {
      assert.equal(key, pulseKey)
      return this.raw
    },
    setItem(key: string, value: string) {
      assert.equal(key, pulseKey)
      if (this.blocked) throw Error('full')
      this.raw = value
    },
    removeItem(key: string) {
      assert.equal(key, pulseKey)
      if (this.blocked) throw Error('blocked')
      this.raw = null
    },
  }
  replace(t, 'localStorage', storage)
  return storage
}

test('opt-in only, stable random arm, no hidden tracking during pause and explicit erasure', (t) => {
  const storage = install(t)
  const log = createPulseLedger()
  let calls = 0
  const stop = subscribePulse(() => calls++)
  t.after(stop)
  stepPulse('camp')
  feedbackPulse('fit')
  log('personal', true, 'drawer', 'private', 'open')
  assert.equal(storage.raw, null)
  assert.equal(calls, 0)
  assert.equal(configurePulse(true, true), true)
  const first = readPulse()!
  assert.equal(first, readPulse())
  assert.match(first.token, /^[0-9a-f]{64}$/)
  assert.equal(first.subject.arm, armFor(first.token))
  assert.equal(activePulse(), true)
  assert.equal(trialArm(), undefined)
  assert.equal(configureRanking(true), true)
  assert.equal(trialArm(), rankingArmFor(first.token))
  assert.deepEqual(first.subject.days[0].steps, ['visit'])
  assert.equal(first.share, true)
  stepPulse('camp')
  stepPulse('camp')
  feedbackPulse('fit')
  feedbackPulse('miss')
  assert.equal(calls, 5)
  assert.deepEqual(readPulse()?.subject.days[0].steps, ['visit', 'camp'])
  assert.equal(readPulse()?.subject.days[0].feedback, 'miss')
  assert.deepEqual(first.subject.days[0].steps, ['visit'])
  configurePulse(false, false)
  const paused = storage.raw
  assert.equal(activePulse(), false)
  assert.equal(configureRanking(true), false)
  assert.equal(trialArm(), undefined)
  log('personal', true, 'drawer', 'private', 'open')
  stepPulse('advisor')
  feedbackPulse('other')
  assert.equal(storage.raw, paused)
  configurePulse(true, false)
  assert.equal(readPulse()?.token, first.token)
  assert.equal(readPulse()?.share, false)
  assert.equal(activePulse(), true)
  assert.equal(trialArm(), undefined)
  assert.equal(configureRanking(true), true)
  assert.equal(trialArm(), rankingArmFor(first.token))
  feedbackPulse()
  assert.equal(readPulse()?.subject.days[0].feedback, undefined)
  assert.equal(clearPulse(), true)
  assert.equal(readPulse(), undefined)
  assert.equal(storage.raw, null)
  stop()
  const n = calls
  configurePulse(true, false)
  assert.equal(calls, n)
  assert.notEqual(readPulse()?.token, first.token)
})

test('work + distinct list dedupe, independent direct saves, ordered open→save, no persisted work IDs or filter text', (t) => {
  const storage = install(t)
  configurePulse(true, false)
  configureRanking(true)
  const log = createPulseLedger()
  const list = 'private-filter'
  const visit = (kind: 'view' | 'open' | 'save') =>
    log('personal', true, list, 'private-work', kind)
  visit('view')
  visit('view')
  visit('open')
  visit('open')
  visit('save')
  visit('save')
  const copy = readPulse()!
  assert.deepEqual(copy.subject.days[0].rank3?.counts, { views: 1, opens: 1, saves: 1, both: 1 })
  assert.equal(copy.revision, 5)
  log('personal', true, list, 'direct', 'save')
  log('personal', true, list, 'direct', 'open')
  log('personal', true, list, 'direct', 'save')
  log('personal', true, 'different', 'private-work', 'view')
  visit('open')
  log('personal', false, 'tuned', 'private-work', 'view')
  log('explore', false, 'tuned', 'private-work', 'open')
  const day = readPulse()!.subject.days[0]
  assert.deepEqual(day.steps, ['visit', 'feed'])
  assert.deepEqual(day.rank3?.counts, { views: 3, opens: 2, saves: 2, both: 1 })
  assert.deepEqual(day.counts.personal, { views: 4, opens: 2, saves: 2, both: 1 })
  assert.deepEqual(day.counts.explore, { views: 1, opens: 1, saves: 0, both: 0 })
  assert.doesNotMatch(storage.raw!, /private|direct|different|tuned/)
  assert.deepEqual(copy.subject.days[0].counts.personal, { views: 1, opens: 1, saves: 1, both: 1 })
  clearPulse()
  configurePulse(true, false)
  configureRanking(true)
  visit('open')
  assert.deepEqual(readPulse()?.subject.days[0].rank3?.counts, {
    views: 1,
    opens: 1,
    saves: 0,
    both: 0,
  })
})

test('Shanghai midnight starts a new record and calendar retention rolls off at day 90', (t) => {
  install(t)
  const start = Date.parse('2026-02-11T15:59:59.000Z')
  t.mock.timers.enable({ apis: ['Date'], now: start })
  const log = createPulseLedger()
  configurePulse(true, false)
  configureRanking(true)
  log('personal', true, 'x', 'one', 'open')
  t.mock.timers.tick(1000)
  log('personal', true, 'x', 'one', 'save')
  const data = readPulse()!.subject.days
  assert.deepEqual(
    data.map((d) => d.date),
    ['2026-02-11', '2026-02-12'],
  )
  assert.deepEqual(data[1].rank3?.counts, { views: 1, opens: 0, saves: 1, both: 0 })
  t.mock.timers.tick(89 * 86400000)
  stepPulse('visit')
  assert.deepEqual(
    readPulse()?.subject.days.map((d) => d.date),
    [dateShift(pulseDate(), -89), pulseDate()],
  )
})

test('quota failure does not count phantom views, clobber corrupt consent, or resurrect cleared data', (t) => {
  const db = install(t)
  db.blocked = true
  assert.equal(configurePulse(true, true), false)
  assert.equal(readPulse(), undefined)
  db.blocked = false
  configurePulse(true, false)
  configureRanking(true)
  db.blocked = true
  const record = createPulseLedger()
  record('personal', true, 'x', 'one', 'open')
  assert.deepEqual(readPulse()?.subject.days[0].trial, blankCount())
  assert.equal(clearPulse(), false)
  db.blocked = false
  record('personal', true, 'x', 'one', 'open')
  assert.equal(readPulse()?.subject.days[0].rank3?.counts.views, 1)
  const original = readPulse()!
  for (const malformed of [
    'bad',
    JSON.stringify({ ...original, identity: 'oops' }),
    JSON.stringify({ ...original, token: 'bad' }),
    JSON.stringify({ ...original, rank3Enabled: 1 }),
    JSON.stringify({ ...original, enabled: false, rank3Enabled: true }),
    JSON.stringify({
      ...original,
      subject: { ...original.subject, arm: original.subject.arm === 'A' ? 'B' : 'A' },
    }),
    JSON.stringify({
      ...original,
      subject: { ...original.subject, days: [...original.subject.days, ...original.subject.days] },
    }),
  ]) {
    db.raw = malformed
    assert.equal(readPulse(), undefined)
    stepPulse('feed')
    assert.equal(configurePulse(true, true), false)
    assert.equal(db.raw, malformed)
  }
  clearPulse()
  record('personal', true, 'x', 'one', 'open')
  assert.equal(db.raw, null)
})

test('loaded image requires a full visible second; scroll, hidden tabs, dialogs and teardown cancel timers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let intersect: (entries: unknown[]) => void = () => {}
  let modal = false
  const mutations = new Map<unknown, () => void>()
  replace(
    t,
    'IntersectionObserver',
    class {
      constructor(cb: typeof intersect) {
        intersect = cb
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  replace(
    t,
    'MutationObserver',
    class {
      constructor(private cb: () => void) {}
      observe(key: unknown) {
        mutations.set(key, this.cb)
      }
      disconnect() {}
    },
  )
  const doc = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    body: {},
    querySelector: () => (modal ? {} : null),
  })
  const img = Object.assign(new EventTarget(), {
    complete: false,
    naturalWidth: 0,
    closest: () => ({ dataset: { pulseId: 'tile' } }),
  })
  const grid = Object.assign(img, {
    ownerDocument: doc,
    querySelectorAll: () => [img],
    contains: () => true,
  })
  const seen: string[] = []
  const stop = observePulseGrid(grid as unknown as HTMLElement, (id) => seen.push(id))
  const move = (ratio: number) =>
    intersect([{ target: img, isIntersecting: true, intersectionRatio: ratio }])
  const tick = (n: number) => t.mock.timers.tick(n)
  move(0.75)
  tick(1000)
  img.complete = true
  img.naturalWidth = 300
  img.dispatchEvent(new Event('load'))
  tick(950)
  move(0.49)
  tick(200)
  move(0.5)
  tick(950)
  doc.visibilityState = 'hidden'
  doc.dispatchEvent(new Event('visibilitychange'))
  tick(2000)
  doc.visibilityState = 'visible'
  doc.dispatchEvent(new Event('visibilitychange'))
  tick(950)
  modal = true
  mutations.get(doc.body)!()
  tick(2000)
  modal = false
  mutations.get(doc.body)!()
  tick(999)
  assert.deepEqual(seen, [])
  tick(1)
  assert.deepEqual(seen, ['tile'])
  move(0.2)
  move(0.8)
  stop()
  tick(2000)
  assert.deepEqual(seen, ['tile'])
})

test('legacy consent never enrolls a browser in ranking and its same-day trial counts stay intact', (t) => {
  const storage = install(t)
  const token = '0001' + 'ac'.repeat(30)
  const trial = { views: 6, opens: 3, saves: 2, both: 1 }
  const legacy = {
    enabled: true,
    share: true,
    revision: 80,
    token,
    subject: {
      arm: 'A',
      days: [
        {
          date: pulseDate(),
          steps: ['visit', 'feed'],
          counts: { personal: trial },
          trial,
        },
      ],
    },
  }
  storage.raw = JSON.stringify(legacy)
  assert.equal(activePulse(), true)
  assert.equal(trialArm(), undefined)
  assert.equal(storage.raw, JSON.stringify(legacy))
  const log = createPulseLedger()
  log('personal', true, 'default', 'image', 'view')
  assert.equal(readPulse()?.subject.days[0].rank3, undefined)
  assert.equal(configureRanking(true), true)
  assert.equal(trialArm(), 'B')
  assert.equal(readPulse()?.share, true)
  log('personal', true, 'default', 'image', 'save')
  log('personal', false, 'manual', 'image', 'open')
  log('explore', true, 'other', 'image', 'save')
  const enrolled = readPulse()!
  const recorded = { arm: 'B', counts: { views: 1, opens: 0, saves: 1, both: 0 } }
  assert.deepEqual(enrolled.subject.days[0].rank3, recorded)
  assert.equal(configureRanking(false), true)
  assert.equal(activePulse(), true)
  assert.equal(trialArm(), undefined)
  log('personal', true, 'default', 'image', 'open')
  const row = readPulse()!
  assert.deepEqual(row.subject.days[0].trial, trial)
  assert.deepEqual(row.subject.days[0].rank3, recorded)
  assert.deepEqual(row.subject.days[0].counts.personal, { views: 9, opens: 5, saves: 3, both: 1 })
  assert.deepEqual(validateSubject(row.subject, pulseDate(), token), row.subject)
  assert.equal(configurePulse(true, false), true)
  assert.ok(configureRanking(true))
  assert.equal(readPulse()?.share, false)
  assert.equal(trialArm(), 'B')
  assert.equal(readPulse()?.token, token)
})
