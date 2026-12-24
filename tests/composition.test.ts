import test from 'node:test'
import assert from 'node:assert/strict'
import {
  sampleFolio,
  folioIds,
  readFolio,
  readShowcase,
  snapshotFolio,
  saveFolio,
  emptyShowcase,
  folioCode,
  readFolioCode,
  trimDesign,
  type Folio,
} from '../lib/folio'
import { changeFocus, frameOf, placePhoto, moveChapter, revisionDraft } from '../lib/composition'
import { all } from '../lib/gallery'
import { readBackup, exportBackup } from '../lib/transfer'
import type { AppState } from '../lib/archive'
const base = sampleFolio(true),
  ids = folioIds(base),
  frame = { x: 12, y: 75, zoom: 208, span: 2 as const }
const designed: Folio = {
  ...base,
  layout: 'mosaic',
  cover: ids[16],
  coverStyle: 'bleed',
  frames: { [ids[1]]: frame, [ids[16]]: frame },
}
const state: AppState = {
  zh: true,
  night: false,
  hidden: [],
  draft: null,
  done: null,
  history: [],
  boards: [{ id: 'main', name: '', ids: [] }],
}
test('full chapter swaps, free insertion and local moves preserve selection identity', () => {
  const parts = base.sections
  const first = { section: 0, position: 0 },
    end = { section: 1, position: 5 }
  const exchange = placePhoto(parts, first, end)
  assert.equal(exchange[0].ids[0], ids[11])
  assert.equal(exchange[1].ids[5], ids[0])
  assert.deepEqual(folioIds({ ...base, sections: exchange }).sort(), [...ids].sort())
  const partial = [parts[0], { title: 'later', ids: [ids[6]] }]
  const moved = placePhoto(partial, first, { section: 1, position: 0 })
  assert.deepEqual(moved[1].ids, [ids[0], ids[6]])
  assert.deepEqual(
    placePhoto(moved, { section: 1, position: 0 }, { section: 1, position: 1 })[1].ids,
    [ids[6], ids[0]],
  )
  assert.equal(moveChapter(parts, 2, 0)[0], parts[2])
  assert.equal(placePhoto(parts, first, { section: 5, position: 0 }), parts)
  assert.equal(placePhoto(parts, first, { section: 1, position: 6 }), parts)
  assert.equal(parts[0].ids[0], ids[0])
})
test('crop positions are clamped and never drift on a locked axis', () => {
  assert.deepEqual(changeFocus(frame, 40, -50, 10, 25), { ...frame, x: 0, y: 100 })
  assert.deepEqual(changeFocus(frame, -10, 35, 100, 0.2), { ...frame, x: 22 })
  assert.equal(frameOf(designed, ids[16]).zoom, 208)
})
test('deleted and hidden works leave neither frame coordinates nor a dangling cover in a share', () => {
  const partial = { ...designed, sections: base.sections.slice(0, 2) }
  const trimmed = trimDesign(partial)
  assert.deepEqual(trimmed.frames, { [ids[1]]: frame })
  assert.equal(trimmed.cover, undefined)
  const snap = snapshotFolio(partial, false)
  assert.deepEqual(readFolioCode(folioCode(snap)), { ...trimmed, name: '', bio: '' })
})
test('all frame combinations survive portable codes with max-length Unicode and old F1 codes stay readable', () => {
  const heavy = {
    ...designed,
    title: '海'.repeat(36),
    bio: '水'.repeat(96),
    name: '山'.repeat(20),
    sections: base.sections.map((s) => ({ ...s, title: '春'.repeat(24) })),
    frames: Object.fromEntries(
      ids.map((id) => [id, { x: 100, y: 100, zoom: 250, span: 2 as const }]),
    ),
  }
  for (const value of [base, heavy])
    assert.deepEqual(readFolioCode('https://example.com/#folio/' + folioCode(value)), value)
  assert.deepEqual(
    readFolioCode('F1.' + Buffer.from(JSON.stringify(base)).toString('base64url')),
    base,
  )
})
test('invalid cover, unknown frame fields, invalid focus coordinates and extra revision data fail validation', () => {
  const outside = all.find((a) => !ids.includes(a.id))!.id
  for (const item of [
    { cover: outside },
    { coverStyle: 'other' },
    { cover: null },
    { frames: null },
    { frames: [] },
    { frames: { [outside]: frame } },
    { frames: JSON.parse('{"__proto__":{}}') },
  ])
    assert.throws(() => readFolio({ ...base, ...item }))
  for (const patch of [
    { x: -1 },
    { y: 100.4 },
    { span: true },
    { span: 3 },
    { zoom: 99 },
    { zoom: 251 },
    { heading: 'hi' },
    { zoom: NaN },
  ])
    assert.throws(() => readFolio({ ...base, frames: { [ids[0]]: { ...frame, ...patch } } }))
  for (const patch of [
    { updatedAt: Infinity },
    { updatedAt: 1.2 },
    { versions: null },
    { versions: Array(9).fill({ at: 1, value: base }) },
    { versions: [{ at: -1, value: base }] },
    { versions: [{ at: 1, value: base, id: 'extra' }] },
  ])
    assert.throws(() =>
      readShowcase({ ...emptyShowcase, folios: [{ id: 'folio-2', value: base, ...patch }] }),
    )
})
test('version history is capped, exportable and reversible without leaking into the share snapshot', () => {
  let profile = saveFolio(emptyShowcase, base, undefined, 12)
  for (let i = 0; i < 11; i++)
    profile = saveFolio(profile, { ...designed, title: 'Version ' + i }, 'folio-12', i + 13)
  const row = profile.folios[0]
  assert.equal(row.versions?.length, 8)
  assert.deepEqual(
    row.versions?.map((r) => r.at),
    [22, 21, 20, 19, 18, 17, 16, 15],
  )
  assert.equal(saveFolio(profile, row.value, row.id, 25), profile)
  const { state: restored } = readBackup(exportBackup({ ...state, showcase: profile }, 123), state)
  assert.deepEqual(restored.showcase, profile)
  assert.equal(
    revisionDraft(row, 0, (list) => list.slice(1)),
    undefined,
  )
  const old = revisionDraft(row, 0, (list) => list)!
  assert.equal(old.dirty, true)
  const saved = saveFolio(profile, old.value, old.id, 27)
  assert.equal(saved.folios[0].value.title, 'Version 9')
  assert.equal(saved.folios[0].versions?.[0].value.title, 'Version 10')
  const copy = saveFolio(saved, old.value, undefined, 28)
  assert.equal(copy.folios[0].versions, undefined)
  const publicVersion = readFolioCode(folioCode(snapshotFolio(old.value, false)))!
  assert.equal(publicVersion.name, '')
  assert.equal(publicVersion.bio, '')
  assert.ok(!('versions' in publicVersion))
})

test('magazine links open distinct, editable bilingual snapshot designs without sender identity on remix', () => {
  for (const zh of [true, false]) {
    const seen = new Set<string>()
    for (const key of ['coast', 'arches', 'garden']) {
      const sample = readFolioCode('https://example.com/#folio/' + key, zh)!
      seen.add(sample.layout)
      assert.equal(sample.name, 'TasteDNA')
      assert.ok(folioIds(sample).includes(sample.cover!))
      const remix = snapshotFolio(sample, false)
      assert.equal(remix.name, '')
      assert.equal(remix.bio, '')
      assert.deepEqual(readFolioCode(folioCode(remix), zh), remix)
    }
    assert.equal(seen.size, 3)
  }
})
