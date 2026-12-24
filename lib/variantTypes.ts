import type { Mood } from './moodTypes'
import type { DesignInput } from './designTypes'
export const parts = ['images', 'layout', 'colors', 'type'] as const
export type Part = (typeof parts)[number]
export type Source = 0 | 1 | 2
export type Mix = Record<Part, Source>
export type Trio = [Mood, Mood, Mood]
export type Variations = {
  docs: Trio
  query: string
  tags: string[]
  warnings: string[]
  personal: boolean
  available: number
}
export type VariantResult = { value: Variations; error?: never } | { error: string; value?: never }
export type VariantInput = DesignInput & {
  brief: string
  round: number
  base?: Mood
  pinned?: string[]
}
export const singleMix = (n: Source): Mix => ({ images: n, layout: n, colors: n, type: n })
export const sources: Source[] = [0, 1, 2]
