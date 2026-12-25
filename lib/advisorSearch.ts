import type { Art } from './engine'
import { path } from './gallery'
import { type Mode, type Visual } from './reference'
import galleryFeatures from './reference-index.json'
import { fuseVisual, type VisualMix, type VisualResults, type VisualSource } from './visualFusion'
import { visualIntent } from './visualIntent'
import { directionFor, refineText } from './refineText'

// Deliberately separate from account state. A trail lives only for the lifetime
// of the assistant and is never serialised into the profile or a share URL.
export type Frame = {
  method?: import('./hybrid').Method
  query: string
  axes: number[]
  source?: VisualSource
  mode: Mode
  mix: VisualMix
  personal: boolean
}
export type Context = {
  zh: boolean
  hidden: string[]
  muted: string[]
  positive: Art[]
  target: number[]
}
export function startFrame(query: string): Frame {
  return { query, axes: Array(8).fill(0), mode: 'balanced', mix: 50, personal: true }
}
export function galleryReference(photo: Art): VisualSource {
  return {
    example: photo,
    preview: path(photo),
    data: (galleryFeatures as Record<string, Visual>)[photo.id],
  }
}
export function searchFrame(frame: Frame, ctx: Context) {
  const intent = visualIntent({
    query: frame.query,
    method: frame.method,
    hidden: ctx.hidden,
    muted: ctx.muted,
    zh: ctx.zh,
  })
  return fuseVisual({ ...ctx, ...frame, intent })
}

export type Issue = 'unknown' | 'conflict' | 'long' | 'index' | 'reference' | 'unchanged' | 'limit'
export type Reply = { frame: Frame; issue?: Issue; unknown: string[] }
export function advise(frame: Frame, message: string, current: VisualResults, zh: boolean): Reply {
  const result = refineText(frame.query, message.trim(), zh)
  const { query, unknown, keep, index } = result
  const fail = (issue: Issue): Reply => ({ frame, issue, unknown })
  if (result.issue) return fail(result.issue)
  const axes = frame.axes.slice()
  // Changing direction starts a new scale, so one warm request after
  // three cool requests immediately favours warmer works.
  let capped = false
  for (const [key, value] of Object.entries(result.axes)) {
    const i = Number(key)
    if (!value || i < 0 || i >= axes.length) continue
    const step = Math.sign(value)
    if (axes[i] === step * 3) capped = true
    axes[i] = step * Math.min(3, Math.sign(axes[i]) === step ? 1 + Math.abs(axes[i]) : 1)
  }
  if (query !== frame.query) {
    const intent = visualIntent({ query, zh, hidden: [], muted: [] })
    for (const { id, negative } of intent.chips) {
      const direction = directionFor(id)
      if (!negative || !direction) continue
      const [i, sign] = direction
      if (Math.sign(axes[i]) === sign) axes[i] = 0
    }
  }
  let source = current.source
  let { mode, mix } = frame
  if (index !== undefined || keep) {
    if (index !== undefined) {
      const work = current.works[index - 1]
      if (!work) return fail('index')
      source = galleryReference(work)
    } else if (!source) {
      if (!current.works.length) return fail('reference')
      source = galleryReference(current.works[0])
    }
    mode = keep ?? 'balanced'
    mix = keep && keep !== 'balanced' ? 75 : 50
  }
  if (
    query === frame.query &&
    source === frame.source &&
    mode === frame.mode &&
    mix === frame.mix &&
    axes.every((n, i) => n === frame.axes[i])
  )
    return fail(capped ? 'limit' : 'unchanged')
  return { frame: { ...frame, query, axes, source, mode, mix }, unknown }
}

export type Turn = { frame: Frame; message: string; unknown: string[] }
export type Trail = { turns: Turn[]; cursor: number }
export function startTrail(frame: Frame): Trail {
  return { turns: [{ frame, message: '', unknown: [] }], cursor: 0 }
}
// Preserve the initial search plus the latest twelve refinements. Changing
// a direction after undo drops only the abandoned branch.
export function appendTurn(trail: Trail, turn: Turn): Trail {
  const turns = [trail.turns[0], ...trail.turns.slice(1, trail.cursor + 1).slice(-11), turn]
  return { turns, cursor: turns.length - 1 }
}
export function jump(trail: Trail, cursor: number): Trail {
  return Number.isInteger(cursor) && cursor >= 0 && cursor < trail.turns.length
    ? { ...trail, cursor }
    : trail
}
