'use client'

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { Heart, Maximize, Minus, Moon, Plus, Sun } from 'lucide-react'
import { path, desc } from '../lib/gallery'
import {
  atlasPoint,
  atlasStats,
  groupName,
  place,
  bridge,
  BRIDGE,
  region,
  type Scope,
} from '../lib/atlas'
import type { Art } from '../lib/engine'
import './map.css'

type Point = { x: number; y: number }
type View = Point & { scale: number }
type MapProps = { items: Art[]; open: (a: Art) => void; zh: boolean; likes: string[]; seen?: string[] }
const initial: View = { x: 0, y: 0, scale: 1 }
const limit = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value))
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function adjust(v: View, w: number, h: number): View {
  const scale = limit(v.scale, 1, 6)
  return { scale, x: limit(v.x, w * (1 - scale), 0), y: limit(v.y, h * (1 - scale), 0) }
}
function rescale(v: View, desired: number, origin: Point, dest = origin) {
  const scale = limit(desired, 1, 6)
  return {
    scale,
    x: dest.x - ((origin.x - v.x) * scale) / v.scale,
    y: dest.y - ((origin.y - v.y) * scale) / v.scale,
  }
}
const center = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

const swatches = [
  '#397a97',
  '#bf6632',
  '#80934f',
  '#9f749f',
  '#5970b6',
  '#bd5268',
  '#2f9689',
  '#b08a26',
  '#855342',
  '#6d55ba',
  '#5a7971',
  '#ba498b',
]
const pigment = (group: number) => (group < 0 ? '#94918b' : swatches[group % swatches.length])
const none: string[] = []

export default function TasteMap({ items, open, zh, likes, seen = none }: MapProps) {
  const bounds = useRef<HTMLDivElement>(null)
  const track = useRef(new Map<number, Point>())
  const start = useRef<Point>({ x: 0, y: 0 })
  const dragged = useRef(false)
  const [view, setView] = useState(initial)
  const [{ w, h }, setSize] = useState({ w: 800, h: 500 })
  const [active, setActive] = useState('')
  const [tabId, setTabId] = useState('')
  const pat = useId().replaceAll(':', '')
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [spatial, setSpatial] = useState(true)
  const [scope, setScope] = useState<Scope>('all')
  const [group, setGroup] = useState<number | null>(null)
  const { pools, groups, favorites, unexplored, liked, visited } = useMemo(
    () => atlasStats(items, likes, seen),
    [items, likes, seen],
  )
  const catalogKey = items.map((a) => a.id).join(',')
  useEffect(() => {
    setGroup(null)
    setScope('all')
  }, [catalogKey])
  const selected = spatial ? groups.find((g) => g.id === group) : undefined
  const visible = (selected ?? pools)[scope]
  const key = Number(spatial) + ':' + visible.map((a) => a.id).join(',')
  useEffect(() => {
    setView(initial)
    setActive('')
    setTabId('')
  }, [key])
  useEffect(() => {
    const el = bounds.current!
    const resize = new ResizeObserver(() => {
      setSize({ w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight) })
      setView(initial)
    })
    resize.observe(el)
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const rect = el.getBoundingClientRect()
      const origin = { x: event.clientX - rect.left, y: event.clientY - rect.top }
      setView((v) =>
        adjust(
          rescale(v, v.scale * Math.exp(-event.deltaY * 0.01), origin),
          el.clientWidth,
          el.clientHeight,
        ),
      )
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      resize.disconnect()
      el.removeEventListener('wheel', wheel)
    }
  }, [])
  const dots = useMemo(() => place(visible, w, h, spatial), [visible, w, h, spatial])
  const chosen = dots.find((p) => p.art.id === active)?.art
  const zoom = (factor: number) =>
    setView((v) => adjust(rescale(v, v.scale * factor, { x: w / 2, y: h / 2 }), w, h))
  function local(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const pointers = track.current
    if (!pointers.size) {
      start.current = local(e)
      dragged.current = false
    } else dragged.current = true
    pointers.set(e.pointerId, local(e))
    const target = (e.target as Element).closest('button') || e.currentTarget
    target.setPointerCapture(e.pointerId)
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const pointers = track.current
    const old = pointers.get(e.pointerId)
    if (!old) return
    const now = local(e)
    if (!dragged.current && distance(start.current, now) < 5) return
    dragged.current = true
    const other = [...pointers.values()].find((point) => point !== old)
    pointers.set(e.pointerId, now)
    if (other) {
      const ratio = distance(now, other) / Math.max(distance(old, other), 1)
      setView((v) => adjust(rescale(v, v.scale * ratio, center(old, other), center(now, other)), w, h))
    } else setView((v) => adjust({ ...v, x: v.x + now.x - old.x, y: v.y + now.y - old.y }, w, h))
  }
  const release = (e: PointerEvent<HTMLDivElement>) => {
    track.current.delete(e.pointerId)
  }
  function navigate(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const direction: Record<string, [number, number]> = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowDown: [0, 1],
      ArrowUp: [0, -1],
    }
    if (!direction[e.key]) return
    e.preventDefault()
    const [ax, ay] = direction[e.key]
    let best = Infinity,
      index = i
    dots.forEach(({ x, y }, j) => {
      const dx = x - dots[i].x,
        dy = y - dots[i].y
      const ahead = ax * dx + ay * dy
      const cost = ahead + 2 * Math.abs(ax * dy - ay * dx)
      if (ahead > 1 && cost < best) {
        best = cost
        index = j
      }
    })
    const target = dots[index]
    setView((v) => adjust({ ...v, x: w / 2 - target.x * v.scale, y: h / 2 - target.y * v.scale }, w, h))
    bounds.current?.querySelectorAll('button')[index]?.focus({ preventScroll: true })
  }
  const caption = (art: Art) =>
    spatial
      ? (bridge(art)
          ?.map((k) => groupName(k, zh))
          .join(' / ') ?? groupName(atlasPoint(art).group, zh))
      : t(
          `暖度 ${Math.round(art.v[1] * 100)} · 亮度 ${Math.round(art.v[2] * 100)}`,
          `Warmth ${Math.round(art.v[1] * 100)} · Brightness ${Math.round(art.v[2] * 100)}`,
        )
  const modeOptions = ['all', 'liked', 'fresh'] as const
  const names = { all: t('全部作品', 'All'), liked: t('已喜欢', 'Liked'), fresh: t('待探索', 'Unseen') }
  return (
    <section className="tm-root" aria-label={t('审美地图', 'Taste map')}>
      <div className="tm-bar">
        <div className="tm-mode" role="group" aria-label={t('地图视图', 'Map view')}>
          <button type="button" aria-pressed={spatial} onClick={() => setSpatial(true)}>
            {t('风格分布', 'Style map')}
          </button>
          <button
            type="button"
            aria-pressed={!spatial}
            onClick={() => {
              setGroup(null)
              setSpatial(false)
            }}
          >
            {t('冷暖与明暗', 'Warmth & light')}
          </button>
        </div>
        <div className="tm-scope" role="group" aria-label={t('探索记录', 'Activity')}>
          {modeOptions.map((k) => (
            <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)}>
              {names[k]} <span>{(selected ?? pools)[k].length}</span>
            </button>
          ))}
        </div>
        <div className="tm-controls">
          <button
            type="button"
            disabled={view.scale <= 1}
            onClick={() => zoom(1 / 1.5)}
            aria-label={t('缩小', 'Zoom out')}
          >
            <Minus size={17} />
          </button>
          <span>{Math.round(view.scale * 100)}%</span>
          <button
            type="button"
            disabled={view.scale >= 6}
            onClick={() => zoom(1.5)}
            aria-label={t('放大', 'Zoom in')}
          >
            <Plus size={17} />
          </button>
          <button
            type="button"
            onClick={() => setView(initial)}
            aria-label={t('重置视图', 'Reset view')}
          >
            <Maximize size={16} />
          </button>
        </div>
      </div>
      <div className={spatial ? 'tm-layout' : ''}>
        {spatial && (
          <div className="tm-legend">
            <div className="tm-summary">
              <strong>{t('风格分组', 'Style groups')}</strong>
              <p>{t('同色作品属于同一组，点选查看。', 'Colors show groups. Select one to focus.')}</p>
            </div>
            <div
              className="tm-groups"
              role="group"
              aria-label={t('选择风格分组', 'Choose a style group')}
            >
              <button type="button" aria-pressed={!selected} onClick={() => setGroup(null)}>
                <span>{t('全部分组', 'All groups')}</span>
                <span>{pools[scope].length}</span>
              </button>
              {groups.map((g) => (
                <button
                  type="button"
                  key={g.id}
                  onClick={() => setGroup(selected?.id === g.id ? null : g.id)}
                  aria-pressed={selected?.id === g.id}
                  disabled={g[scope].length === 0 && selected?.id !== g.id}
                  className={chosen && region(chosen) === g.id ? 'tm-hot' : ''}
                >
                  <i
                    className={g.id === BRIDGE ? 'tm-bridge' : unexplored.includes(g) ? 'tm-new' : ''}
                    style={{ color: pigment(g.id) }}
                    aria-hidden="true"
                  />
                  {unexplored.includes(g) && (
                    <span className="tm-reader">{t('未探索', 'Untouched')}</span>
                  )}
                  <span>{groupName(g.id, zh)}</span>
                  {favorites.includes(g) && (
                    <Heart fill="currentColor" aria-label={t('喜欢数最多', 'Most likes')} />
                  )}
                  <span>{g[scope].length}</span>
                </button>
              ))}
            </div>
            <p className="tm-stat" aria-live="polite">
              {selected?.id === BRIDGE ? (
                t('双色边框表示两种相邻风格。', 'The two border colors indicate neighboring styles.')
              ) : selected ? (
                t(
                  `本组喜欢 ${selected.liked.length} 张，待探索 ${selected.fresh.length} 张。`,
                  `${selected.liked.length} liked, ${selected.fresh.length} unseen in this group.`,
                )
              ) : (
                <>
                  {favorites.length > 0 && (
                    <span>
                      <Heart fill="currentColor" />
                      {t('喜欢数最多', 'Most likes')}
                    </span>
                  )}
                  <span>
                    <i className="tm-new" aria-hidden="true" />
                    {t(`${unexplored.length} 组未探索`, `${unexplored.length} groups untouched`)}
                  </span>
                </>
              )}
            </p>
          </div>
        )}
        <div className={spatial ? 'tm-frame tm-atlas' : 'tm-frame'}>
          {!spatial && (
            <>
              <span className="tm-n">
                <Sun size={15} />
                {t('明亮', 'Bright')}
              </span>
              <span className="tm-s">
                <Moon size={15} />
                {t('暗调', 'Dark')}
              </span>
              <span className="tm-w">{t('冷', 'Cool')}</span>
              <span className="tm-e">{t('暖', 'Warm')}</span>
            </>
          )}
          <div
            ref={bounds}
            className="tm-plot"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={release}
            onPointerCancel={release}
            onLostPointerCapture={release}
            style={{
              touchAction: view.scale === 1 ? 'pan-y' : 'none',
              cursor: view.scale === 1 ? 'default' : 'grab',
            }}
            onClickCapture={(e) => {
              if (e.detail && dragged.current) e.stopPropagation()
            }}
            onKeyDown={(e) => {
              if (e.key === '+' || e.key === '=') zoom(1.5)
              if (e.key === '-') zoom(1 / 1.5)
              if (e.key === '0') setView(initial)
            }}
          >
            <div
              className="tm-world"
              style={{ transform: `translate3d(${view.x}px,${view.y}px,0) scale(${view.scale})` }}
            >
              <svg width="100%" height="100%" aria-hidden="true">
                <defs>
                  <pattern id={pat} width="22" height="22" patternUnits="userSpaceOnUse">
                    <circle cx="11" cy="11" r="0.8" fill="var(--muted)" opacity=".3" />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill={`url(#${pat})`} />
                {spatial ? (
                  <g fillOpacity=".13">
                    {dots.map(({ x, y, width, height, art }) => (
                      <circle
                        key={art.id}
                        cx={x}
                        cy={y}
                        r={Math.max(width, height) * 0.86}
                        fill={pigment(atlasPoint(art).group)}
                      />
                    ))}
                  </g>
                ) : (
                  <g stroke="var(--line)" strokeWidth="1" strokeDasharray="3 6">
                    <line x1="50%" y1="0" x2="50%" y2="100%" />
                    <line x1="0" y1="50%" x2="100%" y2="50%" />
                  </g>
                )}
              </svg>
              {dots.map(({ x, y, width, height, art }, i) => {
                const pair = spatial ? bridge(art) : undefined
                const favorite = liked.has(art.id)
                const label = caption(art)
                const hint = favorite
                  ? t('喜欢', 'Liked')
                  : visited.has(art.id)
                    ? t('已探索', 'Seen')
                    : t('待探索', 'Unseen')
                return (
                  <button
                    key={art.id}
                    type="button"
                    className={favorite ? 'tm-dot tm-saved' : 'tm-dot'}
                    aria-label={`${t('查看图片', 'Open image')} ${i + 1} · ${label} · ${hint} · ${desc(art, zh)}`}
                    title={`${label} · ${hint}`}
                    style={{
                      left: x - width / 2,
                      top: y - height / 2,
                      width,
                      height,
                      backgroundColor: art.palette[0],
                      borderColor: pair
                        ? `${pigment(pair[0])} ${pigment(pair[1])} ${pigment(pair[1])} ${pigment(pair[0])}`
                        : spatial
                          ? pigment(atlasPoint(art).group)
                          : undefined,
                      borderWidth: pair ? 2 : undefined,
                    }}
                    tabIndex={tabId ? (art.id === tabId ? 0 : -1) : i === 0 ? 0 : -1}
                    onClick={() => open(art)}
                    onKeyDown={(e) => navigate(e, i)}
                    onPointerEnter={() => setActive(art.id)}
                    onPointerLeave={() => setActive('')}
                    onFocus={() => {
                      setTabId(art.id)
                      setActive(art.id)
                    }}
                    onBlur={() => setActive('')}
                  >
                    <img src={path(art)} alt="" draggable={false} />
                    {favorite && (
                      <Heart size={Math.min(16, width * 0.42)} fill="currentColor" strokeWidth={0} />
                    )}
                  </button>
                )
              })}
            </div>
            {!visible.length && (
              <div className="tm-empty">
                <p>
                  {scope === 'liked'
                    ? t(
                        '还没有喜欢的作品，可以先做测试或收藏。',
                        'No likes yet. Try a test or save some photos.',
                      )
                    : scope === 'fresh'
                      ? t('已探索这里的全部作品。', 'You’ve seen all the images here.')
                      : t('没有符合筛选条件的图片', 'No matching images')}
                </p>
                {(scope !== 'all' || selected) && (
                  <button
                    type="button"
                    onClick={() => {
                      setGroup(null)
                      setScope('all')
                    }}
                  >
                    {t('查看全部作品', 'Show all images')}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="tm-meta">
        <span>
          {spatial
            ? t(
                '相近的图片会错开显示。可放大拖动，点图查看。',
                'Nearby images are spaced apart. Zoom to pan, tap to open.',
              )
            : t(
                '往右更暖，往上更亮。相近的图片会错开显示。',
                'Warmer to the right, brighter at the top. Nearby images are spaced apart.',
              )}
        </span>
        <span>
          {chosen ? caption(chosen) : t(`${visible.length} 张作品`, `${visible.length} images`)}
        </span>
      </div>
      <details className="tm-info">
        <summary>{t('分组和探索记录如何计算？', 'How are groups and activity calculated?')}</summary>
        <p>
          {t(
            '风格地图用 CLIP 图像向量和 24 个风格词的匹配程度，通过 UMAP 投影和 HDBSCAN 聚类分组。每组以最常见的两个标签命名，归属不明确的作品单列。坐标只用来展示，筛选时会调整间距。',
            'The map combines CLIP image vectors with 24 style signals, using UMAP for the layout and HDBSCAN for groups. Each group takes its two most common tags. Ambiguous images stay unclustered. Positions are for display only and adjust to filters.',
          )}
        </p>
        <p>
          {t(
            '风格过渡来自未归组的作品。它们在原始特征空间中同时接近两组，第二高的余弦相似度至少为 0.25，前两名之差不超过 0.10。这条规则仅用于浏览。',
            'Between styles shows unassigned works close to two groups in the original feature space. The second cosine similarity to a group center must be at least 0.25, within 0.10 of the first. This is a browsing aid only.',
          )}
        </p>
        <p>
          {t(
            '喜欢包括测试中选中和收藏的作品。待探索会排除本机测试、隐藏、喜欢及本次浏览中打开过的作品，同一张只算一次。未探索组只统计正式分组。',
            'Likes include test picks and saves. Unseen excludes local tests, hides, likes and photos opened during this visit. Each photo counts once. Unclustered photos do not count as an untouched group.',
          )}
        </p>
      </details>
    </section>
  )
}
