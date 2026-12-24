import { briefSearch } from './briefSearch'
import { match, type Art } from './engine'
import { byId, all, vectors, tags, label } from './gallery'
import { eligible } from './recipes'
import { readFolio, type Folio } from './folio'

export type StoryInput = { hidden: string[]; muted: string[]; positive: Art[]; target: number[] }
export const lengths = [6, 9, 12, 18] as const
export type Length = (typeof lengths)[number]
export const arcs = {
  daylight: {
    axis: 2,
    label: ['由暗入明', 'Light rising'],
    title: ['光走过的地方', 'Where light travels'],
    metric: ['亮度', 'Brightness'],
    points: [0.16, 0.5, 0.85],
    path: ['从阴影走向明亮处', 'From shadow into light'],
  },
  warmth: {
    axis: 1,
    label: ['由冷转暖', 'Cool to warm'],
    title: ['颜色的温度', 'The warmth of color'],
    metric: ['暖调', 'Warmth'],
    points: [0.14, 0.5, 0.86],
    path: ['从冷色调走进暖色调', 'From cool tones into warmth'],
  },
  pulse: {
    axis: 7,
    label: ['动静起伏', 'Quiet, rush, quiet'],
    title: ['静处有回声', 'Echoes in stillness'],
    metric: ['动感', 'Energy'],
    points: [0.22, 0.8, 0.26],
    path: ['从平静进入高潮，再回到平静', 'A quiet start, a surge and a pause'],
  },
} as const
export type Arc = keyof typeof arcs
export const arcKeys = Object.keys(arcs) as Arc[]
export type Story = {
  ids: string[]
  locks: string[]
  length: Length
  arc: Arc
  query: string
  source: 'guest' | 'personal' | 'incoming' | 'manual' | 'brief'
}
const visible = (ids: string[], allowed: Set<string>) =>
  [...new Set(ids)].filter((id) => allowed.has(id))
export function storyPool(input: StoryInput, query: string, zh: boolean) {
  if (!query.trim())
    return { works: eligible(all, input.hidden, input.muted), unknown: [], chips: [] }
  return briefSearch({ ...input, query, zh, personal: false })
}
// Partition before scoring so oversubscribed or very short searches have no
// blank chapters. The same boundaries drive the editor, preview and export.
export function cut(n: number) {
  const count = Math.min(3, n)
  return Array.from({ length: count }, (_, i) => ({
    start: Math.ceil((i * n) / count),
    end: Math.ceil(((i + 1) * n) / count),
    stage: count === 2 ? 2 * i : i,
  }))
}
export function sanitizeStory(input: StoryInput, story: Story): Story {
  const allowed = new Set(eligible(all, input.hidden, input.muted).map((a) => a.id))
  const ids = visible(story.ids, allowed).slice(0, 18)
  return { ...story, ids, locks: ids.filter((id) => story.locks.includes(id)) }
}
// A new selection places one seed at the opening, spreading the others
// across the story in user order. Resizing preserves position proportionally.
function pinSlots(size: number, ids: string[], before: string[]) {
  const original = ids.every((id) => before.includes(id)) ? before : ids
  const slots = Array<string>(size).fill('')
  let floor = 0
  ids.forEach((id, i) => {
    const slot = Math.max(
      floor,
      Math.min(
        size - (ids.length - i),
        Math.floor((original.indexOf(id) * size) / original.length),
      ),
    )
    slots[slot] = id
    floor = slot + 1
  })
  return slots
}
function affinity(anchors: string[]) {
  if (!anchors.length) return () => 0
  const center = new Float64Array(vectors[anchors[0]].length)
  for (const id of anchors) {
    const vec = vectors[id]
    for (let i = 0; i < vec.length; i++) center[i] += vec[i] / anchors.length
  }
  return (a: Art) => {
    const vec = vectors[a.id]
    let total = 0
    for (let i = 0; i < vec.length; i++) total += vec[i] * center[i]
    return total
  }
}
// Arc fit, seed coherence, profile and request rank guide the sequence.
// Avoid a run of one subject area. Give adjacent works a visual connection
// across the remaining seven axes, including across chapter boundaries.
function scorer(input: StoryInput, pool: Art[], story: Story) {
  const { axis, points } = arcs[story.arc]
  const taste =
    eligible(input.positive, input.hidden, input.muted).length > 0 &&
    input.target.length === 8 &&
    input.target.every(Number.isFinite)
  const similarity = affinity(story.locks)
  const ranked = pool.map((a, i) => ({
    a,
    base:
      similarity(a) * 0.7 +
      (taste ? match(a, input.target) * 0.003 : 0) +
      (story.query ? 0.19 * (1 - i / pool.length) : 0),
  }))
  return (slots: string[], pos: number) => {
    const used = new Set(slots)
    const { start, end, stage } = cut(slots.length).find(
      (section) => pos >= section.start && pos < section.end,
    )!
    const set = slots
      .slice(start, end)
      .filter(Boolean)
      .map((id) => byId[id])
    const before = slots[pos - 1],
      after = slots[pos + 1]
    const nearby = [before, after].filter(Boolean).map((id) => byId[id])
    const goal =
      points[stage] +
      ((pos - start + 0.5) / (end - start) - 0.5) *
        (story.arc === 'pulse' && stage === 2 ? -0.18 : 0.18)
    return ranked
      .filter(({ a }) => !used.has(a.id))
      .map(({ a, base }) => {
        let score = base - 1.6 * Math.abs(a.v[axis] - goal)
        for (const work of set) if (a.cat === work.cat) score -= 0.095
        for (const other of nearby) {
          if (other.cat === a.cat) score -= 0.13
          for (let i = 0; i < 8; i++) if (i !== axis) score -= 0.055 * Math.abs(a.v[i] - other.v[i])
        }
        return { a, score }
      })
      .sort((x, y) => y.score - x.score)
      .map((row) => row.a.id)
  }
}
export function arrange(input: StoryInput, raw: Story, reroll = false): Story {
  const story = sanitizeStory(input, raw)
  const pool = storyPool(input, story.query, true).works
  const n = Math.min(
    new Set([...story.locks, ...pool.map((a) => a.id)]).size,
    Math.max(story.length, story.locks.length),
  )
  const slots = pinSlots(n, story.locks, story.ids)
  const rank = scorer(input, pool, story)
  const avoid = new Set(reroll ? story.ids : [])
  for (let pos = 0; pos < n; pos++) {
    if (slots[pos]) continue
    const choices = rank(slots, pos)
    slots[pos] =
      choices.find((id) => !avoid.has(id)) ??
      choices.find((id) => id !== story.ids[pos]) ??
      choices[0]
  }
  return { ...story, ids: slots }
}
export function startStory(input: StoryInput, seeds: string[]): Story {
  const allowed = new Set(eligible(all, input.hidden, input.muted).map((a) => a.id))
  const incoming = visible(seeds, allowed).slice(0, 18)
  const personal = visible(
    input.positive.map((a) => a.id),
    allowed,
  )
  const source = incoming.length ? 'incoming' : personal.length ? 'personal' : 'guest'
  const locks = incoming.length
    ? incoming
    : source === 'guest'
      ? visible(['n61018', 'r135185', 'n61023'], allowed)
      : personal.slice(0, 1)
  const length = lengths.find((n) => n >= Math.max(9, locks.length)) ?? 18
  const story = arrange(input, { ids: locks, locks, source, length, query: '', arc: 'daylight' })
  // Examples and inferred picks can be replaced immediately.
  return source === 'guest' || source === 'personal' ? { ...story, locks: [] } : story
}
export function alternatives(input: StoryInput, raw: Story, id: string) {
  const story = sanitizeStory(input, raw)
  const pos = story.ids.indexOf(id)
  if (pos < 0 || story.locks.includes(id)) return []
  const pool = storyPool(input, story.query, true).works
  return scorer(input, pool, story)(story.ids, pos).slice(0, 6)
}
export function chapterData(story: Story, zh: boolean) {
  const { axis } = arcs[story.arc]
  const names = zh ? ['序曲', '转场', '尾声'] : ['Prelude', 'Turn', 'Coda']
  const chapters = cut(story.ids.length).map(({ start, end, stage }) => {
    const ids = story.ids.slice(start, end)
    const mean = ids.reduce((sum, id) => sum + byId[id].v[axis], 0) / ids.length
    const counts = new Map<string, number>()
    for (const id of ids)
      for (const tag of tags(byId[id])) counts.set(tag, (counts.get(tag) || 0) + 1)
    const [tag, total] = [...counts].sort((a, b) => b[1] - a[1])[0]
    const key = label(tag, zh)
    return { ids, mean: Math.round(mean * 100), title: names[stage] + ' · ' + key, total, key }
  })
  return chapters.map((chapter, i) => {
    const { mean, total, key } = chapter
    const metric = arcs[story.arc].metric[zh ? 0 : 1]
    const delta = i ? mean - chapters[i - 1].mean : 0
    const movement = zh
      ? i === 0
        ? '以' + key + '开场'
        : delta === 0
          ? metric + '与上章持平'
          : metric + '比上章' + (delta > 0 ? '高 ' : '低 ') + Math.abs(delta) + ' 点'
      : i === 0
        ? 'Open with ' + key.toLowerCase()
        : delta === 0
          ? metric + ' holds steady'
          : metric + (delta > 0 ? ' rises ' : ' falls ') + Math.abs(delta) + ' points'
    const why = zh
      ? total > 1
        ? total + ' 张呼应「' + key + '」'
        : '首张标签为「' + key + '」'
      : total > 1
        ? total + ' works share the ' + key.toLowerCase() + ' tag'
        : 'The opener carries the ' + key.toLowerCase() + ' tag'
    const note =
      i === 0
        ? zh
          ? why + '，' + metric + '均值 ' + mean + '。'
          : why + '. Mean ' + metric.toLowerCase() + ' ' + mean + '.'
        : zh
          ? movement + '，' + why + '。'
          : movement + '. ' + why + '.'
    return { ...chapter, note }
  })
}
export function storyFolio(input: StoryInput, raw: Story, zh: boolean): Folio | null {
  const story = sanitizeStory(input, raw)
  if (!story.ids.length) return null
  return readFolio({
    title: arcs[story.arc].title[zh ? 0 : 1],
    layout: 'story',
    paper: story.arc === 'warmth' ? 'sand' : story.arc === 'pulse' ? 'ink' : 'white',
    name: '',
    bio: '',
    sections: chapterData(story, zh).map(({ ids, title }) => ({ ids, title })),
  })
}
