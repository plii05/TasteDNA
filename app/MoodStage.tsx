'use client'
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { byId, workTitle } from '../lib/studioGallery'
import { drawBoard } from '../lib/moodRender'
import { bounds, withLayer } from '../lib/moodProject'
import { size, type Mood, type Layer, type Paper, type Rect } from '../lib/moodTypes'
import './moodStage.css'

type Props = {
  zh: boolean
  doc: Mood
  colors: string[]
  images: Map<string, HTMLImageElement>
  selected: string
  select: (key: string) => void
  commit: (doc: Mood, group?: string) => void
  editText: (key: string) => void
  remove: () => void
}
const corners = ['nw', 'ne', 'se', 'sw'] as const
type Action = (typeof corners)[number] | 'move'
type Grip = {
  id: number
  doc: Mood
  layer: Layer
  action: Action
  startX: number
  startY: number
  scale: number
  moved: boolean
  target: HTMLElement
}

// Always work from the initial press, even if the pointer crosses the anchor
// corner or leaves the paper before returning. No cumulative rounding drift.
export function stageRect(
  layer: Layer,
  paper: Paper,
  action: Action,
  dx: number,
  dy: number,
  snap = 0,
): Rect {
  const { x, y, w, h } = layer
  const page = size(paper)
  if (layer.locked) return { x, y, w, h }
  if (action === 'move') {
    const center = (pos: number, d: number, middle: number) =>
      d && Math.abs(pos + d - middle) <= snap ? middle : pos + d
    return bounds(
      { x: center(x, dx, (page.w - w) / 2), y: center(y, dy, (page.h - h) / 2), w, h },
      paper,
    )
  }
  const right = x + w,
    bottom = y + h
  const west = action.endsWith('w'),
    north = action.startsWith('n')
  const left = west ? Math.min(right - 24, Math.max(0, x + dx)) : x
  const top = north ? Math.min(bottom - 24, Math.max(0, y + dy)) : y
  return bounds(
    {
      x: left,
      y: top,
      w: west ? right - left : Math.min(page.w - x, w + dx),
      h: north ? bottom - top : Math.min(page.h - y, h + dy),
    },
    paper,
  )
}
const changed = (a: Rect, b: Rect) => a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h
const moves: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

export default function MoodStage({
  zh,
  doc,
  colors,
  images,
  selected,
  select,
  commit,
  editText,
  remove,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const canvas = useRef<HTMLCanvasElement>(null)
  const grip = useRef<Grip | null>(null)
  const frame = useRef(0)
  const [draft, setPreview] = useState<{ base: Mood; view: Mood }>()
  const preview = draft?.base === doc ? draft.view : undefined
  const current = preview ?? doc
  const active = current.layers.find((l) => l.key === selected)
  const hint = useId()
  const { w, h } = size(doc.paper)
  const box = (r: Rect) => ({
    left: (r.x * 100) / w + '%',
    top: (r.y * 100) / h + '%',
    width: (r.w * 100) / w + '%',
    height: (r.h * 100) / h + '%',
  })

  function cancel() {
    const g = grip.current
    grip.current = null
    cancelAnimationFrame(frame.current)
    if (g?.target.hasPointerCapture(g.id)) g.target.releasePointerCapture(g.id)
    setPreview(undefined)
  }
  useLayoutEffect(() => {
    if (grip.current && grip.current.doc !== doc) cancel()
    return () => cancelAnimationFrame(frame.current)
  }, [doc])
  useLayoutEffect(() => {
    const stop = (e: Event) => {
      if (grip.current && (e.type === 'blur' || ('key' in e && e.key === 'Escape'))) cancel()
    }
    window.addEventListener('blur', stop)
    window.addEventListener('keydown', stop)
    return () => {
      window.removeEventListener('blur', stop)
      window.removeEventListener('keydown', stop)
    }
  }, [])
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) drawBoard(ctx, current, images, colors)
  }, [current, images, colors])

  function begin(e: PointerEvent<HTMLElement>, layer: Layer, action: Action) {
    if (!e.isPrimary || e.button !== 0 || grip.current) return
    const width = canvas.current?.getBoundingClientRect().width
    if (!width) return
    select(layer.key)
    if (layer.locked) return
    if (action !== 'move') e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    grip.current = {
      id: e.pointerId,
      target: e.currentTarget,
      doc,
      layer,
      action,
      startX: e.clientX,
      startY: e.clientY,
      scale: w / width,
      moved: false,
    }
  }

  function update(e: PointerEvent, final: boolean) {
    const g = grip.current
    if (!g || g.id !== e.pointerId) return
    const dx = e.clientX - g.startX,
      dy = e.clientY - g.startY
    if (Math.hypot(dx, dy) >= (e.pointerType === 'mouse' ? 2 : 4)) g.moved = true
    const r = stageRect(g.layer, g.doc.paper, g.action, dx * g.scale, dy * g.scale, 4 * g.scale)
    const apply = g.moved && g.doc === doc && changed(g.layer, r)
    if (final) {
      cancel()
      if (apply) commit(withLayer(doc, { ...g.layer, ...r }))
    } else if (g.moved) {
      cancelAnimationFrame(frame.current)
      frame.current = requestAnimationFrame(() => {
        if (grip.current === g)
          setPreview(apply ? { base: doc, view: withLayer(doc, { ...g.layer, ...r }) } : undefined)
      })
    }
  }

  function keyboard(e: KeyboardEvent<HTMLButtonElement>, layer: Layer) {
    if (e.ctrlKey || e.metaKey) return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (grip.current) cancel()
      else select('')
      return
    }
    if (grip.current) return
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      if (layer.key === selected && !layer.locked && !e.repeat) remove()
      return
    }
    if (!Object.hasOwn(moves, e.key)) return
    e.preventDefault()
    if (layer.locked) return
    const [dx, dy] = moves[e.key],
      step = e.shiftKey ? 10 : 1
    const action = e.altKey ? 'se' : 'move'
    const next = stageRect(layer, doc.paper, action, dx * step, dy * step)
    if (changed(layer, next))
      commit(withLayer(doc, { ...layer, ...next }), 'keys-' + action + '-' + layer.key)
  }

  const label = (l: Layer) =>
    l.kind === 'image'
      ? workTitle(byId[l.id], zh)
      : l.kind === 'text'
        ? l.text.slice(0, 56) || t('文字', 'Text')
        : t('色卡', 'Palette')
  return (
    <div
      className="mw-stage"
      role="group"
      aria-label={t('灵感画布', 'Moodboard canvas')}
      onPointerMove={(e) => update(e, false)}
      onPointerUp={(e) => update(e, true)}
      onPointerCancel={(e) => {
        if (grip.current?.id === e.pointerId) cancel()
      }}
      onLostPointerCapture={(e) => {
        if (grip.current?.id === e.pointerId) cancel()
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && e.isPrimary && e.button === 0 && !grip.current)
          select('')
      }}
    >
      <span hidden id={hint}>
        {t(
          '方向键移动，按住 Shift 加速，按住 Alt 调整大小。回车编辑文字，删除键移除图层。',
          'Arrow keys move. Hold Shift for larger steps or Alt to resize. Enter edits text. Delete removes the layer.',
        )}
      </span>
      <canvas ref={canvas} width={w * 1.5} height={h * 1.5} aria-hidden="true" />
      {current.layers.map((layer, i) => (
        <button
          type="button"
          key={layer.key}
          className="mw-hit"
          style={box(layer)}
          data-locked={layer.locked}
          aria-pressed={layer.key === selected}
          aria-describedby={layer.locked ? undefined : hint}
          aria-label={
            t('画布图层 ', 'Canvas layer ') +
            (i + 1) +
            ' · ' +
            label(layer) +
            (layer.locked ? t(' · 已锁定', ' · Locked') : '')
          }
          onFocus={(e) => {
            if (e.currentTarget.matches(':focus-visible')) select(layer.key)
          }}
          onPointerDown={(e) => begin(e, layer, 'move')}
          onKeyDown={(e) => keyboard(e, layer)}
          onClick={(e) => {
            if (e.detail === 0) {
              select(layer.key)
              if (layer.kind === 'text' && !layer.locked) editText(layer.key)
            }
          }}
          onDoubleClick={() => {
            if (layer.kind === 'text' && !layer.locked) editText(layer.key)
          }}
        />
      ))}
      {active && (
        <div
          className="mw-outline"
          style={box(active)}
          aria-hidden="true"
          data-locked={active.locked}
        >
          {!active.locked &&
            corners.map((c) => (
              <span
                key={c}
                className={'mw-corner mw-' + c}
                onPointerDown={(e) => begin(e, active, c)}
              />
            ))}
        </div>
      )}
      {preview && active && Math.abs(2 * active.x + active.w - w) <= 1 && (
        <i aria-hidden="true" className="mw-center-v" />
      )}
      {preview && active && Math.abs(2 * active.y + active.h - h) <= 1 && (
        <i aria-hidden="true" className="mw-center-h" />
      )}
    </div>
  )
}
