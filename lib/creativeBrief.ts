import index from './reference-index.json'
import { api } from './api'
import type { VisionProvider } from './vision'
import { templates, makeDesign, type Template } from './creativeTemplates'
import { byId, workTitle, extension } from './studioGallery'
import { visualIntent } from './visualIntent'
import type { Art } from './engine'
import { readable } from './brandEngine'
import { parseMood } from './moodProject'
import type { Mood } from './moodTypes'

export type Format = Template['kind']
export type Direction = {
  layout: number
  title: string
  subtitle: string
  paper: string
  accent: string
  focus_x: number
  focus_y: number
  zoom: number
  serif: boolean
  center: boolean
}
export type Draft = { plan: Direction; ids: string[]; format: Format }
export const layouts = (format: Format) => templates.filter((t) => t.kind === format)
export const blankBrief = (zh: boolean) => (zh ? '蓝色海边，不要人物' : 'Blue coast without people')

export function matchesForBrief(brief: string, pool: Art[], zh: boolean, profile?: number[]) {
  const allowed = new Set(pool.map((a) => a.id))
  const intent = visualIntent({ query: brief, hidden: [], muted: [], zh })
  const items = intent.chips.length
    ? intent.items.filter((a) => allowed.has(a.id)).slice(0, 36)
    : []
  const affinity = (a: Art) =>
    profile ? 1 - Math.sqrt(a.v.reduce((s, x, j) => s + (x - profile[j]) ** 2, 0) / 8) : 0
  if (profile?.length === 8 && profile.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) {
    const ranked = items.map((a, i) => ({ a, score: affinity(a) * 28 - i }))
    items.splice(0, items.length, ...ranked.sort((a, b) => b.score - a.score).map((r) => r.a))
  }
  return {
    items,
    unknown: intent.unknown,
    terms: intent.chips.filter((c) => !c.negative).map((c) => c.label),
  }
}
const trim = (v: string, n: number) =>
  v
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, n)
    .replace(/[\uD800-\uDBFF]$/, '')
function tint(hex: string, amount: number) {
  const colors = hex.slice(1).match(/../g)!
  return (
    '#' +
    colors
      .map((x) =>
        Math.round(parseInt(x, 16) * (1 - Math.abs(amount)) + Math.max(0, amount) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
// The renderer interprets focus as a fraction of available crop travel.
// Favor contrast on the measured 4 x 4 grid without claiming subject detection.
export function autoFocus(art: Art) {
  const cells = extension(art.id)?.layout ?? index[art.id as keyof typeof index].layout
  let sum = 0.08,
    x = 0.04,
    y = 0.04
  cells.forEach((v, i) => {
    const w = v * v
    sum += w
    x += w * (((i % 4) + 0.5) / 4)
    y += w * ((Math.floor(i / 4) + 0.5) / 4)
  })
  const pct = (n: number) => Math.max(20, Math.min(80, Math.round((n / sum) * 100)))
  return { focus_x: pct(x), focus_y: pct(y) }
}
const themes: [RegExp, string[], string[]][] = [
  [
    /海边|海岸|沙滩|海洋|coast|beach|sea\b/i,
    ['听潮', '岸线之外', '潮水退去以后'],
    ['At the Waterline', 'Beyond the Shore', 'After the Tide'],
  ],
  [
    /森林|树林|forest|woods/i,
    ['林间来信', '树影深处', '绿意有声'],
    ['Letters from the Woods', 'Under the Canopy', 'A Quiet Green'],
  ],
  [
    /咖啡|咖啡店|café|coffee|cafe/i,
    ['慢一杯', '烘焙时刻', '咖啡与片刻'],
    ['A Slow Cup', 'Roast Notes', 'Room for Coffee'],
  ],
  [
    /雨天|夜景|霓虹|night|rain|neon/i,
    ['街灯初上', '夜行笔记', '城市余光'],
    ['After Dark', 'Night Notes', 'City Glow'],
  ],
  [
    /花卉|花朵|花园|flower|garden/i,
    ['花期', '花间手记', '一瓣春天'],
    ['In Bloom', 'Garden Notes', 'A Single Petal'],
  ],
]
export function localPlans(zh: boolean, subject: string, items: Art[]): Direction[] {
  if (!items.length) return []
  const topic = trim(subject, 20) || trim(workTitle(items[0], zh), 20)
  const theme = themes.find(([pattern]) => pattern.test(subject))
  const titles = theme
    ? theme[zh ? 1 : 2]
    : zh
      ? [topic, topic + ' · 切片', '慢看' + topic]
      : [topic, topic + ' in detail', 'A study of ' + topic]
  return titles.map((title, i) => {
    const art = items[i % items.length],
      accent = art.palette[0]
    const caption = trim(workTitle(art, zh), 62)
    const lines = zh
      ? [
          caption + '，从光线开始。',
          '靠近一点，看见「' + caption + '」的细节。',
          '把视线停在「' + caption + '」。',
        ]
      : [caption + ' in the light', 'A closer look at ' + caption, 'Pause here · ' + caption]
    return {
      layout: i + 1,
      title: trim(title, 36),
      subtitle: trim(lines[i], 100),
      paper: tint(accent, [0.92, -0.73, 0.68][i]),
      accent: art.palette[1] ?? accent,
      ...autoFocus(art),
      zoom: [100, 116, 105][i],
      serif: i !== 1,
      center: i === 2,
    }
  })
}
export function drafts(plans: Direction[], items: Art[], format: Format): Draft[] {
  const ids = [...new Set(items.filter((a) => Object.hasOwn(byId, a.id)).map((a) => a.id))]
  if (!ids.length) return []
  return plans.map((plan, i) => {
    const offset = i % ids.length
    return { plan, format, ids: [...ids.slice(offset), ...ids.slice(0, offset)].slice(0, 4) }
  })
}
export function canvas(draft: Draft, zh: boolean): Mood {
  const { plan: p, ids, format } = draft
  const template = layouts(format)[p.layout - 1]
  if (!template || !ids.length || !Object.hasOwn(byId, ids[0])) throw Error('Invalid draft')
  const art = byId[ids[0]]
  const doc = makeDesign(template, {
    ids,
    zh,
    title: p.title.trim() || '—',
    subtitle: p.subtitle,
    kit: {
      name: 'Studio',
      colors: [
        p.paper,
        readable('#20211f', p.paper),
        p.accent,
        art.palette[0],
        art.palette[2] ?? art.palette[0],
      ],
      face: p.serif ? 'editorial' : 'sans',
      align: p.center ? 'center' : 'left',
      space: 'regular',
      composition: 'frame',
    },
  })
  const result = parseMood({
    ...doc,
    layers: doc.layers.map((l) =>
      l.key === 'img-0'
        ? { ...l, fx: p.focus_x / 100, fy: p.focus_y / 100, zoom: p.zoom / 100 }
        : l,
    ),
  })
  if (!result) throw Error('Invalid layers')
  return result
}
export function validateDirections(raw: unknown, provider: VisionProvider): Direction[] {
  const result = raw as { schema: string; provider: string; plans: Direction[] }
  if (
    result?.schema !== 'design-1' ||
    result.provider !== provider ||
    !Array.isArray(result.plans) ||
    result.plans.length !== 3
  )
    throw Error('Invalid proposal')
  const number = (x: number, min: number, max: number) =>
    Number.isInteger(x) && x >= min && x <= max
  const color = (s: string) => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s)
  const copy = (s: string, n: number) => typeof s === 'string' && !!s.trim() && s.length <= n
  const seen = new Set<number>()
  return result.plans.map((p) => {
    if (
      !p ||
      !number(p.layout, 1, 3) ||
      seen.has(p.layout) ||
      !color(p.paper) ||
      !color(p.accent) ||
      !number(p.focus_x, 0, 100) ||
      !number(p.focus_y, 0, 100) ||
      !number(p.zoom, 100, 170) ||
      !copy(p.title, 36) ||
      !copy(p.subtitle, 100) ||
      typeof p.serif !== 'boolean' ||
      typeof p.center !== 'boolean'
    )
      throw Error('Invalid proposal')
    seen.add(p.layout)
    const { layout, title, subtitle, paper, accent, focus_x, focus_y, zoom, center, serif } = p
    return { layout, title, subtitle, paper, accent, focus_x, focus_y, zoom, center, serif }
  })
}

export async function requestPlans(
  brief: string,
  format: Format,
  zh: boolean,
  provider: VisionProvider,
  owner: string,
  consent: boolean,
  signal: AbortSignal,
) {
  if (!consent || !owner || !brief.trim() || brief.length > 240) throw Error('Invalid brief')
  const data = await api<unknown>('/design-plans', {
    method: 'POST',
    headers: { 'X-Profile-Owner': owner },
    body: JSON.stringify({
      brief: brief.trim(),
      language: zh ? 'zh' : 'en',
      format,
      provider,
      consent,
    }),
    signal,
  })
  return validateDirections(data, provider)
}
