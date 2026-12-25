import { api } from './api'
import type { Art } from './engine'
import { byId } from './gallery'

export const themes = ['light', 'forms', 'quiet'] as const
export type Theme = (typeof themes)[number]
export const prompts = {
  light: [
    '追光',
    'Chasing light',
    '找三束不同的光，让画面从清晨走向黄昏。',
    'Choose three kinds of light, from dawn to dusk.',
  ],
  forms: [
    '形状回声',
    'Echoes of form',
    '让同一个形状在建筑、绘画和日常里重现。',
    'Find one shape in buildings, paintings and everyday life.',
  ],
  quiet: [
    '安静的角落',
    'Quiet corners',
    '留出一些空白，用三到六张图讲一个安静的故事。',
    'Tell a quiet story in three to six images with room to breathe.',
  ],
}
export type Member = { handle: string; alias: string; bio: string; traits: number[] | null }
export type Me = Member & { visible: boolean; revision: number }
export type Room = {
  author: string
  alias: string
  id: string
  title: string
  theme: Theme
  picks: string[]
  changed: number
  visible: boolean
  revision: number
  editable: boolean
  editors: Pick<Member, 'handle' | 'alias'>[]
  notes: { id: string; author: string; alias: string; body: string }[]
}
export type CommunityData = { me: Me | null; people: Member[]; rooms: Room[]; blocked: string[] }
type Change = { revision: number; room: string }
export type Moderation = { kind: 'profile' | 'room' | 'note'; target: string }
export type Action =
  | {
      action: 'profile'
      alias: string
      bio: string
      visible: boolean
      traits: number[] | null
      revision: number
    }
  | { action: 'create'; theme: Theme; title: string; picks: string[]; visible: boolean }
  | ({ action: 'edit'; picks: string[] } & Change)
  | ({ action: 'visibility'; visible: boolean } & Change)
  | ({ action: 'editor'; member: string; add: boolean } & Change)
  | ({ action: 'delete' } & Change)
  | { action: 'comment'; body: string; room: string }
  | { action: 'remove'; note: string }
  | { action: 'block'; member: string; add: boolean }
  | ({ action: 'report'; reason: 'spam' | 'abuse' | 'rights' | 'other' } & Moderation)
export function validPicks(ids: string[], allowed?: Set<string>) {
  return (
    Array.isArray(ids) &&
    ids.length >= 3 &&
    ids.length <= 6 &&
    new Set(ids).size === ids.length &&
    ids.every(
      (id) => typeof id === 'string' && Object.hasOwn(byId, id) && (!allowed || allowed.has(id)),
    )
  )
}
export function inviteCode(theme: Theme, ids: string[]) {
  if (!themes.includes(theme) || !validPicks(ids)) return ''
  return ['TD48', theme, ...ids].join(':')
}
export function openInvite(value: string, allowed: Set<string>) {
  if (value.length > 256) return null
  const [tag, name, ...ids] = value.trim().split(':')
  const theme = themes.find((x) => x === name)
  return tag === 'TD48' && theme && validPicks(ids, allowed) ? { theme, ids } : null
}
export function deck(pool: Art[], theme: Theme, round: number) {
  const score = (a: Art) =>
    theme === 'light'
      ? a.v[2] * 0.7 + a.v[1] * 0.3
      : theme === 'forms'
        ? (a.cat === 'architecture' || a.cat === 'design' ? 0.45 : 0) + a.v[4] * 0.55
        : 1 - (a.v[7] + a.v[3]) / 2
  const ranked = pool.slice().sort((a, b) => score(b) - score(a))
  const index = (round * 12) % Math.max(1, ranked.length)
  return [...ranked.slice(index), ...ranked.slice(0, index)].slice(0, 12)
}
export function sharedTraits(target?: number[]) {
  return target?.length === 8 && target.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
    ? target.map((v) => Math.round(v * 30))
    : null
}
export function unpack(member: Member) {
  const t = member.traits
  return Array.isArray(t) &&
    t.length === 8 &&
    t.every((x) => Number.isInteger(x) && x >= 0 && x <= 30)
    ? t.map((x) => x / 30)
    : undefined
}
export async function communityRequest(owner: string, action?: Action) {
  if (!owner) throw Error('login')
  const data = await api<CommunityData>('/community', {
    headers: { 'X-Profile-Owner': owner },
    ...(action ? { method: 'POST', body: JSON.stringify(action) } : {}),
  })
  if (
    !data ||
    !Array.isArray(data.rooms) ||
    !Array.isArray(data.people) ||
    !Array.isArray(data.blocked) ||
    data.rooms.some(
      (r) =>
        !themes.includes(r.theme) ||
        !validPicks(r.picks) ||
        !Array.isArray(r.notes) ||
        !Array.isArray(r.editors),
    )
  )
    throw Error('response')
  return data
}
