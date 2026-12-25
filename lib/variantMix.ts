import { byId, category } from './studioGallery'
import { oklab } from './colorMatch'
import { notes, parseMood, pics } from './moodProject'
import { moodStyle } from './moodStyle'
import { size, type Layer, type Mood } from './moodTypes'
import { toneName } from './photoInsights'
import { parts, sources, type Mix, type Trio } from './variantTypes'

function paletteFor(doc: Mood) {
  return (
    doc.swatches?.slice() ??
    moodStyle(
      pics(doc).map((l) => byId[l.id]),
      [],
      true,
    ).colors
  )
}

// The layout owns z-order, bounds and layer keys. Images follow the visible
// numbering. Text follows role keys, so raising a caption cannot swap it
// with the headline when a different variant supplies the typography.
export function mixDesign(docs: Trio, mix: Mix): Mood {
  if (docs.length !== 3 || parts.some((part) => !sources.includes(mix[part])))
    throw new Error('Invalid design choice')
  const drafts = docs.map((doc) => {
    const safe = parseMood(doc)
    if (!safe || safe.layers.some((l) => l.locked)) throw new Error('Invalid or locked design')
    return safe
  })
  const frame = drafts[mix.layout]
  const photos = pics(drafts[mix.images])
  const roles = notes(frame).map((l) => l.key)
  for (const draft of drafts) {
    const copy = notes(draft)
    if (
      draft.layers.length !== frame.layers.length ||
      pics(draft).length !== photos.length ||
      copy.length !== roles.length ||
      copy.some((l) => !roles.includes(l.key))
    )
      throw new Error('Incompatible design layers')
  }
  const colors = drafts[mix.colors]
  const type = drafts[mix.type]
  const copy = new Map(notes(type).map((l) => [l.key, l]))
  const inks = new Map(notes(colors).map((l) => [l.key, l.color]))
  let next = 0
  const layers = frame.layers.map((slot): Layer => {
    if (slot.kind === 'image') {
      const { id, zoom, fx, fy } = photos[next++]
      return { ...slot, id, zoom, fx, fy }
    }
    if (slot.kind === 'text') {
      const { text, font, align, serif, bold } = copy.get(slot.key)!
      return { ...slot, text, font, align, serif, bold, color: inks.get(slot.key)! }
    }
    return { ...slot }
  })
  const result: Mood = {
    title: type.title,
    bg: colors.bg,
    paper: frame.paper,
    layout: frame.layout,
    layers,
  }
  // Normal palettes are derived from a sorted set of images. Freeze the
  // donor's palette only when it would otherwise change during export.
  const ids = new Set(photos.map((l) => l.id))
  if (colors.swatches || pics(colors).some((l) => !ids.has(l.id)))
    result.swatches = paletteFor(colors)
  return result
}

export function describeVariation(doc: Mood, zh: boolean) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const works = pics(doc).map((l) => byId[l.id])
  const look = moodStyle(works, [], zh)
  const palette = doc.swatches?.slice() ?? look.colors
  const typeLayers = notes(doc)
  const heading = typeLayers.find((l) => l.key === 'headline') ?? typeLayers[0]
  const copy = heading
    ? [
        (heading.bold ? t('粗', 'Bold ') : '') +
          (heading.serif ? t('衬线', 'Serif') : t('无衬线', 'Sans')),
        heading.align === 'center'
          ? t('居中', 'Center')
          : heading.align === 'right'
            ? t('右对齐', 'Right')
            : t('左对齐', 'Left'),
      ].join(' · ')
    : t('无文字', 'No text')
  const tone = toneName(doc.bg, zh)
  const ink = heading
    ? oklab(heading.color)[0] > 0.63
      ? t('浅色字', 'Light ink')
      : t('深色字', 'Dark ink')
    : ''
  const background = t(tone + '底', tone) + (ink ? ' · ' + ink : '')
  const paper = size(doc.paper)
  const largest = Math.max(0, ...pics(doc).map((l) => l.w * l.h))
  const coverage = Math.round((100 * largest) / (paper.w * paper.h))
  const arrangement =
    doc.layout === 'grid'
      ? t('网格', 'Grid')
      : doc.layout === 'editorial'
        ? t('杂志', 'Editorial')
        : t('拼贴', 'Collage')
  const layout = largest ? arrangement + t(' · 最大图 ', ' · Max ') + coverage + '%' : arrangement
  const mixed = works.some((work) => work.cat !== works[0].cat)
  const subject = works.length ? category(works[0].cat, zh) : ''
  const images = works.length
    ? t(
        works.length + ' 张 · ' + (mixed ? '首图' : '') + subject,
        works.length +
          (mixed ? ' · First ' : works.length === 1 ? ' image · ' : ' images · ') +
          subject,
      )
    : t('无图片', 'No images')
  return { images, layout, colors: background, type: copy, tags: look.tags, palette }
}
