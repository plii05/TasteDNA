import type { Art } from './engine'
import type { Layout, Mood, Note } from './moodTypes'
import type { ColorMood, DesignCommand } from './designTypes'
import { designCommand } from './designCommand'
import { designMatch } from './designMatch'
import { designPaint, designTheme } from './designTheme'
import { byId } from './studioGallery'
import { createDoc, idsOf, pics, reflow } from './moodProject'
import {
  sources,
  type Source,
  type Trio,
  type VariantInput,
  type VariantResult,
} from './variantTypes'

const layouts: Layout[] = ['editorial', 'grid', 'collage']
const tones: ColorMood[] = ['auto', 'dark', 'warm']

// Parse "three designs" separately from "three photos". Protect quoted titles,
// including numerals and punctuation, before the regular design parser runs.
function request(brief: string, zh: boolean) {
  const clean = brief.replace(
    /“[^”]*”|「[^」]*」|《[^》]*》|"[^"]*"|‘[^’]*’|'[^']*'|『[^』]*』|[^“「《"‘'『]+/gu,
    (part) => {
      if (/^[“「《"‘'『]/u.test(part)) return part
      return part
        .replace(
          /(?:三|3|３)\s*(?:套|版|组|款|份|个(?=\s*(?:不同的?)?(?:方案|版本|设计))|张(?=不同的?(?:灵感板|画布|方案|设计)))\s*(?:不同(?:风格)?的?|风格不同的?)?\s*(?:设计方案|方案|版本)?|每(?:套|版|组|款|份|个方案)|(?:设计|排版)?方案|^\s*(?:帮我|请|我想要)?(?:比较|对比)(?:一下)?/gu,
          ' ',
        )
        .replace(
          /\b(?:three|3)\s+(?:different\s+)?(?:design\s+)?(?:options?|variants?|concepts?|versions?|alternatives?|designs?|mood\s*boards?)\b|\b(?:versions|variations|variants|options|concepts|moodboards|per design|each)\b/giu,
          ' ',
        )
    },
  )
  return designCommand(clean, zh)
}

function dress(doc: Mood, works: Art[], index: Source, c: DesignCommand, round: number): Mood {
  const tone = c.tone ?? tones[(index + round) % 3]
  const painted = designPaint(doc, works, tone, c.bg)
  // Scale long headlines to their frame before placing them. Only style
  // designated title and caption layers, never reinterpret a custom annotation.
  function style(l: Note): Note {
    if (l.key !== 'headline' && l.key !== 'subtitle') return l
    const headline = l.key === 'headline'
    const units = Array.from(l.text).reduce(
      (sum, ch) => sum + (ch.charCodeAt(0) < 128 ? 0.58 : 1.03),
      0,
    )
    const form = (index + 2 * round) % 3
    const desired = headline ? [62, 54, 58][form] : [23, 23, 24][form]
    return {
      ...l,
      align: form === 2 ? 'center' : 'left',
      serif: headline ? form !== 1 : form === 2,
      bold: headline && form !== 0,
      font: Math.max(
        12,
        Math.min(desired, Math.floor(l.h / 1.25), Math.floor(l.w / Math.max(units, 1))),
      ),
    }
  }
  return { ...painted, layers: painted.layers.map((l) => (l.kind === 'text' ? style(l) : l)) }
}
function template(works: Art[], c: DesignCommand, index: Source, zh: boolean): Mood {
  const theme = designTheme(c.query, works, zh, index)
  const doc = createDoc(
    works,
    c.title || theme.title,
    c.subtitle ?? theme.subtitle,
    c.layout ?? layouts[index],
    c.paper ?? 'landscape',
  )
  if (c.strip === false || c.title === '' || c.subtitle === '') {
    doc.layers = doc.layers.filter((l) =>
      l.kind === 'palette'
        ? c.strip !== false
        : l.kind !== 'text' || (l.key === 'headline' ? c.title !== '' : c.subtitle !== ''),
    )
    return reflow(doc)
  }
  return doc
}

// Give each treatment one candidate from every relevance tier, then
// place photographs in frames with a similar aspect ratio to reduce cropping.
function allocate(ranked: Art[], n: number, index: Source, round: number): Art[] {
  if (!n) return []
  if (ranked.length >= n * 3)
    return Array.from({ length: n }, (_, i) => ranked[i * 3 + ((index + round) % 3)])
  const start = (Math.floor((ranked.length * index) / 3) + round) % ranked.length
  return Array.from({ length: n }, (_, i) => ranked[(start + i) % ranked.length])
}
function fit(doc: Mood, works: Art[], fixed: number): Mood {
  const frames = pics(doc)
  const queue = works.slice(fixed)
  const placed = new Map<string, string>()
  for (const frame of frames.slice(fixed).sort((a, b) => b.w * b.h - a.w * a.h)) {
    const score = (a: Art, i: number) => {
      const ratio = a.w / a.h / (frame.w / frame.h)
      return Math.min(ratio, 1 / ratio) - i * 0.095
    }
    const best = queue.reduce((j, a, i) => (score(a, i) > score(queue[j], j) ? i : j), 0)
    placed.set(frame.key, queue.splice(best, 1)[0].id)
  }
  return {
    ...doc,
    layers: doc.layers.map((l) =>
      l.kind === 'image' ? { ...l, id: placed.get(l.key) ?? l.id } : l,
    ),
  }
}

export function designVariants(input: VariantInput): VariantResult {
  const { zh, base, pool } = input
  const round = Number.isSafeInteger(input.round) && input.round > 0 ? input.round % 120 : 0
  const t = (cn: string, en: string) => (zh ? cn : en)
  const error = (cn: string, en: string) => ({ error: t(cn, en) })
  const eligible = new Set(pool.map((a) => a.id))
  const warnings: string[] = []
  if (base) {
    const ids = idsOf(base)
    if (!ids.length) return error('请先在画布上添加图片。', 'Add images to the canvas first.')
    if (base.layers.some((l) => l.locked))
      return error(
        '画布中有锁定图层，请先在工作台解锁。',
        'Unlock all layers in the studio before reflowing.',
      )
    if (ids.some((id) => !eligible.has(id)))
      return error(
        '画布中有不可用的图片，请先更新选图。',
        'Some canvas images are unavailable. Update the selection first.',
      )
    const works = ids.map((id) => byId[id])
    const docs = sources.map((i) =>
      dress(reflow(base, layouts[i]), works, i, { query: '' }, round),
    ) as Trio
    return {
      value: {
        docs,
        query: '',
        tags: [t('原画布选图', 'Canvas images')],
        personal: false,
        available: works.length,
        warnings,
      },
    }
  }
  const c = request(input.brief.trim(), zh)
  if (c.issue) return { error: c.issue }
  if (c.swap || c.keep || c.undo || c.redo || c.reset || c.preserve || c.reroll)
    return error(
      '请描述新主题。指定换图或修改单张画布可用设计助手。',
      'Describe a new theme. Use Design assistant for individual edits.',
    )
  if (!c.query)
    return error(
      '请先描述主题，例如「清冷复古的旅行」。',
      'Describe a subject, such as “cool vintage travel”.',
    )
  const pin = [...new Set(input.pinned ?? [])]
  if (pin.length > (c.count ?? 12))
    return error('固定图片不能超过每套张数。', 'Too many pinned images for this brief.')
  const fixed = pin.map((id) => byId[id])
  if (pin.length) {
    const check = designMatch(
      { query: c.query, count: pin.length, skip: [], variant: 0, reference: [] },
      { ...input, pool: pool.filter((a) => pin.includes(a.id)) },
    )
    if (check.available !== pin.length)
      return error(
        '固定图片不符合当前条件，请取消固定或调整要求。',
        'Pinned images no longer match. Unpin them or change the brief.',
      )
  }
  const take = (n: number, skip: string[]) =>
    designMatch(
      {
        query: c.query,
        count: n,
        skip,
        variant: round ? round + (skip.length ? 1 : 0) : 0,
        reference: fixed,
      },
      input,
    )
  const match = take(Math.min(12, 3 * Math.max(1, (c.count ?? 5) - fixed.length)), pin)
  const available = match.available + fixed.length
  if (!available)
    return error(
      '没有匹配的图片，请更换主题或减少筛选条件。',
      'No matching images. Try a different subject or fewer filters.',
    )
  if (c.count && c.count > available)
    return error(
      '仅有 ' + available + ' 张可用图片，请减少每套张数。',
      'Only ' + available + ' images available. Reduce the number per design.',
    )
  const count = c.count ?? Math.min(available, Math.max(5, fixed.length))
  const needed = count - fixed.length
  if (!c.count && count < 5)
    warnings.push(t('符合条件的图片仅有 ' + count + ' 张。', 'Only ' + count + ' images match.'))
  if (needed * 3 > match.available)
    warnings.push(
      t('候选有限，部分图片跨方案复用。', 'Limited matches. Some images repeat across designs.'),
    )
  if (match.unknown.length)
    warnings.push(t('未识别的词 ', 'Unrecognized words ') + match.unknown.join('、').slice(0, 60))
  if (c.layout || c.bg || c.tone || c.title !== undefined) {
    const shared = [
      c.layout && t('版式', 'layout'),
      (c.bg || c.tone) && t('配色', 'color brief'),
      c.title !== undefined && t('标题设置', 'title brief'),
    ].filter(Boolean)
    warnings.push(
      t('三套均沿用指定的', 'All three follow your ') +
        shared.join(zh ? '、' : ', ') +
        t('。', '.'),
    )
  }
  const ranked = [...match.works]
  const limit = Math.min(3 * needed, match.available)
  while (ranked.length < limit) {
    const next = take(Math.min(12, limit - ranked.length), [...pin, ...ranked.map((a) => a.id)])
    if (!next.works.length)
      return error('图片不足，请调整筛选条件。', 'Not enough images. Try fewer filters.')
    ranked.push(...next.works)
  }
  const docs = sources.map((i) => {
    const works = [...fixed, ...allocate(ranked, needed, i, round)]
    const doc = fit(template(works, c, i, zh), works, fixed.length)
    return dress(doc, works, i, c, 0)
  }) as Trio
  return {
    value: {
      docs,
      query: c.query,
      tags: match.tags,
      warnings,
      personal: match.personal && needed > 0,
      available,
    },
  }
}
