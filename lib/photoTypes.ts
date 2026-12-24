import type { Folio } from './folio'
import type { StyleRecord } from './styleArchive'
import type { Visual } from './reference'

// Personal photos stay in a dedicated browser database, outside the shareable profile.
export type PersonalPhoto = {
  id: string
  at: number
  w: number
  h: number
  src: string
  visual: Visual
  label: string
  favorite: boolean
  album: string
}
export type LocalShow = { id: string; at: number; value: Folio }
export type ShelfData = { photos: PersonalPhoto[]; shows: LocalShow[]; styles?: StyleRecord[] }
