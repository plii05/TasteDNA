export type Paper = 'landscape' | 'portrait' | 'square'
export type Layout = 'editorial' | 'grid' | 'collage'
export const size = (p: Paper) =>
  p === 'landscape'
    ? { w: 1200, h: 900 }
    : p === 'portrait'
      ? { w: 900, h: 1200 }
      : { w: 1080, h: 1080 }
export type Rect = { x: number; y: number; w: number; h: number }
type Base = Rect & { key: string; locked: boolean }
export type Picture = Base & { kind: 'image'; id: string; zoom: number; fx: number; fy: number } // zoom 1..3, focus 0..1
export type Note = Base & {
  kind: 'text'
  text: string
  font: number
  serif: boolean
  bold: boolean
  align: 'left' | 'center' | 'right'
  color: string
}
export type Strip = Base & { kind: 'palette' }
export type Layer = Picture | Note | Strip
export type Mood = {
  swatches?: string[]
  title: string
  paper: Paper
  layout: Layout
  bg: string
  layers: Layer[]
}
