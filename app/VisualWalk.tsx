'use client'
import { useEffect, useMemo, useState, useRef } from 'react'
import {
  BookOpen,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Repeat2,
  Search,
  Palette as Pigment,
  Images,
} from 'lucide-react'
import { Dialog, Palette, type Tools } from './ui'
import type { Art, Cat } from '../lib/engine'
import { category, categories, desc, path, details } from '../lib/gallery'
import {
  endpoints,
  visualPath,
  walkPool,
  walkCue,
  walkSearch,
  walkCopy,
  walkCaption,
  type WalkMode,
} from '../lib/visualWalk'
import './visualWalk.css'

type Props = {
  tools: Tools
  positive: Art[]
  hidden: string[]
  muted: string[]
  seeds: string[]
  cancel: () => void
  save: (ids: string[], title: string, intro: string, book: boolean) => void
}
type End = 0 | 1
type PickerProps = {
  pool: Art[]
  zh: boolean
  title: string
  positive: Art[]
  select: (a: Art) => void
  close: () => void
}
function Picker({ pool, zh, title, positive, select, close }: PickerProps) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [filter, choose] = useState<Cat | 'all' | 'mine'>('all')
  const [input, type] = useState('')
  const [page, turn] = useState(0)
  const liked = new Set(positive.map((a) => a.id))
  // Interleave categories so a visitor can see the full range on page one.
  const available = useMemo(() => {
    const rows: Art[][] = []
    const seen = new Map<Cat, number>()
    for (const art of pool) {
      const n = seen.get(art.cat) ?? 0
      if (!rows[n]) rows[n] = []
      rows[n].push(art)
      seen.set(art.cat, n + 1)
    }
    return rows.flat()
  }, [pool])
  const choices = walkSearch(
    available.filter(
      (a) => filter === 'all' || (filter === 'mine' ? liked.has(a.id) : a.cat === filter),
    ),
    input,
  )
  const size = 12
  const pages = Math.ceil(choices.length / size)
  const p = Math.max(0, Math.min(page, pages - 1))
  const hint = t('搜索作品、作者或风格', 'Find an artwork, artist or style')
  return (
    <Dialog title={title} close={close} name="vw-dialog">
      <h2>{title}</h2>
      <label className="vw-find">
        <Search aria-hidden />
        <input
          aria-label={hint}
          placeholder={hint}
          type="search"
          value={input}
          maxLength={100}
          onChange={(e) => {
            type(e.target.value)
            turn(0)
          }}
        />
      </label>
      <div className="vw-filters" role="group" aria-label={t('筛选作品', 'Filter works')}>
        {(['all', 'mine', ...categories] as const).map((c) => (
          <button
            key={c}
            aria-pressed={filter === c}
            onClick={() => {
              choose(c)
              turn(0)
            }}
          >
            {c === 'all'
              ? t('全部', 'All')
              : c === 'mine'
                ? t('我喜欢的', 'My picks')
                : category(c, zh)}
          </button>
        ))}
      </div>
      {choices.length ? (
        <div className="vw-tiles">
          {choices.slice(p * size, p * size + size).map((a) => (
            <button key={a.id} title={desc(a, zh)} onClick={() => select(a)}>
              <img src={path(a)} alt="" />
              <span>{walkCaption(a, zh)}</span>
            </button>
          ))}
        </div>
      ) : (
        <p role="status">
          {t(
            '没有可选作品。试试其他领域或关键词。',
            'No matches. Try another category or search term.',
          )}
        </p>
      )}
      <div className="vw-pages">
        <button className="textBtn" disabled={!p} onClick={() => turn(p - 1)}>
          {t('上一页', 'Previous page')}
        </button>
        <span role="status">
          {choices.length} {t('张', choices.length === 1 ? 'work' : 'works')}{' '}
          {pages > 0 ? ' · ' + (p + 1) + ' / ' + pages : ''}
        </span>
        <button className="textBtn" disabled={p + 1 >= pages} onClick={() => turn(p + 1)}>
          {t('下一页', 'Next page')}
        </button>
      </div>
    </Dialog>
  )
}

export default function VisualWalk({ tools, positive, hidden, muted, seeds, cancel, save }: Props) {
  const { zh } = tools
  const t = (cn: string, en: string) => (zh ? cn : en)
  const pool = useMemo(() => walkPool(hidden, muted), [hidden, muted])
  const [pair, update] = useState(() => endpoints(pool, seeds, positive).map((a) => a.id))
  const [first, last] = endpoints(pool, pair, positive)
  const [mode, switchMode] = useState<WalkMode>('palette')
  const [index, go] = useState(0)
  const [editing, pick] = useState<End | null>(null)
  const photos = useMemo(
    () => (first && last ? visualPath(pool, first, last, mode) : []),
    [pool, first, last, mode],
  )
  const count = photos.length
  const i = Math.min(index, count - 1)
  const touch = useRef<[number, number] | null>(null)
  const next = (n: number) => go(Math.max(0, Math.min(count - 1, i + n)))
  useEffect(() => {
    if (!count || editing !== null) return
    function keys(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        document.querySelector('dialog[open]') ||
        (e.target instanceof HTMLElement &&
          e.target.closest('input,select,textarea,[contenteditable]'))
      )
        return
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      go(Math.max(0, Math.min(count - 1, i + (e.key === 'ArrowRight' ? 1 : -1))))
    }
    document.addEventListener('keydown', keys)
    return () => document.removeEventListener('keydown', keys)
  }, [count, editing, i])
  const back = (
    <button className="textBtn" onClick={cancel}>
      {t('返回', 'Back')}
    </button>
  )
  const heading = <h1>{t('灵感漫游', 'Visual walk')}</h1>
  if (count < 2)
    return (
      <main className="wrap vw-main">
        <div className="vw-top">
          {heading}
          {back}
        </div>
        <p>
          {t(
            '需要两张不同的作品才能漫游。请先调整隐藏设置。',
            'At least two different works are needed. Check your visibility settings.',
          )}
        </p>
      </main>
    )
  const current = photos[i]
  const copy = walkCopy(photos, mode, zh)
  const store = (book: boolean) =>
    save(
      photos.map((a) => a.id),
      copy.title,
      copy.intro,
      book,
    )
  const from = t('更换起点', 'Change start')
  const to = t('更换终点', 'Change end')
  return (
    <main className="wrap vw-main">
      <div className="vw-top">
        {heading}
        <div className="switch vw-mode" role="group" aria-label={t('漫游路线', 'Walk route')}>
          {(['palette', 'subject'] as const).map((k) => (
            <button
              key={k}
              aria-pressed={mode === k}
              className={mode === k ? 'selected' : ''}
              onClick={() => switchMode(k)}
            >
              {k === 'palette' ? (
                <>
                  <Pigment />
                  {t('跟着色彩', 'By color')}
                </>
              ) : (
                <>
                  <Images />
                  {t('跟着意象', 'By imagery')}
                </>
              )}
            </button>
          ))}
        </div>
        {back}
      </div>
      <div className="vw-spread">
        <section className="vw-left" aria-label={t('作品放映', 'Artwork viewer')}>
          <div
            className="vw-stage"
            style={{
              backgroundColor: 'color-mix(in srgb,' + current.palette[0] + ' 16%,var(--soft))',
            }}
            onTouchStart={(e) => {
              const finger = e.touches[0]
              touch.current = e.touches.length === 1 ? [finger.clientX, finger.clientY] : null
            }}
            onTouchCancel={() => {
              touch.current = null
            }}
            onTouchEnd={(e) => {
              if (!touch.current) return
              const f = e.changedTouches[0],
                dx = f.clientX - touch.current[0],
                dy = f.clientY - touch.current[1]
              touch.current = null
              if (Math.abs(dx) > 48 && Math.abs(dy) < Math.abs(dx)) {
                if (e.cancelable) e.preventDefault()
                next(dx < 0 ? 1 : -1)
              }
            }}
          >
            <button
              className="vw-open"
              onClick={() => tools.open(current, photos)}
              aria-label={t('查看大图', 'Open image') + ' · ' + desc(current, zh)}
            >
              <img key={current.id} src={path(current)} alt={desc(current, zh)} draggable={false} />
            </button>
            <button
              className="round"
              aria-label={t('上一张', 'Previous image')}
              disabled={!i}
              onClick={() => next(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              className="round"
              aria-label={t('下一张', 'Next image')}
              disabled={i === count - 1}
              onClick={() => next(1)}
            >
              <ChevronRight />
            </button>
          </div>
          <div
            className="vw-strip"
            role="group"
            aria-label={t('漫游缩略图', 'Walk thumbnails')}
            style={{ gridTemplateColumns: 'repeat(' + count + ', minmax(0,1fr))' }}
          >
            {photos.map((a, j) => (
              <button
                key={a.id}
                onClick={() => go(j)}
                aria-label={j + 1 + ' · ' + desc(a, zh)}
                aria-pressed={j === i}
              >
                <img src={path(a)} alt="" />
                <span aria-hidden>
                  {a.palette.map((c, k) => (
                    <i key={k} style={{ backgroundColor: c }} />
                  ))}
                </span>
              </button>
            ))}
          </div>
        </section>
        <section className="vw-right" aria-label={t('作品与路线', 'Works and route')}>
          <div className="vw-text" aria-live="polite" aria-atomic="true">
            <div className="vw-meta">
              <i />
              {category(current.cat, zh)}{' '}
              <span>
                {i + 1} / {count}
              </span>
            </div>
            <h2>{walkCaption(current, zh)}</h2>
            <div className="vw-credit">
              {zh ? details[current.id]?.author || current.credit : current.credit}
            </div>
            <p>{walkCue(photos[i - 1], current, mode, zh)}</p>
          </div>
          <Palette key={current.id} colors={current.palette} zh={zh} />
          <div className="vw-stops">
            {([first, last] as const).map((a, j) => (
              <button
                className="vw-stop"
                disabled={count <= 2}
                aria-label={(j ? to : from) + ' · ' + walkCaption(a, zh)}
                key={a.id}
                onClick={() => pick(j ? 1 : 0)}
              >
                <img src={path(a)} alt="" />
                <span>
                  <small>{j ? to : from}</small>
                  <strong>{walkCaption(a, zh)}</strong>
                </span>
                <RefreshCw aria-hidden />
              </button>
            ))}
            <button
              className="round vw-flip"
              title={t('交换起点和终点', 'Swap endpoints')}
              aria-label={t('交换起点和终点', 'Swap endpoints')}
              onClick={() => {
                update([last.id, first.id])
                go(0)
              }}
            >
              <Repeat2 />
            </button>
          </div>
          {count < 6 && (
            <small>
              {t(
                '按当前隐藏设置，可用作品共 ' + count + ' 张。',
                'Your visibility settings leave ' + count + ' works.',
              )}
            </small>
          )}
          <div className="actions">
            <button className="primary" onClick={() => store(true)}>
              <BookOpen />
              {t('制作画册', 'Make a book')}
            </button>
            <button className="outline" onClick={() => store(false)}>
              <BookmarkPlus />
              {t('整组存板', 'Save as board')}
            </button>
          </div>
        </section>
      </div>
      {editing !== null && (
        <Picker
          pool={pool.filter((a) => a.id !== first.id && a.id !== last.id)}
          title={editing === 0 ? from : to}
          zh={zh}
          positive={positive}
          close={() => pick(null)}
          select={(a) => {
            update(editing === 0 ? [a.id, last.id] : [first.id, a.id])
            go(editing === 0 ? 0 : count - 1)
            pick(null)
          }}
        />
      )}
    </main>
  )
}
