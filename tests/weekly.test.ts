import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, tags } from '../lib/gallery'
import { eligible } from '../lib/recipes'
import {
  issueBoard,
  issue,
  issues,
  weekKey,
  weekInfo,
  coverFirst,
  type WeeklyInput,
} from '../lib/weekly'
import { paintIssue } from '../lib/weeklyPrint'
import { tasteBoards } from '../lib/archive'
import { exportBackup, readBackup } from '../lib/transfer'
import { pickCode, readPicks } from '../lib/pickTogether'
require.extensions['.css'] = () => {}
const { default: Weekly, validDraft } = require('../app/Weekly') as typeof import('../app/Weekly')
const now = new Date(2026, 11, 22, 10).getTime()
const base: WeeklyInput = {
  key: weekKey(now),
  target: Array(8).fill(0.5),
  positive: [],
  hidden: [],
  muted: [],
  boards: [{ id: 'main', name: '', ids: [] }],
}
const noop = () => {}
test('issues turn at local Monday, including across years, with twelve distinct prompts', () => {
  assert.equal(weekKey(new Date(2027, 0, 3, 23, 59, 59).getTime()), '20261228')
  assert.equal(weekKey(new Date(2027, 0, 4).getTime()), '20270104')
  assert.equal(weekInfo('20261228', true).stamp, '2026.12.28 – 2027.01.03')
  assert.equal(weekInfo(base.key, true).title, '林间停留')
  const weeks = Array.from(
    { length: 13 },
    (_, i) => weekInfo(weekKey(new Date(2026, 11, 22 + i * 7).getTime()), false).ink,
  )
  assert.equal(new Set(weeks).size, 12)
  assert.equal(weeks[0], weeks[12])
})
test('guest and personal issues are repeatable with six distinct works, and a fresh reroll', () => {
  const first = issue(base)
  assert.deepEqual(first, issue(base))
  assert.equal(first.personal, false)
  const next = issue(base, first)
  assert.equal(new Set([...first.ids, ...next.ids]).size, 12)
  assert.ok(new Set(first.ids.map((id) => byId[id].cat)).size >= 3)
  const input = { ...base, positive: first.ids.map((id) => byId[id]) }
  assert.equal(validDraft(first, input), undefined)
  const mine = issue(input)
  assert.equal(mine.personal, true)
  assert.deepEqual(mine, issue(input))
  assert.notDeepEqual(mine.ids, first.ids)
  assert.deepEqual(validDraft(mine, input), mine)
})
test('weekly draft, reroll and archive respect visibility changes, including exhausted sources', () => {
  const first = issue(base),
    works = first.ids.map((id) => byId[id])
  const muted = tags(works[0]).slice(0, 1)
  assert.equal(validDraft(first, { ...base, muted }), undefined)
  assert.equal(validDraft(first, { ...base, hidden: [first.ids[1]] }), undefined)
  const hidden = all.filter((a) => !first.ids.includes(a.id) || a === works[1]).map((a) => a.id)
  const ids = eligible(works, hidden, muted).map((a) => a.id)
  const input = { ...base, hidden, muted }
  assert.deepEqual(new Set(issue(input, first).ids), new Set(ids))
  const b = issueBoard(base.key, first.ids, [], true, now)!
  assert.deepEqual(issues([b], base.key, hidden, muted)[0].ids, ids)
  assert.deepEqual(issue({ ...input, hidden: all.map((a) => a.id) }).ids, [])
})
test('moving the cover preserves every slot through archive, backup and invitation without introducing likes', () => {
  const draft = issue(base)
  const ids = coverFirst(draft.ids, draft.ids[3])
  assert.deepEqual(ids, [draft.ids[3], ...draft.ids.filter((_, i) => i !== 3)])
  const entry = issueBoard(base.key, ids, base.boards, true, now)!
  const boards = [...base.boards, entry]
  const state = { boards, zh: true, night: false, done: null, draft: null, history: [], hidden: [] }
  const restored = readBackup(exportBackup(state, now), state).state.boards
  assert.deepEqual(tasteBoards(restored), base.boards)
  const [row] = issues(restored, base.key, [], [])
  assert.deepEqual(row.ids, ids)
  assert.equal(row.name, entry.name)
  const code = pickCode({ ids: row.ids, host: [0, 1] })
  assert.deepEqual(readPicks('#together/' + code)?.ids, ids)
  assert.notEqual(issueBoard(base.key, ids, boards, true, now)!.id, entry.id)
  assert.equal(issues(restored, '20261214', [], []).length, 0)
  for (const key of ['20261220', '20261237', '20260230', 'notadate'])
    assert.equal(issues([{ ...entry, id: 'week-' + key + '-10' }], base.key, [], []).length, 0)
})
test('cover compositor places the featured work first and prints the same issue dates and credits in both layouts', () => {
  const draft = issue(base)
  for (const n of [1, 6]) {
    const works = coverFirst(draft.ids, draft.ids[2])
      .slice(0, n)
      .map((id) => byId[id])
    const images = works.map((a) => ({
      naturalWidth: a.w,
      naturalHeight: a.h,
    })) as HTMLImageElement[]
    const copies: string[] = [],
      placed: HTMLImageElement[] = []
    const ctx = {
      fillRect: noop,
      fillText: (x: string) => copies.push(x),
      drawImage: (img: HTMLImageElement) => placed.push(img),
    } as unknown as CanvasRenderingContext2D
    paintIssue(ctx, images, works, base.key, true)
    assert.deepEqual(placed, images)
    assert.ok(copies.includes(weekInfo(base.key, true).stamp))
    assert.ok(copies.includes(weekInfo(base.key, true).title))
    for (const a of works) assert.ok(copies.join(' ').includes(a.credit))
    assert.throws(() => paintIssue(ctx, [], works, base.key, true))
  }
})
test('bilingual guest page labels editorial selection, never marks arbitrary boards as issues', () => {
  for (const zh of [true, false]) {
    const content = renderToStaticMarkup(
      createElement(Weekly, {
        ...base,
        now,
        tools: { zh, saved: [], open: noop, toggle: noop },
        remember: noop,
        book: noop,
        invite: noop,
        explore: noop,
        archive: () => undefined,
        board: noop,
      }),
    )
    assert.ok(content.includes(zh ? '编辑精选' : 'Editors’ selection'))
    assert.ok(content.includes(zh ? '林间停留' : 'Forest pause'))
    assert.ok(content.includes(zh ? '邀好友同选' : 'Pick together'))
  }
})
