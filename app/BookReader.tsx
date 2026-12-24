'use client'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  BookOpen,
  Copy,
  Share2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GalleryThumbnails,
  List,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Text,
  Timer,
  X,
} from 'lucide-react'
import type { Book } from '../lib/book'
import { pageCount, pageTitle, renderPage } from '../lib/bookPages'
import { byId, path } from '../lib/gallery'
import { clampPage, readerPhoto, readerText, swipeTurn, turn } from '../lib/reader'
import { ShareSheet } from './BookShare'
import { sampleSlugs } from '../lib/bookSamples'
import './bookReader.css'

type Props = {
  book: Book
  zh: boolean
  close: () => void
  initial?: number
  edition?: string
  saveCopy?: null | (() => void)
  positionChanged?: (index: number) => void
}
type Result = { book: Book; zh: boolean; index: number; failed: boolean }
const folio = (n: number) => String(n).padStart(2, '0')

export default function BookReader({
  book,
  zh,
  close,
  initial = 0,
  edition,
  saveCopy,
  positionChanged,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const count = pageCount(book)
  const [{ index, playing }, move] = useState(() => ({
    index: clampPage(initial, count),
    playing: false,
  }))
  const [sharing, share] = useState(false)
  useEffect(() => {
    positionChanged?.(index)
  }, [index, positionChanged])
  const [speed, setSpeed] = useState(5)
  const [tray, showTray] = useState(false)
  const [screen, setScreen] = useState<'normal' | 'full' | null>(null)
  const [result, show] = useState<Result | null>(null)
  const [attempt, retry] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const title = book.cover.title.trim() || t('灵感画册', 'Photo book')
  const page = pageTitle(book, zh, index)
  const current = result?.book === book && result.zh === zh && result.index === index
  const ready = current && !result.failed
  const failed = current && result.failed
  const first = index === 0,
    last = index === count - 1
  const pause = () => move((old) => turn(old, count, 'pause'))
  const go = (to: number) => move((old) => turn(old, count, { to }))
  const play = () => move((old) => turn(old, count, 'toggle'))

  useEffect(() => {
    const el = dialog.current!
    const area = frame.current!
    el.showModal()
    area.focus()
    function visibility() {
      if (document.hidden) move((old) => ({ ...old, playing: false }))
    }
    function update() {
      if (document.fullscreenEnabled && typeof area.requestFullscreen === 'function') {
        setScreen(document.fullscreenElement === area ? 'full' : 'normal')
      }
    }
    update()
    document.addEventListener('fullscreenchange', update)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('fullscreenchange', update)
      document.removeEventListener('visibilitychange', visibility)
      el.close()
    }
  }, [])

  useEffect(() => {
    let disposed = false
    const target = canvas.current!
    let active: HTMLCanvasElement | undefined
    renderPage(book, zh, index, 1800)
      .then((image) => {
        if (disposed) {
          image.width = image.height = 0
          return
        }
        active = image
        target.replaceChildren(image)
        show({ book, zh, index, failed: false })
      })
      .catch(() => {
        if (disposed) return
        move((old) => ({ ...old, playing: false }))
        show({ book, zh, index, failed: true })
      })
    return () => {
      disposed = true
      target.replaceChildren()
      if (active) active.width = active.height = 0
    }
  }, [book, zh, index, attempt])

  useEffect(() => {
    if (!ready || !playing) return
    const id = window.setTimeout(() => {
      move((old) => turn(old, count, { elapsed: index }))
    }, speed * 1000)
    return () => window.clearTimeout(id)
  }, [ready, playing, speed, index, count])

  useEffect(() => {
    // On a boundary page, disabling the focused turn button can move focus to body.
    const focused = document.activeElement
    if (focused === document.body || (focused instanceof HTMLButtonElement && focused.disabled))
      frame.current?.focus({ preventScroll: true })
    const list = strip.current
    const active = list?.querySelector<HTMLButtonElement>('[aria-current]')
    if (list && active)
      list.scrollLeft = active.offsetLeft + (active.offsetWidth - list.clientWidth) / 2
  }, [tray, index])

  function key(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.target instanceof HTMLSelectElement) return
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(index - 1)
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') go(index + 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(count - 1)
    else if (
      !failed &&
      (e.key.toLowerCase() === 'k' || (e.key === ' ' && e.target === frame.current))
    ) {
      if (!e.repeat) play()
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  const shareLabel = t('分享画册', 'Share book')
  const copyLabel =
    saveCopy === null ? t('灵感板已满', 'Board limit reached') : t('存为副本', 'Save a copy')
  const playLabel = playing
    ? t('暂停', 'Pause')
    : last
      ? t('从头播放', 'Play from start')
      : t('自动播放', 'Play slideshow')
  const screenLabel = screen === 'full' ? t('退出全屏', 'Exit fullscreen') : t('全屏', 'Fullscreen')
  const position = t(
    '第 ' + (index + 1) + ' 页，共 ' + count + ' 页',
    'Page ' + (index + 1) + ' of ' + count,
  )
  return (
    <>
      <dialog
        ref={dialog}
        className="br-reader"
        aria-label={t('阅读画册', 'Read photo book') + ' · ' + title}
        onCancel={close}
        onKeyDown={key}
      >
        <div ref={frame} tabIndex={-1} className="br-frame">
          <div className="br-top">
            <div className="br-name">
              <BookOpen />
              <span>{title}</span>
            </div>
            {saveCopy !== undefined && (
              <button
                className="br-copy"
                aria-label={copyLabel}
                title={copyLabel}
                disabled={!saveCopy}
                onClick={() => {
                  pause()
                  saveCopy?.()
                }}
              >
                <Copy />
                <span>{copyLabel}</span>
              </button>
            )}
            <button
              className="br-share"
              aria-label={shareLabel}
              title={shareLabel}
              aria-haspopup="dialog"
              onClick={() => {
                pause()
                share(true)
              }}
            >
              <Share2 />
              <span>{t('分享', 'Share')}</span>
            </button>
            <button
              aria-label={t('缩略图', 'Thumbnails')}
              title={t('缩略图', 'Thumbnails')}
              aria-expanded={tray}
              onClick={() => {
                pause()
                showTray(!tray)
              }}
            >
              <GalleryThumbnails />
              <span>{t('缩略图', 'Thumbnails')}</span>
            </button>
            {screen && (
              <button
                aria-label={screenLabel}
                title={screenLabel}
                onClick={async () => {
                  try {
                    if (screen === 'full') await document.exitFullscreen()
                    else await frame.current!.requestFullscreen()
                  } catch {
                    setScreen(null)
                  }
                }}
              >
                {screen === 'full' ? <Minimize /> : <Maximize />}
              </button>
            )}
            <button
              aria-label={t('关闭画册', 'Close reader')}
              title={t('关闭画册', 'Close reader')}
              onClick={close}
            >
              <X />
            </button>
          </div>
          <div
            className="br-stage"
            onTouchStart={(e) => {
              const p = e.touches[0]
              origin.current = e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null
            }}
            onTouchCancel={() => {
              origin.current = null
            }}
            onTouchEnd={(e) => {
              const start = origin.current
              origin.current = null
              if (!start || e.touches.length || !e.changedTouches.length) return
              const end = e.changedTouches[0]
              const delta = swipeTurn(end.clientX - start.x, end.clientY - start.y)
              if (delta) go(index + delta)
            }}
          >
            <div
              className="br-page"
              role="img"
              aria-label={page + ' · ' + readerText(book, zh, index)}
              aria-busy={!current}
              ref={canvas}
            />
            {!current && (
              <span className="br-wait" role="status">
                {t('正在排版…', 'Preparing page…')}
              </span>
            )}
            {failed && (
              <div className="br-error" role="alert">
                {t('本页暂时无法显示', 'Could not display this page')}
                <button
                  onClick={() => {
                    show(null)
                    retry((n) => n + 1)
                  }}
                >
                  <RefreshCw />
                  {t('重试', 'Retry')}
                </button>
              </div>
            )}
          </div>
          {tray && (
            <div
              className="br-strip"
              ref={strip}
              role="group"
              aria-label={t('跳转到页面', 'Jump to page')}
            >
              {Array.from({ length: count }, (_, i) => {
                const id = i === 0 ? book.cover.ids[0] : readerPhoto(book, i)
                const label = pageTitle(book, zh, i)
                return (
                  <button
                    key={i}
                    title={label}
                    aria-label={i + 1 + ' · ' + label}
                    aria-current={i === index ? 'page' : undefined}
                    onClick={() => go(i)}
                  >
                    {id ? (
                      <img src={path(byId[id])} alt="" draggable={false} />
                    ) : i === 1 ? (
                      <Text />
                    ) : (
                      <List />
                    )}
                    <small>{folio(i + 1)}</small>
                  </button>
                )
              })}
            </div>
          )}
          <div className="br-progress" aria-hidden="true">
            <span style={{ width: ((index + 1) / count) * 100 + '%' }} />
          </div>
          <div className="br-bottom">
            <div className="br-folio" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
              <span aria-hidden="true">
                {folio(index + 1)} <i>/</i> {folio(count)}
              </span>
              <span className="br-sr">{position}</span>
              <span className="br-kind">{page}</span>
            </div>
            <div className="br-controls">
              <button
                disabled={first}
                aria-label={t('上一页', 'Previous page')}
                title={t('上一页', 'Previous page')}
                aria-keyshortcuts="ArrowLeft PageUp"
                onClick={() => go(index - 1)}
              >
                <ChevronLeft />
              </button>
              <button
                className="br-play"
                disabled={failed}
                aria-label={playLabel}
                title={playLabel + ' · K'}
                aria-keyshortcuts="K"
                onClick={play}
              >
                {playing ? (
                  <Pause fill="currentColor" />
                ) : last ? (
                  <RotateCcw />
                ) : (
                  <Play fill="currentColor" />
                )}
              </button>
              <button
                disabled={last}
                aria-label={t('下一页', 'Next page')}
                title={t('下一页', 'Next page')}
                aria-keyshortcuts="ArrowRight PageDown"
                onClick={() => go(index + 1)}
              >
                <ChevronRight />
              </button>
            </div>
            <label className="br-time">
              <Timer />
              <select
                aria-label={t('每页停留时间', 'Time per page')}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
              >
                {[3, 5, 8, 12].map((s) => (
                  <option key={s} value={s}>
                    {s}
                    {t(' 秒', ' s')}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
          </div>
        </div>
      </dialog>
      {sharing && (
        <ShareSheet
          book={book}
          zh={zh}
          index={index}
          sample={edition && sampleSlugs.includes(edition) ? edition : undefined}
          close={() => share(false)}
        />
      )}
    </>
  )
}
