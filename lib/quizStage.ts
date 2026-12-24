// Translation is in CSS pixels. Storing it as a fraction of the photo keeps a
// crop centered on the same detail when switching between single and split view.
export type Point = { x: number; y: number }
export type Size = { w: number; h: number }
export type Frame = Point & Size
export const center = { x: 0, y: 0 }
export const maxZoom = 4
export function zoomScale(value: number) {
  return Math.min(maxZoom, Math.max(1, value))
}
function crop(position: number, photo: number, viewport: number) {
  const limit = Math.max(0, (photo - viewport) / 2)
  if (limit < 1e-8) return 0
  return Math.min(limit, Math.max(-limit, position))
}

/** Use the same contain fit as CSS before zooming, including the letterbox. */
export function photoFrame(photo: Size, box: Size, zoom: number, fraction: Point): Frame {
  const scale = Math.min(box.w / photo.w, box.h / photo.h) * zoomScale(zoom)
  const w = scale * photo.w
  const h = scale * photo.h
  return { w, h, x: crop(fraction.x * w, w, box.w), y: crop(fraction.y * h, h, box.h) }
}

export function gesture(points: Point[]) {
  const [a, b] = points
  if (!b) return { ...a, distance: 0 }
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.hypot(a.x - b.x, a.y - b.y),
  }
}

// Keep the same point on the photo beneath the gesture midpoint while pinching.
// A single pointer translates without changing magnification.
export function movePhoto(
  frame: Frame,
  box: Size,
  scale: number,
  from: ReturnType<typeof gesture>,
  to: ReturnType<typeof gesture>,
) {
  const next = zoomScale(from.distance ? (scale * to.distance) / from.distance : scale)
  const ratio = next / scale
  const offset = (position: number, size: number, limit: number, start: number, end: number) => {
    const extent = size * ratio
    return extent > 0 ? crop(end + (position - start) * ratio, extent, limit) / extent : 0
  }
  return {
    scale: next,
    fraction: {
      x: offset(frame.x, frame.w, box.w, from.x, to.x),
      y: offset(frame.y, frame.h, box.h, from.y, to.y),
    },
  }
}

export function swipeChoice(from: Point, to: Point) {
  if (Math.abs(to.x - from.x) <= Math.max(55, 1.4 * Math.abs(to.y - from.y))) return null
  return to.x < from.x ? 'a' : 'b'
}
