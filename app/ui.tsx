'use client'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { MessageCirclePlus, CircleHelp, Check, Copy, X, Heart, Layers, Plus } from 'lucide-react'
import { desc, path, workTitle } from '../lib/gallery'
import { masonry } from '../lib/edits'
import { shortlistLimit } from '../lib/shortlist'
import type { Art, Cat, Vote } from '../lib/engine'
import { mark } from '../lib/mark'

export function Mark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden>
      <path
        d={mark.path}
        transform={`rotate(${mark.angle} 24 24)`}
        stroke="currentColor"
        strokeWidth={mark.weight}
        strokeLinecap="round"
      />
    </svg>
  )
}
export function Spark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" width="20" height="20">
      <path d="M10 2C11.7 10.3 12.2 10.6 20 13C12.3 14.9 11.7 15.6 10 24C8.3 15.6 7.6 14.9 0 13C7.6 10.6 8.3 10.3 10 2Z M19 0Q19.6 4 24 5Q19.6 6 19 10Q18.2 6 14 5Q18.2 4 19 0Z" />
    </svg>
  )
}
export function Dialog({
  children,
  close,
  name = '',
  title,
}: {
  children: ReactNode
  close: () => void
  name?: string
  title: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={name}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        <button className="round close" onClick={close} aria-label="关闭 / Close">
          <X />
        </button>
        {children}
      </div>
    </dialog>
  )
}
export function Palette({ colors, zh }: { colors: string[]; zh: boolean }) {
  const [copied, set] = useState('')
  return (
    <div className="palette">
      {colors.map((c, i) => (
        <button
          key={i}
          title={(zh ? '复制 ' : 'Copy ') + c}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(c)
              set(c)
              setTimeout(() => set(''), 1500)
            } catch {
              window.prompt(zh ? '复制色值' : 'Copy color', c)
            }
          }}
        >
          <span style={{ background: c }}>{copied === c ? <Check /> : <Copy />}</span>
          <small>{copied === c ? (zh ? '已复制' : 'Copied') : c.toUpperCase()}</small>
        </button>
      ))}
    </div>
  )
}
export type Tools = {
  immerse?: (works?: Art[], start?: Art, title?: string) => void
  server?: { available: boolean; thumbnails: boolean; activity: boolean }
  synced?: { owner: string; revision: number }
  zh: boolean
  open: (a: Art, list?: Art[]) => void
  shortlist?: string[]
  pick?: (a: Art) => void
  colors?: (hex: string) => void
  contact?: boolean
  saved: string[]
  toggle: (a: Art, afterSave?: () => void, afterRemove?: () => void) => void
}
export function ShelfButton({
  art,
  zh,
  ids,
  pick,
  compact = false,
}: {
  art: Art
  zh: boolean
  ids: string[]
  pick: (a: Art) => void
  compact?: boolean
}) {
  const selected = ids.includes(art.id)
  const full = !selected && ids.length >= shortlistLimit
  const label = full
    ? zh
      ? '灵感夹已满，先移除一张'
      : 'Shortlist full. Remove one photo first.'
    : selected
      ? zh
        ? '移出灵感夹'
        : 'Remove from shortlist'
      : zh
        ? '加入灵感夹'
        : 'Add to shortlist'
  return (
    <button
      className={compact ? 'round peg' : 'textBtn'}
      disabled={full}
      aria-pressed={selected}
      title={label}
      aria-label={label}
      onClick={() => pick(art)}
    >
      {selected ? <Check /> : compact ? <Plus /> : <Layers />}
      {!compact && label}
    </button>
  )
}
export function Grid({
  items,
  zh,
  open,
  saved,
  toggle,
  server,
  shortlist,
  pick,
  contact,
  observe,
  explain,
  explored,
  rate,
}: {
  items: Art[]
  rate?: (a: Art) => void
  explain?: (a: Art) => void
  explored?: ReadonlyMap<string, { explore: boolean }>
  observe?: (grid: HTMLElement) => () => void
} & Tools) {
  const holder = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (holder.current && observe) return observe(holder.current)
  }, [observe])
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const node = holder.current
    if (!node) return
    const read = () => setWidth(node.clientWidth)
    read()
    const resizer = new ResizeObserver(read)
    resizer.observe(node)
    return () => resizer.disconnect()
  }, [])
  const layout = useMemo(
    () => (width ? masonry(items, width, contact ? 'contact' : 'natural') : null),
    [items, width, contact],
  )
  return (
    <div
      ref={holder}
      className={'masonry' + (layout ? ' ranked-grid' : '')}
      style={{ height: layout?.height }}
    >
      {items.map((a, i) => (
        <article
          key={a.id}
          data-pulse-id={observe ? a.id : undefined}
          className="tile"
          style={{ ...layout?.rects[i], background: a.palette[0] }}
        >
          {explored?.get(a.id)?.explore && (
            <span className="hz32-stamp">{zh ? '探索' : 'New'}</span>
          )}
          <button onClick={() => open(a, items)} className="frame">
            <img
              src={server?.thumbnails ? '/api/v1/thumbnails/' + a.id : path(a)}
              onError={
                server?.thumbnails
                  ? (e) => {
                      if (e.currentTarget.getAttribute('src') !== path(a))
                        e.currentTarget.src = path(a)
                    }
                  : undefined
              }
              width={a.w}
              height={a.h}
              alt={desc(a, zh)}
              loading="lazy"
            />
          </button>
          <button
            className={'round save ' + (saved.includes(a.id) ? 'on' : '')}
            aria-pressed={saved.includes(a.id)}
            onClick={() => toggle(a)}
            aria-label={saved.includes(a.id) ? (zh ? '取消收藏' : 'Unsave') : zh ? '收藏' : 'Save'}
          >
            <Heart />
          </button>
          {rate && (
            <button
              className="fb31-rate"
              onClick={() => rate(a)}
              aria-label={(zh ? '评价 · ' : 'Rate · ') + workTitle(a, zh)}
            >
              <MessageCirclePlus size={15} />
              {zh ? '反馈' : 'Rate'}
            </button>
          )}
          {explain && (
            <button
              className="r3-why"
              onClick={() => explain(a)}
              aria-label={(zh ? '为什么推荐 · ' : 'Why this pick · ') + workTitle(a, zh)}
            >
              <CircleHelp size={15} />
              {zh ? '为什么' : 'Why'}
            </button>
          )}
          {pick && shortlist && <ShelfButton art={a} zh={zh} ids={shortlist} pick={pick} compact />}
        </article>
      ))}
    </div>
  )
}
export const covers: Record<Cat, string> = {
  photo: 'p11869',
  architecture: 'a24917',
  fashion: 'f3992',
  space: 's50003',
  art: 'r136510',
  design: 'g91124875',
  nature: 'n61058',
  life: 'l10028',
}
export type Session = { votes: Vote[]; cats: Cat[]; seed: number }
