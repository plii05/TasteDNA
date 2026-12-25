import { api } from './api'
import type { PersonalPhoto } from './photoTypes'
import { visualAxes } from './insightSignals'

export const visionLimit = 4
export const visionFields = [
  'composition',
  'color',
  'lighting',
  'material',
  'mood',
  'style',
] as const
export type VisionProvider = 'openai' | 'anthropic'
export type VisionGoal = 'overview' | 'photo' | 'design' | 'reference'
export type VisionImage = Record<(typeof visionFields)[number], string> & {
  number: number
  tags: string[]
  strengths: string
  suggestions: string
  preference: string
}
export type VisionUsage = {
  input_tokens: number | null
  output_tokens: number | null
  estimated_usd: number | null
}
export type VisionDaily = {
  calls: number
  failed: number
  cache_hits: number
  input_tokens: number
  output_tokens: number
  estimated_usd: number
  unknown_cost_calls: number
}
export type VisionReport = {
  schema: 'vision-1'
  provider: VisionProvider
  model: string
  cached: boolean
  report: { images: VisionImage[]; comparison: string }
  usage: VisionUsage
  daily: VisionDaily
}
export const providerName = (provider: VisionProvider) =>
  provider === 'openai' ? 'OpenAI' : 'Anthropic'

export function localVision(photo: PersonalPhoto) {
  return { axes: visualAxes([photo.visual]), palette: photo.visual.palette }
}

export function makeVisionSubmission(
  images: string[],
  goal: VisionGoal,
  zh: boolean,
  question: string,
  target: number[] | null,
  consent: boolean,
  cache: boolean,
  provider: VisionProvider,
) {
  if (
    !consent ||
    images.length < 1 ||
    images.length > visionLimit ||
    images.some(
      (image) => !image.startsWith('data:image/jpeg;base64,') || image.length > 1500000,
    ) ||
    question.length > 240 ||
    (target !== null &&
      (target.length !== 8 || target.some((v) => !Number.isFinite(v) || v < 0 || v > 1)))
  )
    throw Error('invalid')
  return {
    images,
    provider,
    language: zh ? 'zh' : 'en',
    goal,
    question: question.trim(),
    preference: target?.map((v) => Math.round(v * 1000) / 1000) ?? null,
    consent: true,
    cache,
  }
}

const obj = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x)
const str = (x: unknown, max: number, nonempty = false): x is string =>
  typeof x === 'string' && x.length <= max && (!nonempty || !!x.trim())
const num = (x: unknown, integer = false): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x >= 0 && (!integer || Number.isSafeInteger(x))

export function validateVision(
  value: unknown,
  count: number,
  provider: VisionProvider,
  personalized: boolean,
): VisionReport {
  if (
    !obj(value) ||
    value.schema !== 'vision-1' ||
    value.provider !== provider ||
    !str(value.model, 160, true) ||
    typeof value.cached !== 'boolean' ||
    !obj(value.report) ||
    !Array.isArray(value.report.images) ||
    value.report.images.length !== count ||
    !str(value.report.comparison, 2400) ||
    count > 1 !== !!value.report.comparison.trim() ||
    !obj(value.usage) ||
    !obj(value.daily)
  )
    throw Error('invalid_report')
  for (const [i, row] of value.report.images.entries()) {
    if (
      !obj(row) ||
      row.number !== i + 1 ||
      ![...visionFields, 'strengths', 'suggestions'].every((field) =>
        str(row[field], 1000, true),
      ) ||
      !str(row.preference, 1000) ||
      personalized !== !!row.preference.trim() ||
      !Array.isArray(row.tags) ||
      row.tags.length < 1 ||
      row.tags.length > 12 ||
      !row.tags.every((tag) => str(tag, 120, true))
    )
      throw Error('invalid_report')
  }
  for (const field of ['input_tokens', 'output_tokens', 'estimated_usd']) {
    if (value.usage[field] !== null && !num(value.usage[field], field !== 'estimated_usd'))
      throw Error('invalid_report')
  }
  for (const field of [
    'calls',
    'failed',
    'cache_hits',
    'input_tokens',
    'output_tokens',
    'estimated_usd',
    'unknown_cost_calls',
  ]) {
    if (!num(value.daily[field], field !== 'estimated_usd')) throw Error('invalid_report')
  }
  return value as unknown as VisionReport
}

async function jpeg(photo: PersonalPhoto, signal: AbortSignal) {
  signal.throwIfAborted()
  const img = new Image()
  img.src = photo.src
  await img.decode()
  signal.throwIfAborted()
  const scale = Math.min(1, 960 / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('canvas')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.82)
}

export async function requestVision(
  photos: PersonalPhoto[],
  goal: VisionGoal,
  zh: boolean,
  question: string,
  target: number[] | null,
  consent: boolean,
  cache: boolean,
  owner: string,
  provider: VisionProvider,
  signal: AbortSignal,
) {
  if (!owner || !consent || photos.length < 1 || photos.length > visionLimit) throw Error('invalid')
  const images = []
  for (const photo of photos) images.push(await jpeg(photo, signal))
  const data = makeVisionSubmission(images, goal, zh, question, target, consent, cache, provider)
  signal.throwIfAborted()
  const response = await api<unknown>('/vision', {
    method: 'POST',
    headers: { 'X-Profile-Owner': owner },
    body: JSON.stringify(data),
    signal,
  })
  return validateVision(response, photos.length, provider, target !== null)
}
