import type { Art } from './engine'
import { byId } from './studioGallery'
import { type Mood, type Layer, type Note } from './moodTypes'
import {
  createDoc,
  idsOf,
  newNote,
  newPicture,
  notes,
  parseMood,
  pics,
  reflow,
  strip,
  withLayer,
} from './moodProject'
import { contrastInk } from './moodStyle'
import { designTheme, designPaint } from './designTheme'
import { designMatch } from './designMatch'
import type { DesignInput, DesignCommand, DesignMatch, Proposal } from './designTypes'

export type Step = { proposal: Proposal; pins: string[]; message: string }
export type DesignSession = { steps: Step[]; index: number }
export type DesignResult = { step: Step; error?: never } | { error: string; step?: never }
export function initialDesign(doc: Mood): Step {
  return {
    proposal: { doc, query: '', tags: [], note: '', variant: 0, personal: false },
    pins: [],
    message: '',
  }
}
export const sessionFor = (step: Step): DesignSession => ({ steps: [step], index: 0 })
export function appendDesign(s: DesignSession, step: Step): DesignSession {
  const steps = [s.steps[0], ...s.steps.slice(1, s.index + 1).slice(-11), step]
  return { steps, index: steps.length - 1 }
}
export function pinDesign(s: DesignSession, id: string): DesignSession {
  const current = s.steps[s.index]
  if (!pics(current.proposal.doc).some((p) => p.id === id && !p.locked)) return s
  const pins = current.pins.includes(id)
    ? current.pins.filter((x) => x !== id)
    : [...current.pins, id]
  return { ...s, steps: s.steps.map((st, i) => (i === s.index ? { ...st, pins } : st)) }
}

function uniqueKey(doc: Mood, key: string) {
  let n = 1,
    next = key
  while (doc.layers.some((l) => l.key === next)) next = key + '-' + n++
  return next
}
const view = (text: string) => text.replace(/\s+/g, ' ').trim()
const titles = (doc: Mood) => notes(doc).find((n) => n.key === 'headline')
const subtitle = (doc: Mood) => notes(doc).find((n) => n.key === 'subtitle')
function noteFor(doc: Mood, type: 'headline' | 'subtitle'): Note | undefined {
  return type === 'headline' ? titles(doc) : subtitle(doc)
}
// Modify only designated text, preserving manual position and typography.
// Additions use a new layer and require reflow. Deletions leave other frames intact.
function changeText(doc: Mood, key: 'headline' | 'subtitle', value: string): Mood {
  const item = noteFor(doc, key)
  if (item)
    return value
      ? withLayer(doc, { ...item, text: value })
      : { ...doc, layers: doc.layers.filter((l) => l !== item) }
  if (!value) return doc
  const isTitle = key === 'headline'
  const note = {
    ...newNote(value, uniqueKey(doc, key), contrastInk(doc.bg)),
    serif: isTitle,
    font: isTitle ? 56 : 22,
  }
  const layers = isTitle ? [note, ...doc.layers] : [...doc.layers, note]
  return { ...doc, layers }
}

export function designLabel(doc: Mood, zh: boolean) {
  const layout =
    doc.layout === 'editorial'
      ? zh
        ? '杂志'
        : 'Editorial'
      : doc.layout === 'grid'
        ? zh
          ? '网格'
          : 'Grid'
        : zh
          ? '拼贴'
          : 'Collage'
  const ratio = doc.paper === 'landscape' ? '4:3' : doc.paper === 'portrait' ? '3:4' : '1:1'
  return layout + ' · ' + ratio
}
// One request is atomic. Unsupported edits never mutate the supplied project or history.
export function planDesign(
  c: DesignCommand,
  prev: Step | undefined,
  input: DesignInput,
  message: string,
): DesignResult {
  const { zh, pool } = input
  const t = (cn: string, en: string) => (zh ? cn : en)
  const reject = (cn: string, en: string) => ({ error: t(cn, en) })
  const previous = prev?.proposal
  const old = previous?.doc.layers.length || !c.query ? previous?.doc : undefined
  const before = old ? pics(old) : []
  const ids = before.map((a) => a.id)
  const eligible = new Set(pool.map((a) => a.id))
  if (c.issue) return { error: c.issue }
  if (ids.some((id) => !eligible.has(id)))
    return reject(
      '选图可见性已变化，请重新打开设计助手。',
      'Gallery visibility changed. Reopen the assistant.',
    )
  if (c.count !== undefined && (!Number.isInteger(c.count) || c.count < 1 || c.count > 12))
    return reject('每张画布可用 1 到 12 张图片。', 'Use 1–12 images per canvas.')
  if ((c.title?.length ?? 0) > 52 || (c.subtitle?.length ?? 0) > 240)
    return reject(
      '标题最多 52 个字符，副标题最多 240 个字符。',
      'Use up to 52 characters for the title and 240 for the subtitle.',
    )
  for (const i of [...(c.keep ?? []), ...(c.swap !== undefined ? [c.swap] : [])]) {
    if (!Number.isInteger(i) || i < 1 || i > ids.length)
      return reject(
        '当前没有第 ' + i + ' 张图片，请按下方缩略图编号选择。',
        'No image #' + i + '. Use the thumbnail numbers below.',
      )
  }
  const pins = [
    ...new Set([
      ...(prev?.pins ?? []).filter((id) => ids.includes(id)),
      ...(c.keep ?? []).filter((n) => !before[n - 1]?.locked).map((n) => ids[n - 1]),
    ]),
  ]
  const protect = new Set([...pins, ...before.filter((p) => p.locked).map((p) => p.id)])
  if (c.swap && protect.has(ids[c.swap - 1]))
    return reject(
      '这张图片已固定或锁定，请先取消固定或解锁。',
      'This image is pinned or locked. Unpin or unlock it first.',
    )
  if (c.swap && c.count !== undefined && c.count !== ids.length)
    return reject(
      '请分两步调整张数和替换指定图片。',
      'Change the image count and replace a numbered image in separate steps.',
    )
  const count = c.count ?? (ids.length || 5)
  if (protect.size > count)
    return reject(
      '固定的图片超过目标张数，请先取消部分固定。',
      'More images are pinned than the new total. Unpin some first.',
    )
  if (c.preserve && (c.reroll || c.swap || (c.count !== undefined && c.count !== ids.length)))
    return reject(
      '保留全部图片与换图要求冲突。',
      'Keeping every image conflicts with a change to the image set.',
    )
  const requested = view(c.query)
  if (c.preserve && requested)
    return reject(
      '保留选图时请直接指定版式、配色或标题。',
      'When keeping all images, specify a layout, color or title.',
    )
  const query =
    requested &&
    previous?.query &&
    /^(?:不要|排除|避免|不含|不带|去掉人物|没有|无人物|no |without |exclude )/i.test(requested)
      ? (previous.query + ' ' + requested).slice(-180)
      : requested || previous?.query || ''
  const variant = (previous?.variant ?? 0) + (c.reroll || c.swap ? 1 : 0)
  const regenerate = !!(c.reroll || requested) && !c.preserve && !c.swap
  const targetCount = old && !before.length && !regenerate && !c.count ? 0 : count
  let changes: string[] = []
  let next: Mood
  let match: DesignMatch | undefined
  let needFlow = false
  let paint = !!c.tone || !!c.bg
  const from = before.map((x) => byId[x.id])
  const find = (n: number, skip: string[], reference: Art[]) =>
    designMatch({ query, count: n, skip, reference, variant, tone: c.tone }, input)
  const notEnough = (n: number, found: number) =>
    reject(
      found
        ? '还需要 ' + n + ' 张，仅找到 ' + found + ' 张符合条件的可用图片。试试减少张数或放宽条件。'
        : '没有找到符合条件的新图片。请换个主题，或减少筛选条件。',
      found
        ? 'Need ' + n + ' more, found ' + found + '. Reduce the count or loosen the brief.'
        : 'No matching new images. Try a different subject or fewer filters.',
    )
  const noReflow = () =>
    reject(
      '有图层已锁定，无法重排。请先在工作台解锁，或只调整未锁定的内容。',
      'Locked layers prevent reflow. Unlock them in the studio or edit unlocked content only.',
    )
  const lock = old?.layers.some((l) => l.locked)
  if (!old) {
    if (!query)
      return reject(
        '说说你想要的主题，例如「清冷复古的旅行」。',
        'Try a subject, such as “a cool vintage trip”.',
      )
    match = find(count, [], [])
    if (!match.works.length || (c.count && match.works.length < count))
      return notEnough(count, match.works.length)
    const theme = designTheme(query, match.works, zh, variant)
    next = createDoc(
      match.works,
      c.title || theme.title,
      c.subtitle ?? theme.subtitle,
      c.layout ?? theme.layout,
      c.paper ?? theme.paper,
    )
    paint = true
    changes.push(
      t('已选 ' + match.works.length + ' 张', 'Selected ' + match.works.length + ' images'),
      designLabel(next, zh),
    )
  } else {
    next = old
    if (c.layout || c.paper || c.reflow) {
      needFlow = true
      next = { ...next, paper: c.paper ?? old.paper, layout: c.layout ?? old.layout }
      changes.push(designLabel(next, zh))
    }
    if (c.swap || regenerate || targetCount !== before.length) {
      if (targetCount !== before.length && lock) return noReflow()
      // Keep original sequence and protected frames when reducing the count.
      const retain = new Set(protect)
      for (const p of before) {
        if (retain.size >= targetCount) break
        retain.add(p.id)
      }
      const remove = new Set(before.filter((p) => !retain.has(p.id)).map((l) => l.key))
      const slots = before.filter(
        (p, i) =>
          retain.has(p.id) && !protect.has(p.id) && (c.swap ? i === c.swap - 1 : regenerate),
      )
      const extra = Math.max(0, targetCount - before.length)
      const needed = slots.length + extra
      if (!needed && regenerate)
        return reject(
          '没有可以替换的图片。请先取消部分固定或解锁。',
          'No replaceable images. Unpin or unlock one first.',
        )
      if (needed) {
        const ref = c.swap ? [byId[ids[c.swap - 1]]] : from
        match = find(needed, ids, requested ? [] : ref)
        if (match.works.length < needed) return notEnough(needed, match.works.length)
      }
      const replacements = new Map(slots.map((l, i) => [l.key, match!.works[i]]))
      const layers: Layer[] = next.layers
        .filter((l) => !remove.has(l.key))
        .map((l) => {
          const a = replacements.get(l.key)
          return l.kind === 'image' && a ? { ...l, id: a.id, fx: 0.5, fy: 0.5, zoom: 1 } : l
        })
      next = { ...next, layers }
      for (let i = 0; i < extra; i++) {
        const pic = newPicture(match!.works[slots.length + i].id, uniqueKey(next, 'design-photo'))
        const index = next.layers.findLastIndex((l) => l.kind === 'image') + 1
        next.layers.splice(index, 0, pic)
      }
      if (remove.size || extra) needFlow = true
      if (c.swap) changes.push(t('已替换第 ' + c.swap + ' 张', 'Replaced image #' + c.swap))
      else if (regenerate)
        changes.push(t('已选入 ' + needed + ' 张新图', 'Added ' + needed + ' new images'))
      else changes.push(t('已调整为 ' + targetCount + ' 张', targetCount + ' images'))
    }
  }
  if (pins.length) changes.push(t('固定 ' + pins.length + ' 张', pins.length + ' pinned'))
  let headline = c.title
  if (c.autoTitle && headline === undefined) {
    const selected = idsOf(next).map((id) => byId[id])
    if (!selected.length)
      return reject('请先添加图片或描述主题。', 'Add images or describe a subject first.')
    const current = noteFor(next, 'headline')?.text
    const names = [0, 1, 2].map((i) => designTheme(query, selected, zh, i).title)
    headline = names[(names.indexOf(current ?? '') + 1) % names.length]
  }
  for (const [key, value] of [
    ['headline', headline],
    ['subtitle', c.subtitle],
  ] as const) {
    if (value === undefined) continue
    const layer = noteFor(next, key)
    if (layer?.locked)
      return reject(
        '这段文字已锁定，请先在工作台解锁。',
        'Unlock this text layer in the studio first.',
      )
    if (!layer && value) {
      if (notes(next).length >= 12)
        return reject('文字图层已满。', 'All 12 text layers are in use.')
      needFlow = true
    }
    if (layer && !value && !old) needFlow = true
    next = changeText(next, key, value)
    if (key === 'headline' && value) next = { ...next, title: value }
    changes.push(
      key === 'headline' ? t('更新标题', 'Title updated') : t('更新副标题', 'Subtitle updated'),
    )
  }
  const band = next.layers.find((l) => l.kind === 'palette')
  if (c.strip !== undefined && !!band !== c.strip) {
    if (band?.locked) return reject('色条已锁定，请先解锁。', 'Unlock the color strip first.')
    if (c.strip && !pics(next).length)
      return reject('添加图片后才能显示色条。', 'Add an image before showing a palette.')
    if (c.strip) needFlow = true
    next = {
      ...next,
      layers: c.strip
        ? [...next.layers, { ...strip(), key: uniqueKey(next, 'colors') }]
        : next.layers.filter((l) => l !== band),
    }
    changes.push(c.strip ? t('加入色条', 'Palette added') : t('隐藏色条', 'Palette hidden'))
  }
  if (needFlow) {
    if (lock) return noReflow()
    next = reflow(next)
  }
  if (paint) {
    next = designPaint(
      next,
      idsOf(next).map((id) => byId[id]),
      c.tone ?? 'auto',
      c.bg,
    )
    changes.push(t('配色', 'Color') + ' ' + next.bg.toUpperCase())
  }
  if (!parseMood(next))
    return reject(
      '这组调整超过画布限制，请拆成两步。',
      'These changes exceed canvas limits. Try two smaller edits.',
    )
  if (
    old &&
    JSON.stringify(old) === JSON.stringify(next) &&
    JSON.stringify(prev?.pins) === JSON.stringify(pins)
  ) {
    return reject(
      '画布没有变化。试试「换一组」或「改成竖版网格」。',
      'Nothing changed. Try “another set” or “portrait grid”.',
    )
  }
  if (match?.unknown.length)
    changes.push(t('未识别 ', 'Unrecognized ') + match.unknown.join('、').slice(0, 50))
  const remember = c.swap ? (previous?.query ?? '') : query
  return {
    step: {
      pins: pins.filter((id) => idsOf(next).includes(id)),
      message,
      proposal: {
        doc: next,
        query: remember,
        variant,
        tags: c.swap ? (previous?.tags ?? []) : (match?.tags ?? previous?.tags ?? []),
        personal: match?.personal ?? previous?.personal ?? false,
        tone: c.tone ?? previous?.tone,
        note: changes.join(' · ') + (match?.reason ? '\n' + match.reason : ''),
      },
    },
  }
}
