import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  focusStage,
  historyRows,
  movement,
  pairAt,
  periods,
  progress,
  practiceRecord,
  stageLabel,
  studyGroups,
  withCurrent,
} from '../lib/evolution'
import { signals } from '../lib/insightSignals'
import { samplePhotos } from '../lib/photoShelf'
import type { PersonalPhoto } from '../lib/photoTypes'
import { spaceIndex } from '../lib/space'
import { snapshot, type StyleRecord } from '../lib/styleArchive'
import { styleIdentity } from '../lib/styleIdentity'
import { practice } from '../lib/stylePractice'

require.extensions['.css'] = () => {}
const { default: PhotoInsights } =
  require('../app/PhotoInsights') as typeof import('../app/PhotoInsights')

const demo = samplePhotos((ids) => ids)
const localTime = (month: number, day: number) => new Date(2025, month - 1, day, 12, 15).getTime()
const photos: PersonalPhoto[] = demo.map((p, i) => ({
  ...p,
  id: 'local-sensitive-' + i,
  src: 'data:image/jpeg;base64,SecretBytes',
  label: 'Secret name ' + i,
  album: 'Secret album',
  at: i < 4 ? localTime(2, 28) : i < 8 ? localTime(4, 1) : localTime(4, 3),
}))
const early = signals(photos.slice(0, 4))
const late = signals(photos.slice(-4))
const first = snapshot(early, 'likes', 'First <study>', localTime(3, 1), 'style-first')
const last: StyleRecord = {
  ...snapshot(late, 'picked', 'Last study', localTime(5, 1), 'style-last'),
  plan: { axis: 3, done: [0, 2] },
}
const noop = () => {}
const index = spaceIndex({
  boards: [],
  opened: [],
  votes: [],
  shortlist: [],
  hidden: [],
  muted: [],
})
function render(
  zh: boolean,
  list: PersonalPhoto[],
  records: StyleRecord[] = [],
  guest = false,
  selected: string[] = [],
  catalog = index,
) {
  const html = renderToStaticMarkup(
    createElement(PhotoInsights, {
      photos: list,
      selected,
      zh,
      guest,
      index: catalog,
      editable: true,
      hasOwn: !guest && list.length > 0,
      tools: { zh, saved: [], open: noop, toggle: noop },
      evolution: true,
      switchView: noop,
      journal: {
        records,
        commit: async () => assert.fail('Rendering should not persist anything'),
        evolve: noop,
        backup: noop,
        busy: false,
        blocked: false,
      },
      test: noop,
      library: noop,
      upload: noop,
      study: noop,
      color: noop,
      mix: noop,
    }),
  )
  assert.doesNotMatch(
    html,
    /local-sensitive|SecretBytes|Secret name|data:image|NaN|Infinity|href="[^"]*#folio/,
  )
  assert.doesNotMatch(html.replace(/<select\b.*?<\/select>/gs, ''), /Secret album/)
  return html
}
const works = (html: string) => Array.from(html.matchAll(/src="art\/([^"]+)\.webp"/g), (m) => m[1])

for (const zh of [true, false]) {
  const lang = zh ? 'zh' : 'en'
  test(
    lang + ' empty personal evolution offers import without invented profiles or practice',
    () => {
      const html = render(zh, [])
      assert.match(html, zh ? /风格演变/ : /Style evolution/)
      assert.match(html, zh ? /导入照片|导入我的照片/ : /Import photos/)
      assert.doesNotMatch(html, /公开样片|Public samples|<canvas|<progress|导出对照卡|Export card/)
      assert.deepEqual(works(html), [])
    },
  )
  test(lang + ' a single live group can be saved but has no invented comparison', () => {
    const html = render(
      zh,
      photos,
      [],
      false,
      photos.slice(0, 4).map((p) => p.id),
    )
    assert.match(html, zh ? /当前选图/ : /Current selection/)
    assert.ok(html.includes(styleIdentity(early, zh)!.name))
    assert.match(html, zh ? /保存当前档案/ : /Save profile/)
    assert.match(html, zh ? /个性化探索计划/ : /A plan to explore/)
    assert.equal(html.match(/<canvas\b/g)?.length, 1)
    assert.doesNotMatch(html, /公开样片|Public samples|B − A|导出对照卡|Export card|<polyline/)
  })
  test(
    lang +
      ' saved profiles remain accessible after photo removal, including the later practice plan',
    () => {
      const html = render(zh, [], [last, first])
      assert.match(html, zh ? /管理档案/ : /Manage/)
      assert.match(html, zh ? /审美变化时间轴/ : /Style timeline/)
      assert.match(html, zh ? /导出对照卡/ : /Export card/)
      assert.ok(html.includes(practice(late, 3, zh).title))
      assert.match(html, /2 \/ 3/)
      assert.equal((html.match(/checked=""/g) ?? []).length, 2)
      assert.equal((html.match(/<canvas\b/g) ?? []).length, 2)
      assert.match(html, /B − A/)
      assert.match(html, /First &lt;study&gt;/)
      assert.doesNotMatch(html, /First <study>|公开样片|Public samples|value="live"/)
      assert.ok(html.includes(movement(early, late, zh).text))
      assert.ok(html.includes('2025-03-01 12:15') && html.includes('2025-05-01 12:15'))
    },
  )
  test(
    lang + ' sample groups are isolated from personal titles, saved progress and import dates',
    () => {
      const html = render(zh, demo, [last, first], true)
      assert.match(html, zh ? /公开样片演示/ : /Public samples/)
      assert.match(html, zh ? /样片分组/ : /Sample groups/)
      assert.match(html, /0 \/ 3/)
      assert.doesNotMatch(
        html,
        /2025-|First &lt;study|Last study|style-last|style-first|管理档案|Manage|保存当前档案|Save profile|checked=""/,
      )
      assert.equal((html.match(/data-side="/g) ?? []).length, 3)
      const refs = works(html)
      assert.equal(new Set(refs).size, 3)
      assert.ok(refs.every((id) => !demo.some((row) => row.id === 'local-sample-' + id)))
      const filtered = spaceIndex({
        boards: [],
        opened: [],
        votes: [],
        shortlist: [],
        hidden: index.groups.catalog,
        muted: [],
      })
      assert.deepEqual(works(render(zh, demo, [], true, [], filtered)), [])
    },
  )
}

test('Archived stages resume the stored plan if the current selection matches the latest aggregate', () => {
  const html = render(false, photos.slice(-4), [last])
  assert.ok(html.includes(practice(late, 3, false).title))
  assert.match(html, /2 \/ 3/)
  assert.doesNotMatch(html, /Current selection ·|Export card|B − A|<polyline/)
})

test('Only matching import periods share the most recent saved practice, never samples or an older stage', () => {
  const records = [last, first]
  const days = periods(photos, 'day')
  assert.equal(practiceRecord(days[0], records), undefined)
  assert.equal(practiceRecord(days.at(-1)!, records), last)
  assert.equal(practiceRecord(periods(photos.slice(-4), 'month')[0], records), last)
  assert.equal(practiceRecord({ ...days.at(-1)!, kind: 'demo' }, records), undefined)
  assert.equal(practiceRecord(historyRows(records)[0], records), first)
  assert.match(render(true, [], [first]), /已保存这组风格/)
})
test('Restored unordered history sorts chronologically, preserving ties and the original array', () => {
  const peer = { ...first, id: 'style-peer', title: 'Another view' }
  const src = [last, peer, first]
  const rows = historyRows(src)
  assert.deepEqual(
    rows.map((r) => r.key),
    [peer.id, first.id, last.id],
  )
  assert.deepEqual(
    src.map((r) => r.id),
    [last.id, peer.id, first.id],
  )
  assert.equal(stageLabel(rows[1], false, 2), 'First <study> · 2025-03-01 12:15')
  assert.equal(withCurrent(src, signals([]), 'all').length, 3)
  assert.equal(withCurrent(src, late, 'all').length, 3)
  const again = withCurrent(src, early, 'all')
  assert.equal(again.length, 4)
  assert.equal(again.at(-1)?.kind, 'current')
  assert.equal(again.at(-1)?.scope, 'all')
})

test('Import series use local dates, omit empty periods, samples and undated photos, and respect filtering', () => {
  const mixed = [
    ...photos.slice().reverse(),
    { ...demo[0], at: localTime(1, 3) },
    { ...photos[0], at: 0 },
    { ...photos[1], at: NaN },
  ]
  const day = periods(mixed, 'day')
  assert.deepEqual(
    day.map((r) => r.stamp),
    ['2025-02-28', '2025-04-01', '2025-04-03'],
  )
  assert.deepEqual(
    day.map((r) => r.data.count),
    [4, 4, 4],
  )
  const month = periods(mixed, 'month')
  assert.deepEqual(
    month.map((r) => [r.stamp, r.data.count]),
    [
      ['2025-02', 4],
      ['2025-04', 8],
    ],
  )
  assert.deepEqual(periods(photos.slice(-4), 'month')[0].data.axes, late.axes)
  assert.deepEqual(periods(demo, 'day'), [])
})

test('Sample series are disjoint, ordered by warmth, undated and robust to a short demo', () => {
  for (const size of [0, 1, 2, 5, 8, 9, 11, 12]) {
    const subset = demo.slice(0, size)
    const rows = studyGroups(subset)
    assert.equal(rows.length, size >= 9 ? 3 : Math.min(size, 2))
    assert.ok(
      rows.every((r) => r.kind === 'demo' && r.stamp === '' && r.data.count > 0 && !r.record),
    )
    assert.ok(rows.every((r, i) => !i || rows[i - 1].data.axes[1] <= r.data.axes[1]))
    const ids = rows.flatMap((r) => Object.values(r.data.formats).flat())
    assert.deepEqual(ids.sort(), subset.map((p) => p.id).sort())
  }
})

test('Only distinct chronological endpoints are compared; stale or reversed choices recover', () => {
  const rows = periods(photos, 'day')
  const ids = rows.map((r) => r.key)
  const outer = { left: rows[0], right: rows[2] }
  assert.deepEqual(pairAt(rows), outer)
  assert.deepEqual(pairAt(rows, { a: ids[2], b: ids[0] }), outer)
  assert.deepEqual(pairAt(rows, { a: ids[0], b: ids[0] }), outer)
  assert.deepEqual(pairAt(rows, { a: 'missing', b: ids[1] }), outer)
  assert.deepEqual(pairAt(rows, focusStage(rows, ids[0])), { left: rows[0], right: rows[1] })
  assert.deepEqual(pairAt(rows, focusStage(rows, ids[2])), { left: rows[1], right: rows[2] })
  assert.equal(focusStage(rows, 'unknown'), undefined)
  assert.deepEqual(pairAt([]), { left: undefined, right: undefined })
  assert.deepEqual(pairAt([rows[0]]), { left: undefined, right: rows[0] })
})

test('Movements use B minus A, deterministic ties, and distinguish zero from small differences', () => {
  const a = { ...early, axes: [50, 50, 50, 50, 50] }
  const b = { ...late, axes: [49, 81, 19, 50, 47] }
  const shift = movement(a, b, true)
  assert.deepEqual(shift.delta, [-1, 31, -31, 0, -3])
  assert.equal(shift.biggest, 1)
  assert.match(shift.title, /暖/)
  assert.match(movement(b, a, false).title, /Cooler/)
  assert.match(movement(a, a, true).text, /相同/)
  assert.match(movement(a, { ...a, axes: [54, 50, 50, 50, 50] }, false).title, /similar/i)
})

test('Practice toggles preserve the prior record and ignore non-step indices', () => {
  const steps = [0, 2]
  assert.deepEqual(progress(steps, 1), [0, 1, 2])
  assert.deepEqual(progress(steps, 0), [2])
  for (const bad of [-1, 3, 1.5, NaN]) assert.deepEqual(progress(steps, bad), steps)
  assert.deepEqual(steps, [0, 2])
})
