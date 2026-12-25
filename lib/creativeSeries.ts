import { type Mood, size } from './moodTypes'
import { byId } from './studioGallery'
import { boardColors } from './poster'
import { brandZip } from './brandZip'
import { loadImages, exportBoard } from './moodRender'
import {
  idsOf,
  notes,
  parseMood,
  readFile,
  fileData,
  newId,
  readShelf,
  type StudioShelf,
  type Project,
} from './moodProject'
import type { Kit } from './brandTypes'

export const batchLimit = 9
const format = 'TasteDNA/creative-series'
export const visibleDoc = (doc: Mood, allowed: Set<string>) =>
  idsOf(doc).every((id) => allowed.has(id))
export function paletteOf(doc: Mood) {
  if (doc.swatches) return doc.swatches.slice()
  const ids = [...new Set(idsOf(doc))].sort()
  return ids.length ? boardColors(ids.map((k) => byId[k])) : []
}
export function referenceKit(doc: Mood, name: string): Kit {
  const texts = notes(doc),
    title = texts.find((l) => l.key === 'headline') ?? texts[0]
  const body = texts.find((l) => l.key === 'subtitle') ?? texts[1]
  const strip = paletteOf(doc)
  const ink = title?.color ?? '#191919'
  return {
    name,
    face: title?.serif ? (body?.serif ? 'book' : 'editorial') : 'sans',
    align: title?.align === 'center' ? 'center' : 'left',
    space: 'regular',
    composition: 'split',
    colors: [doc.bg, ink, strip[2] ?? ink, strip[3] ?? '#9ab8aa', strip[4] ?? '#e06f57'],
  }
}
export function defaultName(name: string, zh: boolean) {
  return (
    name
      .trim()
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .slice(0, 52)
      .replace(/[\uD800-\uDBFF]$/, '') || (zh ? '未命名系列' : 'Untitled series')
  )
}
function validatedDocs(input: unknown, allowed?: Set<string>) {
  if (!Array.isArray(input) || !input.length || input.length > batchLimit) throw Error('batch')
  return input.map((val) => {
    const doc = parseMood(val)
    if (!doc) throw Error('invalid')
    if (allowed && !visibleDoc(doc, allowed)) throw Error('hidden')
    return doc
  })
}
export function addSeries(
  shelf: StudioShelf,
  name: string,
  docs: Mood[],
  allowed: Set<string>,
  at = Date.now(),
) {
  const safe = validatedDocs(docs, allowed)
  const group = safe.length > 1 ? newId() : ''
  const rows: Project[] = safe.map((doc) => ({
    key: newId(),
    at,
    doc,
    ...(group ? { group, groupName: defaultName(name, true) } : {}),
  }))
  return readShelf(JSON.stringify({ active: rows[0].key, list: [...rows, ...shelf.list] }))
}
// A transferable edition contains only the visible designs, never local history.
export function seriesData(name: string, docs: Mood[]) {
  return JSON.stringify(
    { format, version: 1, name: defaultName(name, true), docs: validatedDocs(docs) },
    null,
    2,
  )
}
export function readSeries(text: string, allowed: Set<string>): { name: string; docs: Mood[] } {
  if (text.length > 1024 * 1024) throw Error('size')
  const source = JSON.parse(text)
  if (source?.format === 'TasteDNA/moodboard') {
    const doc = readFile(text)
    if (doc) return { name: doc.title, docs: validatedDocs([doc], allowed) }
  }
  if (
    source?.format !== format ||
    source.version !== 1 ||
    typeof source.name !== 'string' ||
    !source.name.trim() ||
    source.name.length > 52
  )
    throw Error('invalid')
  return { name: defaultName(source.name, true), docs: validatedDocs(source.docs, allowed) }
}
export async function exportSeries(
  name: string,
  docs: Mood[],
  allowed: Set<string>,
  progress: (s: string) => void,
  zh: boolean,
) {
  const checked = validatedDocs(docs, allowed)
  const json = (value: string) => new Blob([value], { type: 'application/json' })
  const files = [{ name: 'series.json', data: json(seriesData(name, checked)) }]
  const listing = []
  for (const [i, doc] of checked.entries()) {
    progress((zh ? '正在导出 ' : 'Exporting ') + (i + 1) + ' / ' + checked.length)
    const base = 'design-' + String(i + 1).padStart(2, '0') + '-' + doc.paper
    const images = await loadImages(idsOf(doc))
    const png = await exportBoard(doc, images, paletteOf(doc), 'png', 1600)
    const { w, h } = size(doc.paper)
    files.push(
      { name: base + '.png', data: png },
      { name: base + '.tastedna.json', data: json(fileData(doc)) },
    )
    listing.push({
      image: base + '.png',
      project: base + '.tastedna.json',
      title: doc.title,
      width: Math.round((w * 1600) / Math.max(w, h)),
      height: Math.round((h * 1600) / Math.max(w, h)),
      colors: paletteOf(doc),
      credits: idsOf(doc).map((id) => ({
        id,
        credit: byId[id].credit,
        url: byId[id].url,
        license: byId[id].license,
      })),
    })
  }
  files.push({
    name: 'manifest.json',
    data: json(
      JSON.stringify(
        { name: defaultName(name, zh), count: checked.length, designs: listing },
        null,
        2,
      ),
    ),
  })
  return brandZip(files)
}
export function deliverSeries(blob: Blob, name: string) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(blob)
  try {
    a.href = url
    a.download =
      'TasteDNA-' +
      (name
        .replace(/[^\p{L}\d _-]/gu, '')
        .trim()
        .replace(/ +/g, '-') || 'Series') +
      '.zip'
    document.body.append(a)
    a.click()
  } finally {
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}
