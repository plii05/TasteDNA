import type { Layout, Paper, Mood } from './moodTypes'
import type { Art } from './engine'
export type ColorMood = 'warm' | 'cool' | 'light' | 'dark' | 'muted' | 'vivid' | 'auto'
export type DesignCommand = {
  // image-search words only, excluding design actions and boilerplate
  query: string
  layout?: Layout
  paper?: Paper
  bg?: string // literal 6-digit #hex
  tone?: ColorMood
  autoTitle?: boolean
  title?: string // empty means remove
  subtitle?: string
  strip?: boolean
  count?: number // desired total, 1-12
  swap?: number // 1-based index
  keep?: number[] // 1-based ids to keep
  reroll?: boolean
  preserve?: boolean // no change of pictures
  reflow?: boolean
  undo?: boolean
  redo?: boolean
  reset?: boolean
  issue?: string // localized
}
export type DesignInput = {
  pool: Art[] // already eligible, never leak works outside list
  zh: boolean
  target?: number[] // profile or undefined
  positive: Art[]
}
export type FindDesign = {
  query: string
  count: number
  skip: string[]
  reference: Art[]
  tone?: ColorMood
  variant: number
}
export type DesignMatch = {
  works: Art[]
  tags: string[]
  unknown: string[]
  personal: boolean
  available: number
  reason: string
}
export type Proposal = {
  doc: Mood
  query: string
  tags: string[]
  note: string
  variant: number
  tone?: ColorMood
  personal: boolean
}
