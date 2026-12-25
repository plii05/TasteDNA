import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all as core, byId as base } from '../lib/gallery'
import { all, additions, path, studioPool, workTitle } from '../lib/studioGallery'
import { backup, fromFile, compareShelves, parseVault, studioRequest } from '../lib/studioSync'
import {
  readShelf,
  blankDoc,
  parseMood,
  idsOf,
  readFile,
  fileData,
  type StudioShelf,
} from '../lib/moodProject'
import { drafts, canvas, localPlans } from '../lib/creativeBrief'
import { addSeries, readSeries, seriesData } from '../lib/creativeSeries'
import { moodStyle } from '../lib/moodStyle'
require.extensions['.css'] = () => {}
const { default: Sync } = require('../app/StudioSync') as typeof import('../app/StudioSync')
const { default: AssetDesk } = require('../app/AssetDesk') as typeof import('../app/AssetDesk')
function shelf(name: string, key = 'p'): StudioShelf {
  const doc = { ...blankDoc(true), title: name }
  return {
    active: key,
    list: [{ key, at: 2, doc, versions: [{ at: 1, doc: blankDoc(true), label: 'original' }] }],
  }
}
test('full backup round trips history and rejects wrong formats and unknown assets', () => {
  const s = shelf('first')
  assert.deepEqual(fromFile(backup(s)), readShelf(JSON.stringify(s)))
  assert.throws(() => fromFile(fileData(s.list[0].doc)))
  assert.throws(() => fromFile(backup({ ...s, active: 'unknown' })))
  assert.throws(() => fromFile(backup({ ...s, list: [...s.list, ...s.list] })))
  assert.throws(() =>
    fromFile(
      backup({ ...s, list: [{ ...s.list[0], versions: Array(9).fill(s.list[0].versions![0]) }] }),
    ),
  )
})
test('merge copies changes once, preserves the active canvas and does not resurrect changes on repeated compare', () => {
  const local = shelf('local'),
    remote = shelf('other')
  const diff = compareShelves(local, remote)
  assert.deepEqual(diff.conflicts, ['other'])
  assert.equal(diff.merged.active, 'p')
  assert.deepEqual(
    diff.merged.list.map((p) => p.doc.title),
    ['local', 'other'],
  )
  assert.deepEqual(compareShelves(diff.merged, remote).merged, diff.merged)
  assert.equal(local.list.length, 1)
  assert.equal(compareShelves(local, shelf('new', 'q')).added, 1)
  assert.deepEqual(compareShelves(readShelf(null), remote).merged, remote)
})
test('a version-only change is kept and incoming keys are reserved', () => {
  const local = shelf('a'),
    remote = shelf('a')
  remote.list[0].versions![0].label = 'saved'
  remote.list.push(shelf('new', 'p-copy-1').list[0])
  const diff = compareShelves(local, remote)
  assert.deepEqual(
    diff.merged.list.map((p) => p.key),
    ['p', 'p-copy-2', 'p-copy-1'],
  )
  assert.equal(diff.conflicts.length, 1)
})
test('erasure leaves a revision and no recoverable data', () => {
  const empty = { current: null, previous: null, revision: 4, changed_at: null }
  assert.deepEqual(parseVault(empty), empty)
  assert.throws(() => parseVault({ ...empty, revision: -1 }))
  assert.throws(() => parseVault({ ...empty, previous: shelf('stale') }))
  assert.throws(() => parseVault({ ...empty, revision: 0, current: shelf('impossible') }))
})
test('wire operations require owner, expected revision, and send only designs', async () => {
  const original = global.fetch
  const seen: RequestInit[] = []
  global.fetch = async (url, init) => {
    assert.equal(url, '/api/v1/studio')
    assert.equal(new Headers(init?.headers).get('X-Profile-Owner'), 'account')
    assert.equal(new Headers(init?.headers).get('X-TasteDNA'), '1')
    seen.push(init!)
    return Response.json({ current: null, previous: null, revision: 3, changed_at: null })
  }
  try {
    await assert.rejects(studioRequest(''))
    await studioRequest('account')
    await studioRequest('account', { data: shelf('a'), revision: 3 })
    await studioRequest('account', { password: 'abc', revision: 4 })
    assert.deepEqual(
      seen.map((s) => s.method ?? 'GET'),
      ['GET', 'PUT', 'DELETE'],
    )
    assert.deepEqual(JSON.parse(String(seen[1].body)), {
      expected_revision: 3,
      data: readShelf(JSON.stringify(shelf('a'))),
    })
    assert.deepEqual(JSON.parse(String(seen[2].body)), {
      expected_revision: 4,
      current_password: 'abc',
    })
  } finally {
    global.fetch = original
  }
})
test('new assets stay out of quizzes, support filters, two resolutions and bilingual captions', () => {
  assert(additions.length >= 48)
  assert.equal(all.length, core.length + additions.length)
  const a = additions[0]
  assert(!base[a.id])
  assert(path(a, true).endsWith('-sm.webp'))
  assert(path(a).endsWith(a.id + '.webp'))
  assert.notEqual(workTitle(a, true), workTitle(a, false))
  assert(!studioPool([], ['geometric']).includes(a))
  assert(!studioPool([a.id], []).includes(a))
  assert.equal(path(core[0]), 'art/' + core[0].id + '.webp')
})
test('all 48 patterns work with three drafts, reopening, history, series export and color suggestions', () => {
  const allowed = new Set(all.map((a) => a.id))
  for (const a of additions) {
    const docs = drafts(localPlans(true, '海报', [a]), [a], 'poster').map((d) => canvas(d, true))
    assert.equal(docs.length, 3)
    for (const doc of docs) {
      assert(parseMood(doc))
      assert.deepEqual(idsOf(doc), [a.id])
      assert.deepEqual(readFile(fileData(doc)), doc)
    }
    const group = addSeries(readShelf(null), 'test', docs, allowed)
    group.list[0].versions = [{ at: 0, doc: docs[1], label: 'test' }]
    assert.deepEqual(fromFile(backup(group)), group)
    assert.deepEqual(readSeries(seriesData('test', docs), allowed).docs, docs)
    assert(moodStyle([a], all.slice(0, 20), true).suggestions.length)
    assert(moodStyle([a, core[1]], additions, true).suggestions.length)
  }
})
test('offline and self-hosted render different actions in both languages', () => {
  for (const zh of [true, false]) {
    const props = {
      shelf: shelf('sample'),
      zh,
      owner: 'account',
      name: 'Mira',
      save: () => true,
      close: () => {},
    }
    const offline = renderToStaticMarkup(createElement(Sync, props))
    const hosted = renderToStaticMarkup(createElement(Sync, { ...props, server: true }))
    assert(!offline.includes('Mira'))
    assert(hosted.includes('Mira'))
    assert(
      renderToStaticMarkup(createElement(AssetDesk, { zh, pool: all, select: () => {} })).includes(
        zh ? '导出来源清单' : 'Export credits',
      ),
    )
  }
})
