export const faces = ['editorial', 'sans', 'book'] as const
export const compositions = ['split', 'frame', 'gallery'] as const
export const spaces = ['compact', 'regular', 'airy'] as const
export const scenes = ['wallpaper', 'social', 'poster', 'portfolio'] as const
export type Scene = (typeof scenes)[number]
export type BrandColors = [string, string, string, string, string] // paper, ink, primary, secondary, accent
export type Kit = {
  name: string
  colors: BrandColors
  face: (typeof faces)[number]
  composition: (typeof compositions)[number]
  space: (typeof spaces)[number]
  align: 'left' | 'center'
}
export type Caption = { title: string; subtitle: string; author: string }
export type Focus = { x: number; y: number; zoom: number } // x and y from 0 through 100, zoom from 1 through 2.5
export const center: Focus = { x: 50, y: 50, zoom: 1 }
export type BrandArt = {
  kit: Kit
  copy: Caption
  scene: Scene
  ids: string[]
  focus: Focus
  zh: boolean
}
export const dimensions: Record<Scene, [number, number]> = {
  wallpaper: [1440, 3120],
  social: [1920, 1080],
  poster: [2160, 2880],
  portfolio: [2400, 1800],
}
export const titleSerif = (kit: Kit) => kit.face !== 'sans'
export const bodySerif = (kit: Kit) => kit.face === 'book'
export const serifStack = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
export const sansStack = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC",sans-serif'
export const titleFont = (kit: Kit) => (titleSerif(kit) ? serifStack : sansStack)
export const bodyFont = (kit: Kit) => (bodySerif(kit) ? serifStack : sansStack)
export const margin = (kit: Kit) => ({ compact: 5, regular: 8, airy: 11 })[kit.space] // percent of shorter edge
