import { contrast, readable } from './brandEngine'
import { titleSerif, type Kit } from './brandTypes'
import { byId } from './studioGallery'
import { noteLines } from './moodRender'
import { size, type Mood, type Note, type Rect } from './moodTypes'

export type Finding = {
  code: string
  level: 'warning' | 'info'
  title: string
  detail: string
  fixable: boolean
  layer?: string
}

type Ctx = CanvasRenderingContext2D
const intersects = (a: Rect, b: Rect) =>
  Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) &&
  Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y)

// Match paintNote's wrapping, alignment and baseline. Empty space inside a
// large text frame can legitimately overlap the other elements of a layout.
function measure(note: Note, ctx?: Ctx) {
  if (!ctx) {
    const font = Math.min(note.font, note.h / 1.14)
    const breaks = note.text.split(/\r\n?|\n/).length - 1
    return { rects: [note as Rect], clipped: font * (1.08 + 1.24 * breaks) > note.h }
  }
  const { lines, font, fontSize, lineHeight, clipped } = noteLines(ctx, note)
  const align = note.align === 'left' ? 0 : note.align === 'center' ? 0.5 : 1
  const rects: Rect[] = []
  ctx.save()
  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.font = font
    ctx.textAlign = note.align
    ctx.textBaseline = 'alphabetic'
    const sample = ctx.measureText(lines.join(''))
    const rise = Number.isFinite(sample.actualBoundingBoxAscent)
      ? (sample.actualBoundingBoxAscent - sample.actualBoundingBoxDescent) / 2
      : fontSize * 0.34
    lines.forEach((line, i) => {
      if (!line) return
      const m = ctx.measureText(line)
      const width = Math.min(note.w, m.width)
      const center = note.y + note.h / 2 + (i - (lines.length - 1) / 2) * lineHeight
      const baseline = center + rise
      const y = Math.max(note.y, baseline - (m.actualBoundingBoxAscent ?? fontSize * 0.84))
      const bottom = Math.min(
        note.y + note.h,
        baseline + (m.actualBoundingBoxDescent ?? fontSize * 0.16),
      )
      rects.push({ x: note.x + (note.w - width) * align, y, w: width, h: bottom - y })
    })
  } finally {
    ctx.restore()
  }
  return { rects, clipped }
}

function fit(note: Note, ctx: Ctx) {
  let min = 12,
    max = Math.floor(note.font)
  let best: Note | undefined
  while (min <= max) {
    const font = Math.floor((min + max) / 2)
    const draft = { ...note, font }
    if (noteLines(ctx, draft).clipped) max = font - 1
    else {
      best = draft
      min = font + 1
    }
  }
  return best
}

function inspect(doc: Mood, zh: boolean, kit?: Kit, ctx?: Ctx) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const findings: Finding[] = []
  const changes = new Map<string, Note>()
  const page = size(doc.paper)
  const inset = Math.ceil(Math.min(page.w, page.h) * 0.02)
  const gaps = (r: Rect) => [r.x, r.y, page.w - r.x - r.w, page.h - r.y - r.h]
  const labels = doc.layers.map((l, i) => {
    if (l.kind === 'image') return t('图片 ', 'Image ') + (i + 1)
    if (l.kind === 'palette') return t('色条', 'Palette')
    if (l.key === 'headline') return t('标题', 'Title')
    if (l.key === 'subtitle') return t('副标题', 'Subtitle')
    return '“' + Array.from(l.text.trim().replace(/\s+/g, ' ')).slice(0, 12).join('') + '”'
  })
  function add(
    code: string,
    level: Finding['level'],
    title: string,
    detail: string,
    index?: number,
    fixable = false,
  ) {
    if (index === undefined) {
      findings.push({ code, level, title, detail, fixable })
      return
    }
    const layer = doc.layers[index]
    const lock = layer.locked ? t('已锁定 · ', 'Locked · ') : ''
    findings.push({
      code,
      level,
      title: labels[index] + ' · ' + title,
      detail: lock + detail,
      fixable,
      layer: layer.key,
    })
  }

  if (!doc.layers.some((l) => l.kind === 'image')) {
    add(
      'missing-image',
      'info',
      t('画布中没有图片', 'No images'),
      t('可添加一张主图，纯文字设计可忽略。', 'Add a lead image or keep the type-only layout.'),
    )
  }
  if (kit) {
    const palette = doc.layers.findIndex((l) => l.kind === 'palette')
    const different = doc.swatches
      ? kit.colors.some((c, i) => doc.swatches?.[i]?.toLowerCase() !== c.toLowerCase())
      : palette >= 0
    const inks = [...kit.colors, readable(kit.colors[1], doc.bg)].map((c) => c.toLowerCase())
    const offBrandInk = doc.layers.some(
      (l) => l.kind === 'text' && l.text.trim() && !inks.includes(l.color.toLowerCase()),
    )
    if (doc.bg.toLowerCase() !== kit.colors[0].toLowerCase() || different || offBrandInk) {
      add(
        'brand-colors',
        'info',
        t('画布配色与品牌不同', 'Brand colors differ'),
        t(
          '检查底色、文字与色条，或重新应用品牌配色。',
          'Check the paper, text and palette or reapply the brand colors.',
        ),
      )
    }
  }

  const boxes = doc.layers.map((l) =>
    l.kind === 'text'
      ? l.text.trim()
        ? measure(l, ctx)
        : { rects: [], clipped: false }
      : { rects: [l], clipped: false },
  )
  const planned = boxes.map((b) => b.rects)
  const overlaps = (i: number, rects: Rect[], checkPlan = false) =>
    boxes.flatMap((box, j) => {
      if (i === j) return []
      const hit = (b: Rect) => rects.some((a) => intersects(a, b))
      return box.rects.some(hit) || (checkPlan && planned[j].some(hit)) ? [j] : []
    })
  doc.layers.forEach((l, i) => {
    if (l.kind === 'image') {
      if (!Object.hasOwn(byId, l.id)) {
        add(
          'missing-image',
          'warning',
          t('找不到原图', 'Missing source'),
          t('请从图库重新选择图片。', 'Choose a replacement from the gallery.'),
          i,
        )
      } else if (doc.layout !== 'collage' && gaps(l).some((g) => g > 0 && g < 8)) {
        add(
          'margin',
          'info',
          t('边缘有窄缝', 'Small edge gap'),
          t('检查是否需要贴齐画布边缘。', 'Check whether the image should meet the edge.'),
          i,
        )
      }
      return
    }
    if (l.kind !== 'text' || !l.text.trim()) return

    const { rects, clipped } = boxes[i]
    const hits = overlaps(i, rects)
    const above = hits.find((j) => j > i && doc.layers[j].kind !== 'text')
    const below = hits.some((j) => j < i && doc.layers[j].kind !== 'text')
    const other = hits.find((j) => j > i && doc.layers[j].kind === 'text')
    let next = l
    if (clipped) {
      const fitted = !l.locked && ctx ? fit(l, ctx) : undefined
      // Reflow can change line positions. Never introduce a new collision.
      if (fitted) {
        const candidate = measure(fitted, ctx).rects
        if (overlaps(i, candidate, true).every((j) => hits.includes(j))) {
          next = fitted
          planned[i] = candidate
        }
      }
      add(
        'overflow',
        'warning',
        t('文字未显示完整', 'Text is clipped'),
        next === l
          ? t('请增大文本框或精简文案。', 'Enlarge the text box or shorten the copy.')
          : t(
              '字号缩至 ' + next.font + ' px 可显示全文。',
              'Fit all text at ' + next.font + ' px.',
            ),
        i,
        next !== l,
      )
    }
    if (above !== undefined) {
      add(
        'covered',
        ctx ? 'warning' : 'info',
        t('可能被遮挡', 'Possible obstruction'),
        t(
          '检查与' + labels[above] + '的重叠，可将文字置顶。',
          'Check overlap with ' + labels[above] + ' or bring the text forward.',
        ),
        i,
      )
    } else if (below) {
      add(
        'image-background',
        'info',
        t('请检查图上文字', 'Check text on artwork'),
        t(
          '下方有图片或色条，请查看文字在明暗处是否清晰。',
          'Check readability across the image or color strip.',
        ),
        i,
      )
    } else {
      const ratio = contrast(l.color, doc.bg)
      if (ratio < 4.5) {
        const color = readable(kit?.colors[1] ?? l.color, doc.bg)
        if (!l.locked) next = { ...next, color }
        const value = (Math.floor(ratio * 100) / 100).toFixed(2)
        add(
          'contrast',
          'warning',
          t('文字对比度不足', 'Low text contrast'),
          t(
            '与底色对比度 ' + value + '，建议换为 ' + color + '，达到 4.5 以上。',
            'Contrast ' + value + ' on paper. Use ' + color + ' for at least 4.5.',
          ),
          i,
          !l.locked,
        )
      }
    }
    if (other !== undefined) {
      add(
        'overlap',
        ctx ? 'warning' : 'info',
        t('文字可能重叠', 'Possible text overlap'),
        t(
          '请与' + labels[other] + '拉开距离。',
          'Leave space between this text and ' + labels[other] + '.',
        ),
        i,
      )
    }
    if (rects.some((r) => gaps(r).some((g) => g < inset))) {
      add(
        'margin',
        'info',
        t('文字靠近边缘', 'Text close to edge'),
        t('建议保留至少 ' + inset + ' px 边距。', 'Consider an inset of ' + inset + ' px.'),
        i,
      )
    }
    if (kit && l.key === 'headline' && (l.serif !== titleSerif(kit) || l.align !== kit.align)) {
      const face = titleSerif(kit) ? t('衬线体', 'serif') : t('无衬线体', 'sans serif')
      const align = kit.align === 'left' ? t('左对齐', 'left aligned') : t('居中', 'centered')
      add(
        'brand-title',
        'info',
        t('标题样式与品牌不同', 'Title style differs'),
        t(
          '品牌标题使用' + face + '，' + align + '。',
          'Brand titles are ' + face + ' and ' + align + '.',
        ),
        i,
      )
    }
    if (next !== l) changes.set(l.key, next)
  })
  return { findings, changes }
}

export function auditDesign(doc: Mood, zh: boolean, kit?: Kit, ctx?: Ctx): Finding[] {
  return inspect(doc, zh, kit, ctx).findings
}

export function repairDesign(doc: Mood, kit?: Kit, ctx?: Ctx): Mood {
  // A smaller note can uncover solid paper or free another note to reflow.
  // Each pass resolves at least one clipping or contrast issue permanently.
  let result = doc
  for (;;) {
    const { changes } = inspect(result, false, kit, ctx)
    if (!changes.size) return result
    result = { ...result, layers: result.layers.map((l) => changes.get(l.key) ?? l) }
  }
}
