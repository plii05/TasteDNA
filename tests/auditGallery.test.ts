import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  validateCatalog,
  validateThemes,
  inspectImage,
  pairs,
  type Catalog,
} from '../scripts/galleryChecks'
import art from '../lib/art.json'
import features from '../lib/features.json'
import semantic from '../lib/semantic.json'
import reference from '../lib/reference-index.json'
import atlas from '../lib/atlas-data.json'
import prototypes from '../lib/prototypes.json'
import additions from '../lib/additions.json'
import sources from '../docs/gallery-0.5.json'
import release from '../docs/gallery-1.1.json'
import details from '../lib/catalogDetails.json'
import audit from '../docs/gallery-audit.json'
import { series } from '../lib/samples'
import { edits } from '../lib/edits'

const fixture: Catalog = {
  art,
  features,
  semantic,
  reference,
  atlas,
  prototypes,
  additions,
  sources,
  release,
  details,
}
const files = art.map((row) => row.id + '.webp')
const first = art[0].id

test('gallery audit reconciles the shipped metadata and keeps similarity flags separate from failures', () => {
  const { issues, credits, categories, uniqueUrls } = validateCatalog(fixture, files)
  assert.deepEqual(issues, [])
  assert.deepEqual(credits, audit.credits)
  assert.deepEqual(categories, audit.categories)
  assert.equal(audit.images, 608)
  assert.equal(audit.decoded, 608)
  assert.equal(audit.sourceDigests, 464)
  assert.deepEqual(audit.releases, { '0.5': 112, '1.1': 352 })
  assert.equal(audit.localizedTitles, 352)
  assert.equal(audit.themes, 16)
  assert.equal(audit.edits, 16)
  assert.equal(uniqueUrls, art.length)
  assert.equal(audit.pairCount, (art.length * (art.length - 1)) / 2)
  assert.deepEqual(audit.problems, [])
  assert.equal(
    audit.candidates.length,
    new Set(audit.candidates.map(({ a, b }) => [a, b].sort().join('/'))).size,
  )
  for (const { a, b, cosine, hamming } of audit.candidates) {
    assert(a !== b && Object.hasOwn(features, a) && Object.hasOwn(features, b))
    assert(cosine >= audit.limits.minCosine || hamming <= audit.limits.maxHamming)
  }
})

test('the two releases and Chinese details must cover exactly their respective sets', () => {
  const broken = structuredClone(fixture)
  const [removed, other, third] = broken.release
  broken.release[0] = other
  third.sha256 = 'abcd'
  delete broken.details[other.id]
  broken.details[first] = { zh: '旧作' }
  broken.sources[0].sha256 = 'bad digest'
  const issues = validateCatalog(broken, files).issues
  for (const label of [
    'gallery-1.1 missing ' + removed.id,
    'gallery-1.1 duplicate ' + other.id,
    third.id + ' invalid gallery-1.1 provenance',
    broken.sources[0].id + ' invalid gallery-0.5 provenance',
    'catalogDetails unexpected ' + first,
    'catalogDetails missing ' + other.id,
  ])
    assert.ok(issues.includes(label), label)
})

test('an invalid source, link or license fails even if both copies agree', () => {
  const broken = structuredClone(fixture)
  const changes = [
    { source: 'The Cleveland Museum of Art', license: 'Public domain' },
    {
      source: 'Cooper Hewitt, Smithsonian Design Museum',
      url: 'https://n2t.net/ark:/65665/invalid',
    },
    { source: 'Artvee', url: 'https://artvee.com.attacker.invalid/dl/print/' },
    { source: 'Burst', url: 'https://www.shopify.com/stock-photos/photos/flower?redirect=1' },
  ]
  const ids = changes.map(({ source, license, url }) => {
    const row = broken.art.find((entry) => entry.source === source)!
    const record = broken.release.find((entry) => entry.id === row.id)!
    if (license) record.license = row.license = license
    if (url) record.page = row.url = url
    return row.id
  })
  const issues = validateCatalog(broken, files).issues
  for (const id of ids) assert.ok(issues.includes(id + ' invalid source URL or license'), id)
})

test('localized and original metadata must agree with the work and its category', () => {
  const broken = structuredClone(fixture)
  const [a, b, c, d] = ['art', 'design', 'nature', 'life'].map((cat) =>
    broken.art.find((row) => row.cat === cat)!,
  )
  delete broken.details[a.id].medium
  broken.details[b.id].kind = 'unknown'
  broken.details[c.id].zh = 'untranslated'
  d.title = ' '
  const issues = validateCatalog(broken, files).issues
  for (const { id } of [a, b, c]) assert.ok(issues.includes(id + ' invalid catalogDetails'), id)
  assert.ok(issues.includes(d.id + ' invalid title'))
  assert.ok(issues.includes(d.id + ' invalid gallery-1.1 provenance'))
})

test('audit identifies missing, orphan, duplicate and inconsistent provenance with concrete IDs', () => {
  const broken = structuredClone(fixture)
  delete broken.features[first]
  broken.art[0].url = art[1].url
  broken.art[1].credit = ''
  broken.art[3].id = broken.art[2].id
  broken.sources[0].page = 'about:blank'
  broken.reference.orphan = broken.reference[first]
  const issues = validateCatalog(broken, [...files.slice(1), 'orphan.webp']).issues.join('\n')
  for (const label of [
    'duplicate URL',
    'invalid credit',
    'gallery-0.5 provenance',
    'reference-index unexpected orphan',
    'public/art missing ' + first + '.webp',
    'features missing ' + first,
    'art duplicate ' + art[2].id,
  ])
    assert.ok(issues.includes(label), label)
})

test('invalid vectors, labels, percentiles, palettes and atlas assignments fail independently', () => {
  const broken = structuredClone(fixture)
  broken.prototypes.minimal[1] = 1.25
  broken.semantic[first].emb.fill(0)
  broken.semantic[first].tags[0] = 'unknown'
  broken.semantic[first].industrial = NaN
  broken.features[first].pixel[0] = 0
  broken.features[first].palette[0] = 'purple'
  broken.reference[first].layout[0] = 5
  broken.reference[first].palette[0].weight = 0
  broken.atlas.images[first].group = 999
  broken.atlas.bridges[first] = [1, 1]
  const issueList = validateCatalog(broken, files).issues
  for (const label of [
    'prototypes invalid',
    'CLIP int8 vector',
    'semantic tags',
    'normalized axes',
    'percentile rank',
    'invalid palette',
    'reference layout',
    'reference color mass',
    'atlas coordinates',
    'invalid bridge',
  ])
    assert.ok(
      issueList.some((issue) => issue.includes(label)),
      label,
    )
})

test('sample sets report both reused images and missing gallery keys', () => {
  const ids = new Set(art.map((a) => a.id))
  assert.deepEqual(validateThemes(series, ids), [])
  assert.deepEqual(validateThemes(edits, ids, 'edits'), [])
  assert.ok(validateThemes(edits.slice(1), ids, 'edits').includes('expected 16 edits'))
  assert.ok(
    validateThemes(series, ids, 'edits').some((issue) => issue.startsWith('invalid edits entry')),
  )
  const groups = structuredClone(series)
  groups[0].ids[0] = 'not-in-art'
  groups[0].ids[1] = groups[1].ids[1]
  assert.deepEqual(validateThemes(groups, ids), [
    'photo sets reuse gallery images',
    'unknown theme image not-in-art',
  ])
})

test('both similarity filters run independently, at their boundaries, without excusing identical bytes', () => {
  const base = { id: 'a', hash: Array<boolean>(64).fill(false), digest: 'a', emb: [1, 0] }
  const other = { ...base, id: 'b', digest: 'b', emb: [0, 1] }
  const compare = (bits: number, emb = other.emb) =>
    pairs([base, { ...other, emb, hash: other.hash.map((_, i) => i < bits) }])
  assert.equal(compare(8).candidates.length, 1)
  assert.equal(compare(9).candidates.length, 0)
  assert.equal(compare(64, [1, 0]).candidates.length, 1)
  const report = pairs([base, { ...base, id: 'b' }])
  assert.equal(report.uniqueBytes, 1)
  assert.deepEqual(report.issues, ['b duplicate bytes of a'])
})

test('image validation decodes the actual bytes and rejects dimension drift or truncated WebP', async () => {
  const row = sources[0]
  const input = readFileSync('public/art/' + row.id + '.webp')
  const { digest, hash } = await inspectImage(input, fixture.features[row.id])
  assert.equal(hash.length, 64)
  assert.equal(digest, row.sha256)
  await assert.rejects(inspectImage(input, { w: 1, h: 1 }), /dimensions differ/)
  await assert.rejects(
    inspectImage(input.subarray(0, Math.floor(input.length / 2)), fixture.features[row.id]),
  )
})

test('borderline saturation agreement requires remeasuring the original WebP', async () => {
  const row = release.find(
    ({ id }) => Math.abs(fixture.features[id].raw[0] - fixture.reference[id].raw[0]) >= 0.03,
  )!
  const bytes = readFileSync('public/art/' + row.id + '.webp')
  const f = fixture.features[row.id]
  const ref = structuredClone(fixture.reference[row.id])
  assert.equal((await inspectImage(bytes, f, ref)).digest, row.sha256)
  ref.raw[0] = f.raw[0] + 0.032
  await assert.rejects(inspectImage(bytes, f, ref), /reference saturation/)
})
