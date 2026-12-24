import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { replayAnswers } from '../lib/answerReplay'
import type { Vote } from '../lib/engine'
import { all } from '../lib/gallery'
import { evaluateCohort, evaluateDirectory, pairedInterval } from '../scripts/evaluate-cohort'

// Fabricated fixtures check mechanics only. No scores from here are reported.
function fixture(offset = 0): Vote[] {
  return Array.from({ length: 20 }, (_, i) => ({
    a: all[offset + i * 2].id,
    b: all[offset + i * 2 + 1].id,
    choice: i % 2 ? 'a' : 'b',
  }))
}

test('one person per chronological test, regardless of metadata or left-right relabelling', () => {
  const votes = fixture()
  const mirror = votes.map(({ a, b, choice }) => ({ a: b, b: a, choice: choice === 'a' ? 'b' : 'a' }))
  const report = evaluateCohort([{ name: 'private', votes }, { votes: mirror }, { votes }])
  assert.deepEqual(report.counts, {
    files: 3,
    invalid: 0,
    duplicates: 2,
    noTraining: 0,
    noPairs: 0,
    eligibleParticipants: 1,
  })
  assert(!JSON.stringify(report).includes('private'))
  assert(!JSON.stringify(report).includes(votes[0].a))
  for (const row of report.models) {
    assert.equal(row.total, 10)
    assert.equal(row.participants, 1)
    assert.equal(row.paired95, null)
  }
})

test('macro accuracy and paired deltas weight participants equally with different numbers of eligible answers', () => {
  const long = fixture()
  const small = fixture(40)
  small[11].a = small[0].a
  small[12].b = small[10].b
  for (let i = 13; i < 20; i++) small[i].choice = 'skip'
  const a = replayAnswers(long),
    b = replayAnswers(small)
  const records = [{ votes: long }, { votes: small }]
  const report = evaluateCohort(records)
  assert.deepEqual(report, evaluateCohort(records.slice().reverse()))
  assert.equal(report.status, 'ok')
  assert.deepEqual(report.excluded, { training_overlap: 1, repeated: 1, non_decisive: 7 })
  for (const row of report.models) {
    const first = a.scores[row.model],
      second = b.scores[row.model]
    assert.equal(row.participants, 2)
    assert.equal(row.hits, first.hits + second.hits)
    assert.equal(row.total, 11)
    assert.equal(row.macroAccuracy, (first.accuracy! + second.accuracy!) / 2)
    assert.equal(row.microAccuracy, row.hits / 11)
    const diff = [
      first.accuracy! - a.scores.hybrid.accuracy!,
      second.accuracy! - b.scores.hybrid.accuracy!,
    ]
    assert.equal(row.macroDeltaVsHybrid, (diff[0] + diff[1]) / 2)
    assert.deepEqual(
      row.paired95,
      row.model === 'hybrid' ? null : [Math.min(...diff), Math.max(...diff)],
    )
  }
  assert.deepEqual(pairedInterval([0.25, 0.25, 0.25]), [0.25, 0.25])
  assert.equal(pairedInterval([0]), null)
})
test('missing answers, invalid IDs and empty holdouts never become zero-percent accuracy', () => {
  const votes = fixture()
  const skip = votes.map((v) => ({ ...v, choice: 'skip' }))
  const bad = votes.slice()
  bad[0] = { ...bad[0], a: 'constructor' }
  const report = evaluateCohort([
    {},
    null,
    { votes: bad },
    { votes: votes.slice(1) },
    { votes: skip },
    { votes: [...votes.slice(0, 10), ...skip.slice(10)] },
  ])
  assert.deepEqual(report.counts, {
    files: 6,
    invalid: 4,
    duplicates: 0,
    noTraining: 1,
    noPairs: 1,
    eligibleParticipants: 0,
  })
  assert.equal(report.status, 'no_eligible_data')
  for (const row of report.models) {
    assert.equal(row.total, 0)
    assert.equal(row.hits, 0)
    assert.equal(row.macroAccuracy, null)
    assert.equal(row.microAccuracy, null)
    assert.equal(row.macroDeltaVsHybrid, null)
    assert.equal(row.paired95, null)
  }
  assert.throws(() => evaluateCohort(Array(257).fill(null)))
})
test('directory CLI rejects project inputs, limits oversized files and omits filenames, fields and votes', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tastedna-cohort-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  assert.throws(() => evaluateDirectory('.'), /项目目录之外/)
  const run = () =>
    spawnSync(process.execPath, ['--import', 'tsx', 'scripts/evaluate-cohort.ts', dir], {
      encoding: 'utf8',
    })
  const empty = run()
  assert.equal(empty.status, 2)
  assert.match(empty.stderr, /暂无可评估/)
  assert.equal(JSON.parse(empty.stdout).counts.files, 0)
  const votes = fixture()
  writeFileSync(
    join(dir, 'PRIVATE_NAME.json'),
    '\ufeff' + JSON.stringify({ version: 1, name: 'SENSITIVE_LABEL', positive: [votes[0].a], votes }),
  )
  writeFileSync(join(dir, 'broken.json'), 'PRIVATE_TEXT{')
  writeFileSync(join(dir, 'huge.json'), JSON.stringify({ votes, extra: 'a'.repeat(65536) }))
  writeFileSync(join(dir, 'ignored.txt'), 'ignored')
  const result = run()
  assert.equal(result.status, 0)
  assert.deepEqual(JSON.parse(result.stdout).counts, {
    files: 3,
    invalid: 2,
    duplicates: 0,
    noTraining: 0,
    noPairs: 0,
    eligibleParticipants: 1,
  })
  assert.doesNotMatch(
    result.stdout + result.stderr,
    /PRIVATE|SENSITIVE|ignored.txt|"votes"|broken.json|huge.json/,
  )
})
