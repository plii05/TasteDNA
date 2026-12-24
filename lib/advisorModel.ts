import weights from './advisorWeights.json'
import type { Visual } from './reference'

export const stylePairs = [
  ['minimal', 'ornate'],
  ['pastel', 'saturated'],
  ['soft-focus', 'textured'],
] as const

type Style = (typeof stylePairs)[number][number]
export type AdvisorFit = { size: number; center: number[]; spread: number[]; rows: number[][] }
type Impression = { title: string; detail: string; method: string; tag?: Style }

// The trainer and the browser share this transformation of the 96 × 96 thumbnail.
// No subject labels, file metadata, titles, creator names or account data are inputs.
export function visionFeatures(v: Visual): number[] {
  const { raw, layout, palette } = v
  const [sat, , light, detail] = raw
  const weights = palette.map((c) => c.weight)
  const rgb = palette.map((c) => [1, 3, 5].map((i) => parseInt(c.hex.slice(i, i + 2), 16) / 255))
  const span = (a: number[]) => Math.max(...a) - Math.min(...a)
  const lum = rgb.map(([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b)
  const chroma = rgb.map(span)
  const sum = (a: number[]) => a.reduce((s, n) => s + n, 0)
  const weighted = (a: number[]) => sum(a.map((x, i) => x * weights[i]))
  const chromaMean = weighted(chroma)
  return [
    ...raw,
    Math.log1p(detail * 100),
    ...raw.map((n) => n * n),
    sat * light,
    sat * detail,
    light * detail,
    Math.sqrt(sum(layout.map((n) => n * n)) / 16),
    span(layout),
    sum(layout.slice(0, 4)) / 4,
    sum(layout.slice(12)) / 4,
    span(lum),
    Math.sqrt(weighted(lum.map((n) => (n - light) ** 2))),
    chromaMean,
    Math.sqrt(weighted(chroma.map((n) => (n - chromaMean) ** 2))),
    Math.max(...weights),
    sum(weights.map((n) => n * n)),
    weighted(rgb.map(([r, g, b]) => g - (r + b) / 2)),
  ]
}

// Results are deviations from each training-fold mean, not scores for image quality.
export function styleSignal(v: Visual, fit: AdvisorFit = weights) {
  if (
    !v ||
    v.raw?.length !== 5 ||
    v.layout?.length !== 16 ||
    !v.palette?.length ||
    v.palette.length > 5 ||
    v.palette.some((c) => !/^#[0-9a-f]{6}$/i.test(c.hex) || !(c.weight > 0 && c.weight <= 1)) ||
    Math.abs(v.palette.reduce((n, c) => n + c.weight, 0) - 1) > 0.001 ||
    !v.raw.every((n, i) => Number.isFinite(n) && n >= (i === 1 ? -1 : 0) && n <= 1) ||
    !v.layout.every((n) => Number.isFinite(n) && Math.abs(n) <= 1)
  )
    return
  const [sat, , light, detail] = v.raw
  if (v.palette.length === 1 || detail < 0.003 || light < 0.012 || light > 0.95) return
  const x = visionFeatures(v).map((n, i) => (n - fit.center[i]) / fit.spread[i])
  if (x.some((n) => !Number.isFinite(n) || Math.abs(n) > 5.5)) return
  const scores = fit.rows.map((row) => row.reduce((s, w, i) => s + w * x[i], 0))
  let best = 0.5
  let prediction: { tag: Style; axis: number; side: number } | undefined
  for (const [axis, score] of scores.entries()) {
    if (!Number.isFinite(score) || Math.abs(score) <= best) continue
    // Avoid misleading color or texture claims on atypical combinations of pixel values.
    if (axis === 1 && (sat < 0.06 || (score > 0 ? light < 0.4 || sat > 0.42 : sat < 0.28))) continue
    if (axis === 2 && (score > 0 ? detail > 0.065 : detail < 0.035)) continue
    if (axis === 0 && (score > 0 ? detail > 0.085 : detail < 0.03)) continue
    const side = score > 0 ? 0 : 1
    best = Math.abs(score)
    prediction = { tag: stylePairs[axis][side], axis, side }
  }
  return prediction
}

const guidance: Record<Style, [string, string, string, string]> = {
  minimal: [
    '简洁的画面节奏',
    '保留一处安静的空白。把主体挪到画面三分之一处，看看留白能否带着视线走向它。',
    'A spare rhythm',
    'Keep one area quiet. Move the subject a third of the way across the frame and see if the open space draws your eye toward it.',
  ],
  ornate: [
    '层次丰富的画面',
    '找一处最想保留的细节，向前半步再拍。比较画面四角，看看哪些线条会抢走视线。',
    'Layers of detail',
    'Choose one detail to keep and move half a step closer. Compare the four corners for lines that pull attention away.',
  ],
  pastel: [
    '轻柔的浅调',
    '试着让两块相近的浅色相邻，在中间留一条细细的阴影，看它能否分清前后层次。',
    'A gentle palette',
    'Frame two similar pale colors side by side. Look for a narrow shadow between them to give the image depth.',
  ],
  saturated: [
    '色彩更有张力',
    '挑一种颜色做主角。左右移动一点，让其他鲜亮色块退出边缘，再比较视线停在哪里。',
    'Bold color accents',
    'Let one color lead. Shift sideways to remove a competing bright patch at the edge, then compare where your eye lands.',
  ],
  'soft-focus': [
    '柔和的画面边界',
    '试着只让一处轮廓更清楚。对准它拍一张，保留周围的柔和过渡，再比较视觉重心。',
    'Soft transitions',
    'Give one outline a cleaner edge. Focus there, let nearby transitions stay soft and compare where your eye lands.',
  ],
  textured: [
    '纹理感更突出',
    '把同一处纹理放在侧光和正面光下各拍一张，比较细小阴影如何改变表面的起伏感。',
    'A tactile rhythm',
    'Photograph the same texture in side light and front light. Compare how the tiny shadows change the sense of relief.',
  ],
}

export function estimateStyle(v: Visual, zh: boolean): Impression {
  const tag = styleSignal(v)?.tag
  const method = zh
    ? '本机模型根据 ' + weights.size + ' 件馆藏的 CLIP 风格特征训练，结果仅供参考。'
    : 'Local estimate learned from CLIP style signals for ' +
      weights.size +
      ' works. Use it as a guide.'
  if (!tag)
    return {
      title: zh ? '先看明暗关系' : 'Start with light and shade',
      detail: zh
        ? '风格线索还不够明确。把画面缩小，找出最亮和最暗的两处，看看哪一处先吸引你。'
        : 'The style signals are inconclusive. View a small thumbnail and notice whether the brightest or darkest area catches your eye first.',
      method,
    }
  const [cn, tip, en, advice] = guidance[tag]
  return { title: zh ? cn : en, detail: zh ? tip : advice, method, tag }
}
