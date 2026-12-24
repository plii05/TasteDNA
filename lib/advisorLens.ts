import { measure, side } from './reference'
import type { PersonalPhoto } from './photoTypes'
import type { Advice, Goal } from './advisor'
import { axisNames } from './photoInsights'
import { api } from './api'

export const goals: Goal[] = ['balance', 'light', 'color', 'frame']
export function focusName(goal: Goal, zh: boolean) {
  return (zh ? ['综合', '光影', '色彩', '构图'] : ['Overview', 'Light', 'Color', 'Framing'])[
    goals.indexOf(goal)
  ]
}
export const formats = ['1:1', '4:5', '3:2', '16:9'] as const
export type Format = (typeof formats)[number]
export function cropArea(w: number, h: number, format: Format, position: number) {
  const [a, b] = format.split(':').map(Number)
  const width = Math.max(1, Math.min(w, Math.round((h * a) / b)))
  const height = Math.max(1, Math.min(h, Math.round((w * b) / a)))
  const fraction = Math.max(0, Math.min(100, position)) / 100
  return {
    x: Math.round((w - width) * fraction),
    y: Math.round((h - height) * fraction),
    width,
    height,
  }
}

async function raster(photo: PersonalPhoto, max: number, area?: ReturnType<typeof cropArea>) {
  const img = new Image()
  img.src = photo.src
  await img.decode()
  const { x, y, width, height } = area ?? { x: 0, y: 0, width: photo.w, height: photo.h }
  const scale = Math.min(1, max / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const c = canvas.getContext('2d')
  if (!c) throw Error('canvas')
  c.fillStyle = '#fff'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.drawImage(img, x, y, width, height, 0, 0, canvas.width, canvas.height)
  return canvas
}

export async function cropPhoto(
  photo: PersonalPhoto,
  format: Format,
  position: number,
): Promise<PersonalPhoto> {
  const canvas = await raster(photo, 1440, cropArea(photo.w, photo.h, format, position))
  const src = canvas.toDataURL('image/jpeg', 0.93)
  if (!src.startsWith('data:image/jpeg;')) throw Error('encode')
  const preview = document.createElement('canvas')
  preview.width = preview.height = side
  const small = preview.getContext('2d')
  if (!small) throw Error('canvas')
  small.drawImage(canvas, 0, 0, side, side)
  const visual = measure(small.getImageData(0, 0, side, side).data)
  return { ...photo, src, w: canvas.width, h: canvas.height, visual }
}

// The optional remote request gets only the measurements listed on its consent form.
// It never takes an entire Advice (history, personal evidence) as request data.
export function measurementSummary(values: number[], zh: boolean) {
  return (
    (zh ? '馆藏百分位 · ' : 'Collection percentiles · ') +
    axisNames(zh)
      .map((name, i) => name + ' ' + values[i])
      .join(' / ')
  )
}
export async function requestCritique(
  photo: PersonalPhoto,
  values: Advice['values'],
  goal: Goal,
  zh: boolean,
  owner: string,
  question: string,
  signal: AbortSignal,
  consent: boolean,
) {
  if (!consent || !owner || signal.aborted || question.length > 240) throw Error('invalid')
  const canvas = await raster(photo, 960)
  const image = canvas.toDataURL('image/jpeg', 0.82)
  if (!image.startsWith('data:image/jpeg;') || image.length > 1500000 || signal.aborted)
    throw Error('encode')
  const result = await api<{ critique: string }>('/advisor', {
    method: 'POST',
    headers: { 'X-Profile-Owner': owner },
    body: JSON.stringify({
      image,
      language: zh ? 'zh' : 'en',
      goal,
      question: question.trim(),
      context: measurementSummary(values, zh),
      consent: true,
    }),
    signal,
  })
  if (!result.critique?.trim()) throw Error('empty')
  return result.critique.trim()
}
