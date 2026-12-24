import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, path } from '../lib/gallery'
import {
  trialPool,
  trialPreview,
  beginTrial,
  trialStep,
  trialReport,
  type Trial,
} from '../lib/blindTrial'

require.extensions['.css'] = () => {}
const { default: BlindTrial, TrialPanel } =
  require('../app/BlindTrial') as typeof import('../app/BlindTrial')

test('match ranks after removing overlap, preserve original ranks and never admit a photo below rank ten', () => {
  const left = all.slice(0, 11)
  const right = [
    left[1],
    all[12],
    left[6],
    all[14],
    left[4],
    left[2],
    left[5],
    left[3],
    left[8],
    left[9],
    all[15],
  ]
  const pool = trialPool(left, right)
  assert.equal(pool.shared, 8)
  assert.deepEqual(
    pool.pairs.map((p) => [p.left.rank, p.right.rank]),
    [
      [1, 2],
      [8, 4],
    ],
  )
  assert.deepEqual(
    pool.pairs.map((p) => [p.left.art.id, p.right.art.id]),
    [
      [left[0].id, all[12].id],
      [left[7].id, all[14].id],
    ],
  )
  const short = trialPool([left[1], left[1], left[2], left[4]], [left[2], all[15]])
  assert.equal(short.shared, 1)
  assert.equal(short.hybrid, 3)
  assert.equal(short.pairs.length, 1)
  assert.equal(short.pairs[0].left.art, left[1])
  assert.equal(trialPool(left.slice(0, 9), left).pairs.length, 0)
})

test('independent assignment preserves rank pairing, equalizes sides, and keeps both shortlists out of the preview when disjoint', () => {
  for (let n = 1; n <= 10; n++) {
    const left = all.slice(0, n),
      right = all.slice(12, 12 + n)
    const pool = trialPool(left, right)
    const signatures = new Set<string>()
    for (const draw of [() => 0, () => 0.99999]) {
      const trial = beginTrial(pool, draw)
      const count = trial.pairs.filter((p) => p.left.arm === 'hybrid').length
      assert(Math.abs(2 * count - n) <= 1)
      assert.equal(new Set(trial.pairs.flatMap((p) => [p.left.art.id, p.right.art.id])).size, n * 2)
      for (const p of trial.pairs) {
        assert.equal(p.left.rank, p.right.rank)
        assert.notEqual(p.left.arm, p.right.arm)
      }
      signatures.add(trial.pairs.map((p) => p.left.arm + p.left.rank).join('|'))
    }
    assert.equal(signatures.size, 2)
    assert.deepEqual(trialPreview(left, right, pool), [])
  }
  const pool = trialPool(all, [...all].reverse())
  const played = new Set(pool.pairs.flatMap((p) => [p.left.art.id, p.right.art.id]))
  const cover = trialPreview(all, [...all].reverse(), pool)
  assert.equal(cover.length, 4)
  assert(cover.every((a) => !played.has(a.id)))
})

test('undo and final confirmation preserve blinding, skip and tie are not votes, export contains only trial data', () => {
  const seed = beginTrial(trialPool(all.slice(0, 4), all.slice(4, 8)), () => 0.6)
  assert.equal(trialStep(seed, 'undo'), seed)
  assert.equal(trialStep(seed, 'reveal'), seed)
  const first = trialStep(seed, 'left')
  assert.deepEqual(trialStep(first, 'undo'), seed)
  assert.equal(trialReport(first), null)
  const next = trialStep(first, 'right')
  const last = trialStep(trialStep(next, 'tie'), 'skip')
  assert.equal(trialStep(last, 'right'), last)
  assert.equal(trialReport(last), null)
  assert.equal(trialStep(last, 'undo').picks.length, 3)
  const revealed = trialStep(last, 'reveal')
  assert.equal(trialStep(revealed, 'undo'), revealed)
  assert.equal(trialStep(revealed, 'skip'), revealed)
  const report = trialReport(revealed)!
  assert.equal(report.paired, 4)
  assert.equal(report.decisive, 2)
  assert.equal(report.counts.tie, 1)
  assert.equal(report.counts.skip, 1)
  assert.equal(report.counts.multi + report.counts.hybrid, 2)
  assert.equal(report.responses[0].outcome, first.pairs[0].left.arm)
  assert.equal(report.responses[1].outcome, first.pairs[1].right.arm)
  for (const r of report.responses) {
    assert.deepEqual(Object.keys(r.left).sort(), ['arm', 'id', 'rank'])
    assert.deepEqual(Object.keys(r.right).sort(), ['arm', 'id', 'rank'])
  }
  const noPreference = trialReport(
    trialStep(
      trialStep(trialStep(beginTrial(trialPool(all.slice(0, 2), all.slice(2, 4))), 'tie'), 'skip'),
      'reveal',
    ),
  )
  assert.equal(noPreference?.decisive, 0)
  assert.deepEqual(noPreference?.counts, { hybrid: 0, multi: 0, tie: 1, skip: 1 })
})

test('no false arm labels before reveal or invitation for identical lists in either language', () => {
  const left = all.slice(0, 5),
    right = all.slice(4, 9)
  const pool = trialPool(left, right)
  for (const zh of [true, false]) {
    const intro = renderToStaticMarkup(createElement(BlindTrial, { zh, left, right }))
    const empty = renderToStaticMarkup(
      createElement(BlindTrial, { zh, left, right: left.slice().reverse() }),
    )
    const unavailable = renderToStaticMarkup(createElement(BlindTrial, { zh, left: [], right: [] }))
    const render = (trial: Trial) =>
      renderToStaticMarkup(
        createElement(TrialPanel, {
          zh,
          trial,
          step() {
            assert.fail()
          },
        }),
      )
    assert(intro.includes(zh ? '开始盲选' : 'Start comparison'))
    assert(intro.includes(zh ? '重合 1 张' : '1 in common'))
    assert(!intro.includes(path(pool.pairs[0].left.art)))
    assert(!empty.includes('<button'))
    assert(!unavailable.includes('<button'))
    const trial = beginTrial(pool, () => 0.123)
    const complete = trial.pairs.reduce((t) => trialStep(t, 'left'), trial)
    const active = render(trial)
    const before = render(complete)
    for (const html of [intro, active, before])
      assert.doesNotMatch(html, /旧版混合|Original blend|多兴趣|Multi-interest|JSON|#\d+/)
    assert.equal(active.match(/<img /g)?.length, 2)
    assert(before.includes(zh ? '揭晓结果' : 'Reveal results'))
    const revealed = render(trialStep(complete, 'reveal'))
    assert(revealed.includes(zh ? '旧版混合' : 'Original blend'))
    assert(revealed.includes(zh ? '多兴趣' : 'Multi-interest'))
    assert(revealed.includes('JSON'))
    assert.equal(revealed.match(/<img /g)?.length, 8)
  }
})
