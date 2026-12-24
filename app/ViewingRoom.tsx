'use client'
import { useRef, useState, useEffect } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Heart,
  Scan,
  Pause,
  Play,
  Sun,
  Moon,
  ZoomIn,
  ZoomOut,
  X,
  Info,
  GalleryHorizontal,
} from 'lucide-react'
import { path, desc, workTitle, category, details } from '../lib/gallery'
import { boundPan, filmstrip, origin, swipeStep, type Screening } from '../lib/viewing'
import { Mark, ShelfButton, type Tools } from './ui'
import './viewing.css'

export default function ViewingRoom({
  show,
  tools,
  close,
  visit,
}: {
  show: Screening
  tools: Tools
  close: () => void
  visit: (id: string) => void
}) {
  const { zh, saved } = tools
  const t = (cn: string, en: string) => (zh ? cn : en)
  const { works, title } = show
  const [at, jump] = useState(show.at)
  const [light, brighten] = useState(false)
  const [bare, clear] = useState(false)
  const [playing, play] = useState(false)
  const [seconds, interval] = useState(8)
  const [zoom, scale] = useState(1)
  const [offset, pan] = useState(origin)
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const art = works[at]
  const count = works.length
  const ready = count > 1
  const active = saved.includes(art?.id)
  const copy = t('沉浸看展', 'Immersive gallery')
  function change(i: number, automatic = false) {
    if (!count) return
    if (!automatic) play(false)
    pointer.current = null
    jump((i + count) % count)
    scale(1)
    pan(origin)
  }
  function enlarge(point = origin) {
    play(false)
    const next = zoom === 1 ? 2.5 : 1
    scale(next)
    pan(
      next > 1 && frame.current
        ? boundPan(
            { x: -point.x * (next - 1), y: -point.y * (next - 1) },
            next,
            frame.current.getBoundingClientRect(),
            art,
          )
        : origin,
    )
  }
  function focusMode() {
    // Keep keyboard navigation alive when the toolbar containing focus disappears.
    frame.current?.focus({ preventScroll: true })
    scale(1)
    pan(origin)
    clear(!bare)
  }
  function togglePlay() {
    if (!ready) return
    if (!playing && at === count - 1) change(0)
    scale(1)
    pan(origin)
    play(!playing)
  }
  useEffect(() => {
    const el = modal.current!
    el.showModal()
    const suspend = () => {
      if (document.hidden) play(false)
    }
    document.addEventListener('visibilitychange', suspend)
    return () => {
      document.removeEventListener('visibilitychange', suspend)
      el.close()
    }
  }, [])
  useEffect(() => {
    if (art) visit(art.id)
  }, [art?.id])
  useEffect(() => {
    const el = frame.current
    if (!el || !art || zoom === 1) return
    const resize = new ResizeObserver(() =>
      pan((p) => boundPan(p, zoom, el.getBoundingClientRect(), art)),
    )
    resize.observe(el)
    return () => resize.disconnect()
  }, [art, zoom])
  useEffect(() => {
    if (!playing || !ready) return
    const timer = window.setTimeout(() => {
      if (at === count - 1) {
        play(false)
        clear(false)
      } else change(at + 1, true)
    }, seconds * 1000)
    return () => window.clearTimeout(timer)
  }, [playing, seconds, at, count])
  const label = title || t('主题精选', 'Selected editions')
  const key = (str: string) => ({ title: str, 'aria-label': str })
  const more = t('查看作品详情', 'Work details')
  const info = art && details[art.id]
  return (
    <dialog
      ref={modal}
      aria-label={copy}
      className="td-room"
      data-light={light}
      data-bare={bare}
      onCancel={(e) => {
        e.preventDefault()
        if (bare) focusMode()
        else if (zoom > 1) enlarge()
        else close()
      }}
      onKeyDown={(e) => {
        if (!art || e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLSelectElement)
          return
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
          change(at + (e.key === 'ArrowLeft' ? -1 : 1))
        else if (e.key === 'Home') change(0)
        else if (e.key === 'End') change(count - 1)
        else if (e.key.toLowerCase() === 'z' && !e.repeat) enlarge()
        else if (e.key.toLowerCase() === 'f' && !e.repeat) focusMode()
        else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) togglePlay()
        else return
        e.preventDefault()
      }}
    >
      {!art ? (
        <div className="vr-empty">
          <Mark />
          <p>
            {t(
              '这组作品都已隐藏或屏蔽，换一组试试。',
              'All works in this set are hidden or muted. Try a different set.',
            )}
          </p>
          <button onClick={close}>{t('返回', 'Return')}</button>
        </div>
      ) : (
        <div className="vr-shell" style={{ '--vr-hue': art.palette[0] } as React.CSSProperties}>
          <div className="vr-top">
            <div className="vr-label">
              <Mark size={24} />
              <b>{label}</b>
              <span>
                {at + 1} / {count}
              </span>
            </div>
            <div className="vr-group">
              <button
                onClick={() => brighten(!light)}
                {...key(light ? t('深色背景', 'Dark backdrop') : t('浅色背景', 'Light backdrop'))}
              >
                {light ? <Moon /> : <Sun />}
              </button>
              <button
                onClick={() => enlarge()}
                {...key(zoom === 1 ? t('放大细看', 'Zoom in') : t('原图适应窗口', 'Fit image'))}
              >
                {zoom === 1 ? <ZoomIn /> : <ZoomOut />}
              </button>
              <button onClick={focusMode} {...key(t('净屏看图', 'Hide controls'))}>
                <Scan />
                <span>{t('净屏', 'Focus')}</span>
              </button>
              <button className="vr-exit" onClick={close} {...key(t('退出看展', 'Close gallery'))}>
                <X />
              </button>
            </div>
          </div>
          <div className="vr-stage">
            {ready && (
              <button
                className="vr-step prev"
                onClick={() => change(at - 1)}
                {...key(t('上一张', 'Previous work'))}
              >
                <ChevronLeft />
              </button>
            )}
            <div
              className="vr-frame"
              ref={frame}
              tabIndex={0}
              role="group"
              aria-label={t(
                '左右切换作品，双击放大，放大后拖动查看',
                'Use left and right keys to navigate. Double-click to zoom and drag to pan.',
              )}
              data-zoom={zoom > 1}
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0) return
                e.currentTarget.setPointerCapture(e.pointerId)
                pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
              }}
              onPointerMove={(e) => {
                const start = pointer.current
                if (!start || start.id !== e.pointerId || zoom === 1) return
                const rect = e.currentTarget.getBoundingClientRect()
                const dx = e.clientX - start.x,
                  dy = e.clientY - start.y
                pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
                pan((p) => boundPan({ x: p.x + dx, y: p.y + dy }, zoom, rect, art))
              }}
              onPointerCancel={() => {
                pointer.current = null
              }}
              onPointerUp={(e) => {
                const start = pointer.current
                if (!start || start.id !== e.pointerId) return
                pointer.current = null
                if (zoom > 1) return
                const dx = e.clientX - start.x,
                  dy = e.clientY - start.y
                const dir = swipeStep(dx, dy)
                if (dir && ready) change(at + dir)
                else if (bare && Math.hypot(dx, dy) < 8) focusMode()
              }}
              onDoubleClick={(e) => {
                if (bare) return
                const r = e.currentTarget.getBoundingClientRect()
                enlarge({
                  x: e.clientX - r.left - r.width / 2,
                  y: e.clientY - r.top - r.height / 2,
                })
              }}
            >
              <img
                key={art.id}
                src={path(art)}
                alt={desc(art, zh)}
                draggable="false"
                style={{
                  transform: 'translate(' + offset.x + 'px,' + offset.y + 'px) scale(' + zoom + ')',
                }}
              />
            </div>
            {ready && (
              <button
                className="vr-step next"
                onClick={() => change(at + 1)}
                {...key(t('下一张', 'Next work'))}
              >
                <ChevronRight />
              </button>
            )}
            {bare && (
              <button
                className="vr-restore"
                onClick={focusMode}
                {...key(t('显示操作栏', 'Show controls'))}
              >
                <GalleryHorizontal />
              </button>
            )}
          </div>
          <div className="vr-bottom">
            <div className="vr-caption">
              <div className="vr-copy" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
                <strong title={workTitle(art, zh)}>{workTitle(art, zh)}</strong>
                <span>
                  {[
                    (zh && info?.author) || art.credit,
                    info?.year,
                    art.title ? category(art.cat, zh) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
              <div className="vr-chips" aria-hidden>
                {art.palette.map((c, i) => (
                  <i style={{ backgroundColor: c }} key={i} />
                ))}
              </div>
              <div className="vr-group">
                <button
                  aria-pressed={active}
                  {...key(active ? t('取消收藏', 'Unsave') : t('收藏', 'Save'))}
                  onClick={() => tools.toggle(art)}
                >
                  <Heart fill={active ? 'currentColor' : 'none'} />
                </button>
                {tools.pick && tools.shortlist && (
                  <ShelfButton art={art} zh={zh} ids={tools.shortlist} pick={tools.pick} compact />
                )}
                <button
                  onClick={() => {
                    close()
                    tools.open(art, works)
                  }}
                  {...key(more)}
                >
                  <Info />
                  <span>{t('详情', 'Details')}</span>
                </button>
              </div>
            </div>
            {ready && (
              <div className="vr-film">
                <div className="vr-speed">
                  <button
                    aria-pressed={playing}
                    {...key(
                      playing ? t('暂停播放', 'Pause slideshow') : t('自动播放', 'Play slideshow'),
                    )}
                    onClick={() => {
                      togglePlay()
                    }}
                  >
                    {playing ? <Pause /> : <Play />}
                    <span>{playing ? t('暂停', 'Pause') : t('播放', 'Play')}</span>
                  </button>
                  <label>
                    <select
                      value={seconds}
                      onChange={(e) => interval(Number(e.target.value))}
                      aria-label={t('每张停留时间', 'Time per work')}
                    >
                      {[4, 8, 15, 30].map((s) => (
                        <option key={s} value={s}>
                          {s}
                          {t(' 秒', 's')}
                        </option>
                      ))}
                    </select>
                    <ChevronDown />
                  </label>
                </div>
                <div className="vr-strip" role="group" aria-label={t('作品预览', 'Thumbnails')}>
                  {filmstrip(at, count).map((i) => (
                    <button
                      key={works[i].id}
                      onClick={() => change(i)}
                      aria-current={i === at ? 'true' : undefined}
                      aria-label={i + 1 + ' · ' + desc(works[i], zh)}
                    >
                      <img src={path(works[i])} alt="" draggable="false" />
                    </button>
                  ))}
                </div>
                <div className="vr-index">
                  <span>
                    {t('左右键切换 · 双击放大', 'Use ← → to browse · Double-click to zoom')}
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={count}
                    value={at + 1}
                    aria-label={t('浏览进度', 'Position')}
                    onKeyDown={(e) => e.stopPropagation()}
                    onChange={(e) => change(+e.target.value - 1)}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  )
}
