import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { pulseFigures, pulsePNG } from '../lib/pulsePrint'
import { sampleSubjects, summarize } from '../lib/pulseStats'
import { blankCount, type Subject } from '../lib/pulseTypes'

const end = '2026-12-23'
const sample = () => summarize(sampleSubjects(end), end, 90)!
const one: Subject = {
  arm: 'B',
  days: [{ date: end, steps: ['visit'], counts: {}, trial: blankCount() }],
}

test('report uses the same display window, rates and participant funnel as the dashboard', () => {
  const stats = sample()
  const data = pulseFigures({ zh: true, stats, source: 'demo' })
  assert.equal(data.label, '模拟数据')
  assert.equal(data.from, stats.from)
  assert.equal(data.to, end)
  assert.equal(data.reported, stats.trend.length)
  assert.equal(data.peak?.views, Math.max(...stats.trend.map((d) => d.views)))
  assert.equal(
    data.summary[2][1],
    ((stats.totals.opens / stats.totals.views) * 100).toFixed(1) + '%',
  )
  assert.equal(
    data.summary[3][1],
    ((stats.totals.saves / stats.totals.views) * 100).toFixed(1) + '%',
  )
  assert.deepEqual(
    data.funnel.map((d) => d.count),
    stats.funnel,
  )
  assert.equal(
    data.funnel[3].conversion,
    ((100 * stats.funnel[3]) / stats.funnel[2]).toFixed(1) + '%',
  )
  assert.deepEqual(
    data.returns.map((d) => d.value),
    stats.retention.map((r) => ((100 * r.returned) / r.eligible).toFixed(1) + '%'),
  )
})

test('a first visit does not fabricate a rate when there are no views or mature returns', () => {
  const data = pulseFigures({ zh: false, stats: summarize([one], end, 30)!, source: 'mine' })
  assert.equal(data.label, 'THIS BROWSER')
  assert.deepEqual(
    data.summary.map((r) => r[1]),
    ['1', '0', '—', '—'],
  )
  assert.deepEqual(
    data.funnel.map((r) => r.conversion),
    ['—', '0.0%', '—', '—'],
  )
  assert.deepEqual(
    data.returns.map((r) => r.value),
    ['—', '—', '—'],
  )
  assert.equal(data.peak?.views, 0)
})

test('public report omits sparse days and denominators, preserves gaps, rejects tiny cohorts', () => {
  const stats = sample()
  stats.trend[1] = { ...stats.trend[1], people: 4, views: 10000000 }
  stats.retention[1] = { day: 7, eligible: 4, returned: 1 }
  const data = pulseFigures({ zh: false, stats, source: 'group' })
  assert.equal(data.label, 'OPT-IN COHORT')
  assert.equal(data.daily[1].views, null)
  assert.notEqual(data.peak?.views, 10000000)
  assert.equal(data.returns[1].value, '—')
  assert.throws(
    () => pulseFigures({ zh: true, stats: summarize([one], end, 7)!, source: 'group' }),
    /Invalid report/,
  )
})

function mock(t: TestContext, key: string, value: unknown) {
  const prev = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { configurable: true, value })
  t.after(() => {
    if (prev) Object.defineProperty(globalThis, key, prev)
    else Reflect.deleteProperty(globalThis, key)
  })
}
for (const zh of [true, false]) {
  test(
    'PNG is bounded, labeled and restricted to the visible aggregate data ' + (zh ? 'zh' : 'en'),
    async (t) => {
      const words: string[] = []
      const noop = () => {}
      const context = {
        save: noop,
        restore: noop,
        translate: noop,
        scale: noop,
        rotate: noop,
        stroke: noop,
        textAlign: '',
        measureText: (s: string) => ({ width: s.length * 23 }),
        fillText(value: string, x: number, y: number, w: number) {
          const left = this.textAlign === 'right' ? x - w : x
          assert.ok(left >= 0 && left + w <= 1200 && y > 0 && y < 1670)
          words.push(value)
        },
        fillRect(x: number, y: number, w: number, h: number) {
          assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1200.01 && y + h <= 1680)
        },
      }
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => context,
        toBlob(cb: BlobCallback, mime: string) {
          assert.equal(mime, 'image/png')
          assert.deepEqual([this.width, this.height], [1200, 1680])
          cb(new Blob(['png'], { type: mime }))
        },
      }
      mock(t, 'Path2D', class {})
      mock(t, 'document', {
        createElement: (name: string) => {
          assert.equal(name, 'canvas')
          return canvas
        },
      })
      const stats = { ...sample(), token: 'PRIVATE_VALUE', notes: 'DO_NOT_DRAW' }
      const file = await pulsePNG({ zh, stats, source: 'demo' })
      assert.equal(file.type, 'image/png')
      assert.deepEqual([canvas.width, canvas.height], [0, 0])
      assert.ok(words.includes(zh ? '模拟数据' : 'SIMULATED DATA'))
      assert.ok(words.some((s) => s.startsWith('D30')))
      assert.doesNotMatch(words.join(' '), /PRIVATE_VALUE|DO_NOT_DRAW|NaN|undefined|Infinity/)
    },
  )
}
