import assert from 'node:assert/strict'
import test from 'node:test'
import { portrait, type AppState } from '../lib/archive'
import {
  emptyShowcase,
  featuredWorks,
  folioCode,
  folioIds,
  folioLimit,
  folioLink,
  readFolio,
  readFolioCode,
  readShowcase,
  saveFolio,
  snapshotFolio,
  starter,
  type Folio,
  type Showcase,
} from '../lib/folio'
import { all, tags } from '../lib/gallery'
import { spaceIndex } from '../lib/space'
import { BackupError, exportBackup, readBackup, readLocal } from '../lib/transfer'

const ids = all.slice(0, 30).map((a) => a.id)
const work: Folio = {
  title: '入夜以后 🌙',
  name: '米禾',
  bio: 'Art & light / 晚风',
  layout: 'film',
  paper: 'ink',
  sections: [
    { title: '夕照', ids: [ids[4], ids[2]] },
    { title: '灯火', ids: [ids[1]] },
  ],
}
const profile: Showcase = {
  name: 'Private profile',
  bio: 'Local biography',
  featured: [ids[3], ids[2]],
  folios: [{ id: 'folio-10', value: work }],
}

test('the full 18-work format round-trips each layout and paper, preserving Unicode and order', () => {
  for (const layout of ['story', 'grid', 'film', 'cover', 'spread', 'mosaic'] as const)
    for (const paper of ['white', 'sand', 'ink'] as const) {
      const source = {
        title: '光'.repeat(36),
        name: '🌙'.repeat(10),
        bio: '树'.repeat(96),
        layout,
        paper,
        sections: [0, 1, 2].map((i) => ({
          title: String(i).repeat(24),
          ids: ids.slice(i * 6, i * 6 + 6),
        })),
      }
      const parsed = readFolio(source)
      assert.deepEqual(parsed, source)
      assert.notEqual(parsed.sections[0].ids, source.sections[0].ids)
      assert.deepEqual(folioIds(parsed), ids.slice(0, 18))
      assert.deepEqual(readFolioCode(folioCode(parsed)), source)
    }
})

test('folios reject malformed fields, unknown works and duplicates within or across sections', () => {
  const first = work.sections[0]
  const reject = (input: unknown) => assert.throws(() => readFolio(input), JSON.stringify(input))
  for (const input of [null, [], {}]) reject(input)
  for (const patch of [
    { privateNote: 'secret' },
    { title: '  ' },
    { title: 'a'.repeat(37) },
    { name: 'a'.repeat(21) },
    { bio: 'a'.repeat(97) },
    { bio: 'two\nlines' },
    { bio: '\u2028' },
    { name: '\ud800' },
    { layout: 'unknown' },
    { paper: 'black' },
    { sections: [] },
    { sections: new Array(1) },
    { sections: [0, 1, 2, 3].map((i) => ({ title: 'a', ids: [ids[i]] })) },
    { sections: [first, { title: 'other', ids: [first.ids[0]] }] },
  ])
    reject({ ...work, ...patch })
  for (const patch of [
    { title: '  ' },
    { title: 'a'.repeat(25) },
    { hidden: true },
    { ids: [] },
    { ids: new Array(1) },
    { ids: ids.slice(0, 7) },
    { ids: [ids[1], ids[1]] },
    { ids: ['constructor'] },
    { ids: ['https://example.org/p.jpg'] },
    { ids: [null] },
  ])
    reject({ ...work, sections: [{ ...first, ...patch }] })
})

test('a showcase has at most six distinct gallery pins and uniquely identified, validated portfolios', () => {
  assert.deepEqual(readShowcase(emptyShowcase), emptyShowcase)
  const full = { ...profile, featured: ids.slice(0, 6) }
  assert.deepEqual(readShowcase(full), full)
  const item = profile.folios[0]
  for (const patch of [
    { name: '\0' },
    { bio: 'a'.repeat(97) },
    { session: {} },
    { featured: [ids[0], ids[0]] },
    { featured: ['missing'] },
    { featured: new Array(1) },
    { featured: ids.slice(0, 7) },
    { folios: new Array(1) },
    { folios: [item, item] },
    { folios: [{ ...item, id: 'local-1' }] },
    { folios: [{ ...item, id: 'folio-' + '9'.repeat(17) }] },
    { folios: [{ ...item, secret: true }] },
    { folios: [{ ...item, value: { ...work, sections: [] } }] },
  ])
    assert.throws(() => readShowcase({ ...profile, ...patch }), JSON.stringify(patch))
})

test('anonymous snapshots strip identity and private metadata, identified snapshots include only explicit credits', () => {
  const draft = {
    ...work,
    title: '  ' + work.title + ' ',
    name: ' ' + work.name,
    bio: work.bio + '  ',
    owner: 'private account',
    showcase: profile,
    hidden: [ids[6]],
    sections: work.sections.map((s) => ({ ...s, title: ' ' + s.title + ' ', note: 'secret' })),
  }
  const anonymous = snapshotFolio(draft, false)
  const credited = snapshotFolio(draft, true)
  assert.deepEqual(anonymous, { ...work, name: '', bio: '' })
  assert.deepEqual(credited, work)
  assert.notEqual(anonymous.sections[0].ids, draft.sections[0].ids)
  assert.deepEqual(readFolioCode(folioCode(anonymous)), anonymous)
  assert.throws(() => folioCode(draft))
})

test('web links use only the current path and a portable fragment, offline copies use a bare code', () => {
  const code = folioCode(work)
  assert.match(code, /^F1\.[\w-]+$/)
  const link = folioLink(code, 'https://example.org/collection/?guest=private#somewhere')
  assert.equal(link, 'https://example.org/collection/#folio/' + code)
  assert.equal(folioLink(code, 'file:///collection/index.html'), code)
  for (const input of [
    code,
    '  ' + code + '\n',
    '#folio/' + code,
    link,
    link.replace('https:', 'http:'),
  ]) {
    assert.deepEqual(readFolioCode(input), work)
  }
})

test('the share reader rejects unsupported, malformed, noncanonical, oversized and unrelated data', () => {
  const code = folioCode(work)
  const encoded = (text: string) => 'F1.' + Buffer.from(text).toString('base64url')
  for (const source of [
    '',
    code.replace('F1.', 'F2.'),
    code + '=',
    code.slice(0, -3),
    'F1._w',
    'F1.' + 'a'.repeat(3201),
    ' '.repeat(4096) + code,
    'https://example.org/?folio=' + code,
    '#other/' + code,
    'file:///x#folio/' + code,
    encoded('not JSON'),
    encoded(JSON.stringify(work, null, 2)),
    encoded(JSON.stringify({ ...work, owner: 'private' })),
    encoded(JSON.stringify(profile)),
    encoded(JSON.stringify({ ...work, sections: [{ title: '1', ids: ['missing'] }] })),
  ])
    assert.equal(readFolioCode(source), null)
})

function collection(saved: string[] = [], hidden: string[] = [], muted: string[] = []) {
  return spaceIndex({
    boards: [{ id: 'main', name: '', ids: saved }],
    shortlist: [],
    opened: [],
    votes: [],
    hidden,
    muted,
  })
}

test('visible pins keep their own order without padding, missing pins fall back to personal works then examples', () => {
  const index = collection([ids[7]], [ids[3]])
  assert.deepEqual(featuredWorks(index, profile, false).ids, [ids[2]])
  const auto = featuredWorks(collection([ids[7]], profile.featured), profile, true)
  assert.equal(auto.example, false)
  assert.deepEqual(auto.ids, [ids[7]])
  const guest = featuredWorks(collection(), emptyShowcase, true)
  assert.equal(guest.example, true)
  assert.equal(guest.ids.length, 6)
  const start = starter(index, profile, true)
  assert.deepEqual(folioIds(start), [ids[2]])
  assert.equal(start.name, '')
  assert.equal(start.bio, '')
})

test('starter filters before splitting a selection into up to three ordered sets of six', () => {
  const muted = tags(all[0])[0]
  const hidden = all.find((a) => !tags(a).includes(muted))!.id
  const index = collection([], [hidden], [muted])
  const available = index.groups.catalog.slice(0, 25).reverse()
  for (const zh of [true, false])
    for (const count of [1, 6, 7, 12, 13, 18, 25]) {
      const chosen = available.slice(0, count)
      const result = starter(index, profile, zh, [ids[0], hidden, 'missing', chosen[0], ...chosen])
      assert.deepEqual(folioIds(readFolio(result)), chosen.slice(0, 18))
      assert.equal(result.sections.length, Math.min(3, Math.ceil(count / 6)))
      assert.ok(result.sections.slice(0, -1).every((s) => s.ids.length === 6))
      assert.equal(result.sections[0].title, zh ? '初见' : 'First sight')
    }
})

test('saves handle timestamp collisions, promote edits without mutating previous values, and never evict at capacity', () => {
  const next = saveFolio(profile, { ...work, title: 'Second' }, undefined, 10)
  assert.deepEqual(
    next.folios.map((f) => f.id),
    ['folio-11', 'folio-10'],
  )
  const updated = saveFolio(next, { ...work, title: 'Edited' }, 'folio-10')
  assert.deepEqual(
    updated.folios.map((f) => [f.id, f.value.title]),
    [
      ['folio-10', 'Edited'],
      ['folio-11', 'Second'],
    ],
  )
  assert.equal(next.folios[1].value.title, work.title)
  assert.deepEqual(updated.featured, profile.featured)
  assert.throws(() => saveFolio(updated, work, 'folio-99'))
  assert.throws(() => saveFolio(updated, { ...work, title: '' }))
  let full = updated
  for (let i = updated.folios.length; i < folioLimit; i++)
    full = saveFolio(full, work, undefined, 10)
  assert.equal(full.folios.length, folioLimit)
  assert.throws(() => saveFolio(full, work))
  assert.equal(saveFolio(full, work, 'folio-11').folios.length, folioLimit)
})

const base: AppState = {
  zh: true,
  night: false,
  draft: null,
  done: null,
  boards: [{ id: 'main', name: '', ids: [ids[9]] }],
  history: [],
  hidden: [],
}
test('local reload and v1 backup round-trip an optional showcase without changing the taste portrait', () => {
  const preferences = { zh: false, night: true }
  for (const state of [base, { ...base, showcase: profile }]) {
    assert.deepEqual(readLocal(JSON.stringify(state)), state)
    const backup = exportBackup(state, 42)
    const restored = readBackup(backup, preferences)
    assert.deepEqual(restored, { at: 42, state: { ...state, ...preferences } })
    assert.equal(exportBackup(restored.state, 42), backup)
    assert.deepEqual(portrait(restored.state), portrait(base))
  }
})

test('invalid showcase data fails local load, backup import and export consistently', () => {
  const bad = { ...base, showcase: { ...profile, featured: ['missing'] } }
  const json = JSON.parse(exportBackup(base))
  json.data.showcase = bad.showcase
  const invalid = (error: unknown) => error instanceof BackupError && error.code === 'invalid'
  assert.throws(() => readLocal(JSON.stringify(bad)), invalid)
  assert.throws(() => readBackup(JSON.stringify(json), base), invalid)
  assert.throws(() => exportBackup(bad), invalid)
})
