import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { LogStatus } from '../lib/practiceLog'
import test from 'node:test'
import assert from 'node:assert/strict'
import type { Attempt } from '../lib/practice'
import { appendPractice, logLimit, readPractice, serializePractice } from '../lib/practiceLog'

function sample(i = 0): Attempt {
  return {
    day: i % 7,
    level: (i % 3) + 1,
    at: Date.UTC(2026, 10, 1) + i,
    before: [i % 101, 20, 30, 40, 0],
    after: [100, 60, 70, 80, 90],
  }
}
const encode = (...attempts: unknown[]) => JSON.stringify({ version: 1, attempts })

test('Practice backup round trips 200 measurements in chronological order, newest first', () => {
  assert.deepEqual(readPractice(serializePractice([])), [])
  const rows = Array.from({ length: logLimit }, (_, i) => sample(i))
  const copy = readPractice(serializePractice(rows))
  assert.deepEqual(copy, rows.slice().reverse())
  assert.throws(() => appendPractice(copy, sample(200)), /full/)
  assert.throws(() => readPractice(encode(...rows, sample(200))), /invalid/)
  assert.equal(copy.length, 200)
})

test('The same assignment and pair cannot be replayed by changing the time or difficulty', () => {
  const a = sample()
  const changed = { ...a, at: a.at + 1, level: 3 }
  assert.throws(() => appendPractice([a], changed), /duplicate/)
  assert.throws(() => readPractice(encode(a, changed)), /duplicate/)
  const copy = appendPractice([a], { ...changed, day: 2 })
  a.before[0] = 75
  assert.equal(copy[1].before[0], 0)
  assert.equal(copy[0].day, 2)
})

test('Reject foreign versions, unknown fields, corrupt dimensions, dates and ranges', () => {
  for (const raw of [
    '',
    '[]',
    'null',
    ' '.repeat(128 * 1024) + encode(),
    '{"version":2,"attempts":[]}',
    '{"version":1,"attempts":[],"notes":[]}',
    '{"version":1,"runs":[]}',
  ]) {
    assert.throws(() => readPractice(raw), /invalid/)
  }
  for (const patch of [
    { photo: 'data:image/png' },
    { name: 'private' },
    { day: 7 },
    { day: -1 },
    { level: 0 },
    { level: 4 },
    { level: '2' },
    { at: -1 },
    { at: 0.1 },
    { at: Number.MAX_SAFE_INTEGER },
    { after: null },
    { before: [0, 1, 2, 3] },
    { after: [1, 2, 3, 4, 5, 6] },
    { after: [1.5, 2, 3, 4, 5] },
    { before: [0, 1, 2, 3, 101] },
    { before: [0, 1, 2, 3, -1] },
  ]) {
    const bad = { ...sample(), ...patch }
    assert.throws(() => readPractice(encode(sample(1), bad)), /invalid/)
    assert.throws(() => serializePractice([bad as Attempt]), /invalid/)
  }
})

require.extensions['.css'] = () => {}
const PracticeReport = (require('../app/PracticeReport') as typeof import('../app/PracticeReport'))
  .default
const noop = () => {}
function report(rows: Attempt[], zh = true, status: LogStatus = 'local') {
  return renderToStaticMarkup(
    createElement(PracticeReport, {
      zh,
      rows,
      status,
      journal: { version: 1, runs: [] },
      start: noop,
      replace: noop,
      card: noop,
    }),
  )
}

test('A first visit offers a real assignment and restore, without fabricated history', () => {
  const html = report([])
  assert.match(html, /从一组前后对照开始/)
  assert.match(html, /从备份恢复/)
  assert.doesNotMatch(html, /导出成长卡|下载 JSON|<details|100%/)
  assert.match(report([], false), /Start recommended lesson/)
})

test('Compare the first and latest pairs only at the same difficulty', () => {
  const initial = { ...sample(), after: [40, 24, 30, 40, 50] }
  const repeat = { ...sample(), at: initial.at + 1 }
  assert.match(report([repeat, initial]), /完成度 \+50 个百分点/)
  const advanced = report([{ ...repeat, level: 2 }, initial], false)
  assert.match(advanced, /Level changed/)
  assert.doesNotMatch(advanced, /\+50 pts/)
  assert.match(advanced, /Export growth card/)
})

test('Limit rendered history and disable overwrites when storage conflicts', () => {
  const rows = Array.from({ length: 12 }, (_, i) => sample(12 - i))
  const html = report(rows, true, 'conflict')
  assert.equal(html.match(/<details/g)?.length, 5)
  assert.match(html, /更早的练习/)
  assert.match(html, /其他页面修改了实拍记录/)
  assert.equal(html.match(/<button[^>]+disabled=""/g)?.length, 6)
  assert.match(report(rows, false, 'blocked'), /Storage unavailable/)
})
