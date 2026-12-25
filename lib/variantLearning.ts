import { oklab } from './colorMatch'
import { byId, axes } from './studioGallery'
import { notes, pics } from './moodProject'
import type { Mood } from './moodTypes'
import { boardColors } from './poster'
import { parts, sources, type Mix, type Part, type Source, type Trio } from './variantTypes'

export const learningKey = 'tastedna.variant-learning.v1'
const limit = 24
// A null feature was not a meaningful choice. Store no source letters, identifiers,
// free text, swatches, timestamps or project records. Only the adopted attributes
// of competing designs count, never opening, exporting or previewing them.
type Value = number | null
type Choice = Record<Part, Value[]>
export type Memory = { enabled: boolean; choices: Choice[] }
const range: Record<Part, number[]> = {
  images: Array(8).fill(100),
  layout: [2, 2],
  colors: [100, 100, 100, 100, 100],
  type: [1, 1, 2, 100],
}
const obj = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x)
function validChoice(x: unknown) {
  if (!obj(x) || Object.keys(x).length !== parts.length) return false
  let any = false
  for (const p of parts) {
    const values = x[p]
    if (!Array.isArray(values) || values.length !== range[p].length) return false
    for (const [i, v] of values.entries()) {
      if (v === null) continue
      if (!Number.isInteger(v) || v < 0 || v > range[p][i]) return false
      any = true
    }
  }
  return any
}
export function readLearning(raw: string | null): Memory {
  if (raw === null) return { enabled: true, choices: [] }
  if (raw.length > 32000) throw new Error('Invalid design preferences')
  const m: unknown = JSON.parse(raw)
  if (
    !obj(m) ||
    Object.keys(m).length !== 2 ||
    typeof m.enabled !== 'boolean' ||
    !Array.isArray(m.choices) ||
    m.choices.length > limit ||
    !m.choices.every(validChoice)
  )
    throw new Error('Invalid design preferences')
  return { enabled: m.enabled, choices: m.choices }
}

const pct = (x: number) => Math.round(100 * Math.max(0, Math.min(1, x)))
function summarize(doc: Mood): Choice {
  const arts = pics(doc)
    .map((x) => byId[x.id])
    .filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id))
  const texts = notes(doc)
  const head = texts.find((n) => n.key === 'headline') ?? texts[0]
  const [light, , warm] = oklab(doc.bg)
  const strip = doc.layers.some((l) => l.kind === 'palette')
    ? (doc.swatches ?? boardColors(arts)).map(oklab)
    : []
  const average = (index: number) =>
    strip.length ? strip.reduce((sum, c) => sum + c[index], 0) / strip.length : 0
  return {
    images: range.images.map((_, i) =>
      arts.length ? pct(arts.reduce((sum, a) => sum + a.v[i], 0) / arts.length) : null,
    ),
    layout: [
      ['editorial', 'grid', 'collage'].indexOf(doc.layout),
      ['landscape', 'portrait', 'square'].indexOf(doc.paper),
    ],
    colors: [
      pct(light),
      pct(0.5 + warm * 2),
      ...(strip.length
        ? [pct(average(0)), pct(0.5 + average(1) * 2), pct(0.5 + average(2) * 2)]
        : [null, null, null]),
    ],
    type: head
      ? [
          +head.serif,
          +head.bold,
          ['left', 'center', 'right'].indexOf(head.align),
          pct(head.font / 140),
        ]
      : [null, null, null, null],
  }
}
// Even within one part, discard constants such as a user-mandated 3:4 canvas.
// Never interpret a missing attribute (e.g. absent text) as a vote against it.
function options(docs: Trio) {
  const rows = docs.map(summarize)
  for (const p of parts) {
    for (const i of range[p].keys()) {
      const values = rows.map((row) => row[p][i])
      if (values.includes(null) || new Set(values).size < 2)
        for (const row of rows) row[p][i] = null
    }
  }
  return rows
}
export function learnChoice(memory: Memory, docs: Trio, mix: Mix): Memory {
  if (!memory.enabled) return memory
  if (parts.some((p) => !sources.includes(mix[p]))) throw new Error('Invalid design source')
  const rows = options(docs)
  const selected = {
    images: rows[mix.images].images,
    layout: rows[mix.layout].layout,
    colors: rows[mix.colors].colors,
    type: rows[mix.type].type,
  }
  if (!validChoice(selected)) return memory
  return { ...memory, choices: [...memory.choices.slice(1 - limit), selected] }
}
export function forgetChoice(memory: Memory): Memory {
  return memory.choices.length ? { ...memory, choices: memory.choices.slice(0, -1) } : memory
}

function trait(part: Part, i: number, n: number, zh: boolean) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  if (part === 'layout')
    return i === 0
      ? [t('杂志排版', 'Editorial'), t('网格排版', 'Grid'), t('拼贴排版', 'Collage')][n]
      : ['4:3', '3:4', '1:1'][n]
  if (part === 'type') {
    if (i === 0) return n ? t('衬线标题', 'Serif title') : t('无衬线标题', 'Sans serif title')
    if (i === 1) return n ? t('粗体标题', 'Bold title') : t('常规字重', 'Regular weight')
    if (i === 2)
      return [t('左对齐', 'Left aligned'), t('居中对齐', 'Centered'), t('右对齐', 'Right aligned')][
        n
      ]
    return t('标题字号 ', 'Title size ') + Math.round(n * 1.4)
  }
  if (part === 'images') {
    const name = axes(zh)[i][Number(n >= 50)]
    if (Math.abs(n - 50) < 8) return t('选图风格', 'Image style')
    return t(name + '画面', name + ' images')
  }
  if (i === 0)
    return n > 72
      ? t('浅底色', 'Light background')
      : n < 48
        ? t('深底色', 'Dark background')
        : t('中等明度底色', 'Midtone background')
  if (i === 2)
    return n > 65
      ? t('浅色板', 'Light palette')
      : n < 46
        ? t('深色板', 'Dark palette')
        : t('中间调色板', 'Midtone palette')
  const tone =
    n >= 55
      ? i === 3
        ? t('偏红', 'Reddish')
        : t('偏暖', 'Warm')
      : n <= 45
        ? i === 3
          ? t('偏绿', 'Greenish')
          : t('偏冷', 'Cool')
        : t('中性', 'Neutral')
  return zh ? (i === 1 ? '底色' : '色板') + tone : tone + (i === 1 ? ' background' : ' palette')
}
type Hint = { recommended: Source | null; reason: string; traits: string[] }
export function preference(memory: Memory, docs: Trio, zh: boolean): Hint {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const empty = (reason: string): Hint => ({ recommended: null, reason, traits: [] })
  if (!memory.enabled) return empty(t('已暂停设计偏好学习。', 'Design learning is paused.'))
  if (!memory.choices.length)
    return empty(
      t('保存方案后，后续比较会参考你的选择。', 'Save a design to personalize future comparisons.'),
    )
  const rows = options(docs)
  const totals = [0, 0, 0]
  const traits: string[] = []
  const evidence: { gains: number[]; part: Part; i: number }[] = []
  for (const part of parts) {
    const partScores = [0, 0, 0]
    let count = 0,
      described = false,
      imageStrength = 0,
      imageTrait = ''
    for (const i of range[part].keys()) {
      const observed = memory.choices.map((c) => c[part][i]).filter((n): n is number => n !== null)
      if (!observed.length) continue
      const categorical = range[part][i] !== 100
      // Categorical frequency or continuous proximity to every observation.
      // Keep both ends of a divided preference rather than favoring its midpoint.
      const fit = (v: number) =>
        observed.reduce(
          (sum, n) => sum + (categorical ? Number(n === v) : Math.exp(-Math.abs(n - v) / 22)),
          0,
        ) / observed.length
      if (part === 'images') {
        // Describe the strongest sustained deviation rather than always
        // calling out saturation or labelling a nearly neutral average.
        const mean = observed.reduce((sum, x) => sum + x, 0) / observed.length
        const strength = (Math.abs(mean - 50) * observed.length) / memory.choices.length
        if (Math.abs(mean - 50) >= 8 && strength > imageStrength) {
          imageStrength = strength
          imageTrait = trait(part, i, mean, zh)
        }
      } else if (!described) {
        const unique = [...new Set(observed)].sort((a, b) => fit(b) - fit(a))
        if (unique.length === 1 || fit(unique[0]) - fit(unique[1]) > 0.001) {
          traits.push(trait(part, i, unique[0], zh))
          described = true
        }
      }
      if (rows[0][part][i] === null) continue
      const gains = rows.map((row) => fit(row[part][i] as number))
      // Reduce influence of fields seen on only a fraction of saved decisions.
      const weight = observed.length / memory.choices.length
      for (const k of sources) partScores[k] += gains[k] * weight
      evidence.push({ part, i, gains: gains.map((n) => n * weight) })
      count++
    }
    if (imageTrait) traits.push(imageTrait)
    // Equalize a visual group with many axes and one with only a few.
    if (count) for (const k of sources) totals[k] += partScores[k] / count
  }
  const [winner, next] = [...sources].sort((a, b) => totals[b] - totals[a])
  if (!evidence.length || totals[winner] - totals[next] < 0.035)
    return {
      recommended: null,
      reason: t('现有偏好不足以区分这三套方案。', 'No clear preference separates these options.'),
      traits,
    }
  const margin = (e: (typeof evidence)[number]) => e.gains[winner] - e.gains[next]
  const used = new Set<Part>(),
    best: string[] = []
  for (const e of evidence.sort((a, b) => margin(b) - margin(a))) {
    if (margin(e) <= 0 || used.has(e.part)) continue
    used.add(e.part)
    best.push(trait(e.part, e.i, rows[winner][e.part][e.i] as number, zh))
    if (best.length === 2) break
  }
  const reason = t(
    best.join('、') + '更接近你之前的选择。',
    'Closer to previous choices for ' + best.join(' and ').toLowerCase() + '.',
  )
  return { recommended: winner, reason, traits }
}
