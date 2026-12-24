import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import {
  validateCatalog,
  validateThemes,
  sha256,
  inspectImage,
  pairs,
  limits,
  type Sample,
  type Catalog,
} from './galleryChecks'

function read(file: string) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(file + ' could not be loaded. ' + String(error))
  }
}
const data: Catalog = {
  art: read('lib/art.json'),
  features: read('lib/features.json'),
  semantic: read('lib/semantic.json'),
  reference: read('lib/reference-index.json'),
  prototypes: read('lib/prototypes.json'),
  atlas: read('lib/atlas-data.json'),
  additions: read('lib/additions.json'),
  sources: read('docs/gallery-0.5.json'),
  release: read('docs/gallery-1.1.json'),
  details: read('lib/catalogDetails.json'),
}

function stop(issues: string[]) {
  if (issues.length) throw new Error('Gallery audit failed\n' + issues.join('\n'))
}

async function main() {
  const options = process.argv.slice(2)
  if (options.length > 1 || options.some((arg) => arg !== '--check'))
    throw new Error('Usage: node --import tsx scripts/audit-gallery.ts [--check]')
  const { issues, ...stats } = validateCatalog(
    data,
    readdirSync('public/art').filter((n) => !n.startsWith('.')),
  )
  // Import the live photo sets only once their feature dependencies are known to be valid.
  stop(issues)
  const { series } = await import('../lib/samples')
  const { edits } = await import('../lib/edits')
  const { terms } = await import('../lib/gallery')
  const ids = new Set(data.art.map((r) => r.id))
  issues.push(...validateThemes(series, ids), ...validateThemes(edits, ids, 'edits'))
  for (const key of Object.keys(data.prototypes))
    if (!Object.hasOwn(terms, key) || !terms[key]) issues.push('missing bilingual concept ' + key)
  const sources = new Map([...data.sources, ...data.release].map((p) => [p.id, p.sha256]))
  const samples: Sample[] = []
  for (const { id } of data.art) {
    try {
      const { digest, hash } = await inspectImage(
        readFileSync('public/art/' + id + '.webp'),
        data.features[id],
        data.reference[id],
      )
      if (sources.has(id) && sources.get(id) !== digest)
        issues.push(id + (data.details[id] ? ' gallery-1.1' : ' gallery-0.5') + ' SHA-256 mismatch')
      samples.push({ id, digest, hash, emb: data.semantic[id].emb })
    } catch (e) {
      issues.push(id + ' ' + String(e))
    }
  }
  const { issues: duplicates, ...matches } = pairs(samples)
  issues.push(...duplicates)
  stop(issues)
  const fingerprint = sha256(JSON.stringify([data, series, edits, samples.map((s) => s.digest)]))
  const result = {
    images: data.art.length,
    decoded: samples.length,
    ...stats,
    featureRows: Object.keys(data.features).length,
    embeddingDimensions: 512,
    concepts: Object.keys(data.prototypes).length,
    themes: series.length,
    edits: edits.length,
    sourceDigests: sources.size,
    releases: { '0.5': data.sources.length, '1.1': data.release.length },
    localizedTitles: Object.keys(data.details).length,
    limits,
    ...matches,
    problems: issues,
    fingerprint,
  }
  const report = 'docs/gallery-audit.json',
    contents = JSON.stringify(result, null, 2) + '\n'
  if (options.includes('--check')) {
    if (readFileSync(report, 'utf8').replaceAll('\r\n', '\n') !== contents)
      throw new Error(report + ' is stale. Review the source and rerun npm run audit:gallery')
  } else writeFileSync(report, contents)
  console.log(
    result.images +
      ' works verified, ' +
      result.pairCount +
      ' pairs, ' +
      result.candidates.length +
      ' similarity flags for review',
  )
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
