'use client'
import { useState, useMemo, useRef, type CSSProperties } from 'react'
import {
  ArrowLeft,
  BookMarked,
  ChartScatter,
  Check,
  ChevronDown,
  Eye,
  Footprints,
  Heart,
  ImageDown,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Route,
  Search,
  Shuffle,
} from 'lucide-react'
import {
  islandTitle,
  islandText,
  islandOf,
  islandCover,
  islandReason,
  nearWorks,
  islandColor,
} from '../lib/islands'
import { exploreRoute, exploreStats } from '../lib/atlasJourney'
import { resumeRoute, type AtlasMemory } from '../lib/atlasMemory'
import { workTitle, path, category, categories } from '../lib/gallery'
import type { Art } from '../lib/engine'
import type { Tools } from './ui'
import AtlasPrint from './AtlasPrint'
import AtlasMap, { type Areas } from './AtlasMap'
import './atlas.css'

type Props = {
  tools: Tools
  items: Art[]
  likes: string[]
  seen: string[]
  memory: AtlasMemory
  local: boolean
  update: (edit: (old: AtlasMemory) => AtlasMemory) => void
  save: (ids: string[], name: string, note: string, book: boolean) => void
  camp?: () => void
  classic: () => void
  browse: () => void
}
const trans = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const heading = (a: Art, zh: boolean) => workTitle(a, zh)
const up = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'start' })
type Zone = Areas['zones'][number]
function RegionGallery({
  area,
  choose,
  back,
  zh,
  active,
  scope,
}: {
  area: Zone
  active: string
  zh: boolean
  choose: (a: Art) => void
  back: () => void
  scope: 'all' | 'fresh' | 'liked'
}) {
  const t = trans(zh)
  const [mode, setMode] = useState(scope)
  const [cat, setCat] = useState('')
  const [q, query] = useState('')
  const results = area[mode].filter(
    (a) =>
      (!cat || a.cat === cat) &&
      [a.credit, workTitle(a, true), workTitle(a, false)]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  const liked = new Set(area.liked.map((a) => a.id))
  const visited = new Set(area.visited.map((a) => a.id))
  return (
    <div className="am-grid">
      <div className="am-flex am-grid-head">
        <button className="textBtn" onClick={back}>
          <ArrowLeft />
          {t('返回地图', 'Back to map')}
        </button>
        <b>
          {islandTitle(area.id, zh)} · {results.length}
        </b>
      </div>
      <div className="am-tools">
        <div className="am-filter" role="group" aria-label={t('筛选作品', 'Filter works')}>
          {(['all', 'fresh', 'liked'] as const).map((key, i) => (
            <button key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>
              {[t('全部', 'All'), t('待探索', 'Unseen'), t('喜欢', 'Liked')][i]} {area[key].length}
            </button>
          ))}
        </div>
        <label>
          <select
            aria-label={t('作品领域', 'Category')}
            value={cat}
            onChange={(e) => setCat(e.target.value)}
          >
            <option value="">{t('全部领域', 'All fields')}</option>
            {categories
              .filter((c) => area.all.some((a) => a.cat === c))
              .map((c) => (
                <option key={c} value={c}>
                  {category(c, zh)}
                </option>
              ))}
          </select>
          <ChevronDown />
        </label>
        <label className="am-search">
          <Search />
          <input
            type="search"
            value={q}
            onChange={(e) => query(e.target.value)}
            placeholder={t('作品名或作者', 'Title or artist')}
            aria-label={t('搜索本区作品', 'Search this region')}
          />
        </label>
      </div>
      {results.length ? (
        <div className="am-photos" key={mode + cat + q}>
          {results.map((a) => (
            <button
              key={a.id}
              aria-label={t('选择作品 ', 'Select work ') + heading(a, zh)}
              aria-pressed={a.id === active}
              onClick={() => choose(a)}
            >
              <img src={path(a)} loading="lazy" alt="" />
              {liked.has(a.id) ? (
                <i>
                  <Heart fill="currentColor" />
                </i>
              ) : visited.has(a.id) ? (
                <i>
                  <Eye />
                </i>
              ) : null}
              <span>{heading(a, zh)}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="am-empty">
          <p>{t('这个范围内暂无作品。', 'No works match these filters.')}</p>
          <button
            className="outline"
            onClick={() => {
              setCat('')
              setMode('all')
              query('')
            }}
          >
            {t('查看本区全部作品', 'Show all in region')}
          </button>
        </div>
      )}
    </div>
  )
}

function Footnote({
  stats,
  zh,
  choose,
}: {
  stats: Areas
  zh: boolean
  choose: (id: number) => void
}) {
  const t = trans(zh)
  const names = stats.favorites
    .slice(0, 2)
    .map((id) => islandTitle(id, zh))
    .join(t('、', ' & '))
  return (
    <section className="am-foot">
      <div>
        <h2>{t('我的偏好分布', 'My taste by region')}</h2>
        <p>
          {stats.favorites.length === 1
            ? t(
                '你喜欢的作品中，有 ' +
                  stats.zones[stats.favorites[0]].liked.length +
                  ' 件来自「' +
                  names +
                  '」，比其他风格区多。',
                names + ' leads with ' + stats.zones[stats.favorites[0]].liked.length + ' likes.',
              )
            : stats.favorites.length
              ? t(
                  names +
                    (stats.favorites.length > 2 ? '等 ' + stats.favorites.length + ' 个区' : '') +
                    '的喜欢数最多，每区 ' +
                    stats.zones[stats.favorites[0]].liked.length +
                    ' 件。',
                  names +
                    (stats.favorites.length > 2 ? ' and others' : '') +
                    ' lead with ' +
                    stats.zones[stats.favorites[0]].liked.length +
                    ' liked per region.',
                )
              : t(
                  '收藏作品或完成审美测试后，这里会标出你偏爱的风格。',
                  'Save works or finish the taste test to reveal your favorite regions.',
                )}
        </p>
        <p>
          {stats.unexplored.length
            ? t(
                '还有 ' +
                  stats.unexplored.length +
                  ' 个风格区没去过。可以先看看「' +
                  islandTitle(stats.unexplored[0], zh) +
                  '」。',
                stats.unexplored.length +
                  ' regions still unexplored. Try ' +
                  islandTitle(stats.unexplored[0], zh) +
                  '.',
              )
            : t('你已探索所有可见的风格区。', 'You have visited every available region.')}
        </p>
      </div>
      <div className="am-bars">
        {stats.zones
          .filter((z) => z.all.length)
          .map((z) => (
            <button
              key={z.id}
              onClick={() => choose(z.id)}
              aria-label={
                islandTitle(z.id, zh) +
                t('，喜欢 ', ', liked ') +
                z.liked.length +
                t('，已探索 ', ', explored ') +
                z.visited.length +
                '/' +
                z.all.length
              }
            >
              <span>{islandTitle(z.id, zh)}</span>
              <span className="am-track">
                <i
                  style={{
                    width: (100 * z.visited.length) / z.all.length + '%',
                    background: islandColor(z.id),
                  }}
                />
              </span>
              <span>
                {z.visited.length}/{z.all.length}
              </span>
              <span>
                <Heart fill={z.liked.length ? 'currentColor' : 'none'} />
                {z.liked.length}
              </span>
            </button>
          ))}
      </div>
    </section>
  )
}

export default function Atlas({
  camp,
  items,
  likes,
  seen,
  tools,
  memory,
  local,
  update,
  save,
  browse,
  classic,
}: Props) {
  const { zh } = tools,
    t = trans(zh)
  const allSeen = [...seen, ...memory.visits]
  const stats = useMemo(
    () => exploreStats(items, likes, allSeen),
    [items, likes, seen, memory.visits],
  )
  const regions = stats.zones.filter((z) => z.all.length)
  const [where, setWhere] = useState<number>()
  const [focus, point] = useState('')
  const [footprints, view] = useState(false)
  const [grid, show] = useState<'all' | 'liked' | 'fresh'>()
  const [print, preview] = useState(false)
  const chart = useRef<HTMLDivElement>(null),
    side = useRef<HTMLElement>(null),
    trail = useRef<HTMLElement>(null)
  const area =
    regions.find((z) => z.id === where) ??
    regions.find((z) => stats.favorites.includes(z.id)) ??
    regions[0]
  const current =
    area?.all.find((a) => a.id === focus) ??
    (area && islandCover(footprints && area.liked.length ? area.liked : area.all))
  const resumed = resumeRoute(memory, items)
  const planned = !!resumed.route.length
  const seed = planned ? resumed.seed : undefined
  const stops = planned
    ? resumed.route
    : exploreRoute(items, likes, allSeen, undefined, memory.variant)
  const stamps = new Set(stats.visited.map((a) => a.id))
  const completed = stops.filter((a) => stamps.has(a.id)).length
  const near = current ? nearWorks(current, items, 4) : []
  const visible = regions.length - stats.unexplored.length
  const choose = (id: number, fromFoot = false) => {
    setWhere(id)
    point('')
    show(undefined)
    if (fromFoot) up(chart.current)
    else if (window.matchMedia('(max-width: 850px)').matches) up(side.current)
  }
  const switchTo = (a: Art) => {
    if (islandOf(a) !== area.id) show(undefined)
    setWhere(islandOf(a))
    point(a.id)
    if (window.matchMedia('(max-width: 850px)').matches) up(side.current)
  }
  const inspect = (a: Art, deck: Art[]) => {
    if (!planned && stops.some((x) => x.id === a.id))
      update((old) => ({ ...old, route: stops.map((x) => x.id), seed: undefined }))
    tools.open(a, deck)
  }
  function refresh(start?: Art, alternate = false) {
    let variant = alternate ? (memory.variant + 1) % 1000000 : 0
    let next = exploreRoute(items, likes, allSeen, start, variant)
    if (alternate && next.map((x) => x.id).join() === stops.map((x) => x.id).join()) {
      for (let i = 0; i < 8; i++) {
        variant = (variant + 1) % 1000000
        next = exploreRoute(items, likes, allSeen, start, variant)
        if (next.map((x) => x.id).join() !== stops.map((x) => x.id).join()) break
      }
    }
    if (!next.length) return
    update((old) => ({ ...old, variant, route: next.map((x) => x.id), seed: start?.id }))
    if (!alternate) up(trail.current)
  }
  if (!current)
    return (
      <main className="wrap am-root">
        <h1>{t('审美探索地图', 'Taste atlas')}</h1>
        <div className="am-empty">
          <p>
            {t(
              '当前偏好设置下没有可见作品。',
              'There are no visible works with your current exclusions.',
            )}
          </p>
          <button className="outline" onClick={browse}>
            {t('浏览图库', 'Browse gallery')}
          </button>
        </div>
      </main>
    )
  const saved = tools.saved.includes(current.id)
  const targetName = islandTitle(area.id, zh)
  const canStart = stats.fresh.some((a) => a.id !== current.id)
  const toggleView = (next: boolean) => {
    view(next)
    show(undefined)
  }
  const openArea = (mode: 'all' | 'liked' | 'fresh') => {
    show(mode)
    up(chart.current)
  }
  const showFiltered = (scope: 'liked' | 'fresh') => {
    const target =
      scope === 'liked'
        ? stats.zones[stats.favorites[0]]
        : (stats.zones[stats.unexplored[0]] ?? regions.find((r) => r.fresh.length))
    if (target) {
      setWhere(target.id)
      point(target[scope][0].id)
      openArea(scope)
    } else {
      toggleView(true)
      up(chart.current)
    }
  }
  const favorite = stats.favorites.includes(area.id)
  const routeName = stops.length
    ? islandTitle(islandOf(stops[0]), zh) + ' · ' + islandTitle(islandOf(stops.at(-1)!), zh)
    : ''
  return (
    <main className="wrap am-root">
      <div className="am-title am-flex">
        <div>
          <h1>{t('审美探索地图', 'Taste atlas')}</h1>
          <p>
            {t(
              items.length +
                ' 件作品按色彩、光影和细节分成 ' +
                regions.length +
                ' 个风格区。选一处，看看附近的作品。',
              items.length +
                ' works grouped into ' +
                regions.length +
                ' regions by color, light and detail. Pick a region to explore.',
            )}
          </p>
        </div>
        <div className="am-totals">
          <button
            onClick={() => {
              toggleView(true)
              up(chart.current)
            }}
          >
            <b>
              {visible}
              <small> / {regions.length}</small>
            </b>
            {t('去过的区域', 'Regions visited')}
          </button>
          <button onClick={() => showFiltered('liked')}>
            <b>{stats.liked.length}</b>
            {t('喜欢的作品', 'Liked')}
          </button>
          <button onClick={() => showFiltered('fresh')}>
            <b>{stats.fresh.length}</b>
            {t('待探索作品', 'Unseen')}
          </button>
        </div>
      </div>
      {!local && (
        <p role="alert">
          {t(
            '浏览器无法写入本机存储，当前足迹仅在本次打开期间有效。',
            'Local storage unavailable. This visit lasts only for the current session.',
          )}
        </p>
      )}
      <div className="am-layout" ref={chart}>
        <div className="am-left">
          <div className="am-flex am-toolbar">
            <div role="group" aria-label={t('地图视图', 'Atlas view')} className="am-tabs">
              <button aria-pressed={!footprints} onClick={() => toggleView(false)}>
                <MapIcon />
                {t('风格地图', 'Regions')}
              </button>
              <button aria-pressed={footprints} onClick={() => toggleView(true)}>
                <Footprints />
                {t('我的足迹', 'My visits')}
              </button>
            </div>
            <button className="textBtn" onClick={classic}>
              <ChartScatter />
              {t('作品散点图', 'Scatterplot')}
            </button>
          </div>
          {grid ? (
            <RegionGallery
              key={area.id + grid}
              area={area}
              active={current.id}
              back={() => show(undefined)}
              choose={switchTo}
              scope={grid}
              zh={zh}
            />
          ) : (
            <AtlasMap
              stats={stats}
              zh={zh}
              choose={choose}
              active={area.id}
              footprints={footprints}
            />
          )}
          {!grid && (
            <div className="am-under">
              {footprints ? (
                <>
                  <span>
                    <Eye />
                    {t('已探索 / 全部', 'Explored / total')}
                  </span>
                  <span>
                    <Heart />
                    {t('喜欢数最多的区域', 'Most liked')}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    <i className="am-cold" />
                    {t('偏冷', 'Cooler')}
                  </span>
                  <span className="am-ruler" />
                  <span>
                    {t('偏暖', 'Warmer')}
                    <i className="am-warm" />
                  </span>
                </>
              )}
              <button className="textBtn" onClick={() => up(trail.current)}>
                <Route />
                {t('查看探索路线', 'View route')}
              </button>
            </div>
          )}
        </div>
        <aside
          className="am-panel"
          style={{ '--a-color': islandColor(area.id) } as CSSProperties}
          ref={side}
          aria-label={t('风格区详情', 'Region details')}
        >
          <div className="am-flex am-info">
            <span>
              <i />
              {t('风格区', 'Region')} · {area.all.length}
              {t(' 件', ' works')}
            </span>
            <button className="textBtn am-return" onClick={() => up(chart.current)}>
              <MapIcon />
              {grid ? t('选作品', 'Works') : t('选区域', 'Map')}
            </button>
            <span>
              {favorite
                ? t('偏好集中区', 'Most liked')
                : !area.visited.length
                  ? t('尚未探索', 'Unexplored')
                  : t('已探索 ', 'Explored ') + area.visited.length + '/' + area.all.length}
            </span>
          </div>
          <h2 aria-live="polite">{targetName}</h2>
          <p>{islandText(area.id, zh)}</p>
          <div className="am-view">
            <button
              aria-label={t('放大查看 ', 'View ') + heading(current, zh)}
              onClick={() => inspect(current, area.all)}
            >
              <img
                src={path(current)}
                alt={heading(current, zh)}
                style={{ objectPosition: current.id === 'r127571' ? '50% 16%' : undefined }}
              />
              <i>
                <Maximize2 />
              </i>
            </button>
            <button
              aria-label={
                saved ? t('移出收藏', 'Remove from saved') : t('收藏这件作品', 'Save this work')
              }
              aria-pressed={saved}
              onClick={() => {
                setWhere(area.id)
                point(current.id)
                tools.toggle(current)
              }}
            >
              <Heart fill={saved ? 'currentColor' : 'none'} />
            </button>
          </div>
          <div className="am-flex am-caption">
            <b title={heading(current, zh)}>{heading(current, zh)}</b>
            <span>
              {current.palette.slice(0, 5).map((color, i) => (
                <button
                  key={i}
                  style={{ backgroundColor: color }}
                  title={color}
                  aria-label={t('探索颜色 ', 'Explore color ') + color}
                  onClick={() => tools.colors?.(color)}
                />
              ))}
            </span>
          </div>
          {near.length > 0 && (
            <div className="am-neighbors">
              <p>{t('相似作品', 'Similar works')}</p>
              <div>
                {near.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => switchTo(a)}
                    title={islandReason(current, a, zh)}
                    aria-label={
                      t('切换到 ', 'Switch to ') +
                      heading(a, zh) +
                      ' · ' +
                      islandReason(current, a, zh)
                    }
                  >
                    <img alt="" src={path(a)} />
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="am-controls">
            <button className="primary" disabled={!canStart} onClick={() => refresh(current)}>
              <Route />
              {t('从这件出发', 'Start here')}
            </button>
            <button className="outline" onClick={() => openArea('all')}>
              <LayoutGrid />
              {t('本区作品', 'All in region')}
            </button>
          </div>
        </aside>
      </div>
      {footprints && <Footnote stats={stats} choose={(id) => choose(id, true)} zh={zh} />}
      <section ref={trail} className="am-trail" aria-label={t('探索路线', 'Discovery route')}>
        <div className="am-flex am-lead">
          <h2>
            {t('探索路线', 'Discovery route')}{' '}
            {!!stops.length && (
              <small>
                {completed} / {stops.length}
                {t(' 已探索', ' explored')}
              </small>
            )}
          </h2>
          {stops.length > 0 && (
            <div className="am-actions">
              <button
                className="textBtn"
                disabled={!stats.fresh.some((a) => a.id !== seed?.id && !stops.includes(a))}
                onClick={() => refresh(seed, true)}
              >
                <Shuffle />
                {t('换一条', 'Shuffle')}
              </button>
              <button
                className="outline"
                onClick={() =>
                  save(
                    stops.map((a) => a.id),
                    t('地图漫游', 'Taste atlas') + ' · ' + islandTitle(islandOf(stops.at(-1)!), zh),
                    routeName,
                    false,
                  )
                }
              >
                <BookMarked />
                {t('存入灵感板', 'Save to board')}
              </button>
              <button className="primary" onClick={() => preview(true)}>
                <ImageDown />
                {t('导出路线卡', 'Export route')}
              </button>
            </div>
          )}
        </div>
        {stops.length ? (
          <>
            <p className="am-explain" aria-live="polite">
              {seed ? (
                <>
                  {t('从「', 'Starting at “')}
                  {heading(seed, zh)}
                  {t('」出发。', '”. ')}
                  <button onClick={() => refresh(undefined)}>
                    {t('改用默认起点', 'Use default start')}
                  </button>
                </>
              ) : planned ? (
                t(
                  '继续上次的路线，打开作品就能记录足迹。',
                  'Resume your route. Open a work to record a visit.',
                )
              ) : stats.liked.length ? (
                t(
                  '从你偏爱的画面出发，逐步去看没探索过的作品。',
                  'Start near your favorites and branch out to unseen works.',
                )
              ) : (
                t(
                  '先从一件代表作开始，沿途看看色彩和光线如何变化。',
                  'Start with a representative work and follow changes in color and light.',
                )
              )}
            </p>
            <ol className="am-stops">
              {stops.map((a, i) => {
                const prev = stops[i - 1] ?? seed
                return (
                  <li key={a.id}>
                    <button
                      className="am-stop"
                      onClick={() => inspect(a, stops)}
                      aria-label={
                        t('探索第 ', 'Open stop ') + (i + 1) + t(' 站 ', ' ') + heading(a, zh)
                      }
                    >
                      <span className="am-stop-img">
                        <img alt="" src={path(a)} />
                        <b>{String(i + 1).padStart(2, '0')}</b>
                        {stamps.has(a.id) && (
                          <i>
                            <Check />
                            {t('已探索', 'Seen')}
                          </i>
                        )}
                      </span>
                      <span className="am-stop-text">{heading(a, zh)}</span>
                      <span className="am-reason">
                        {prev ? islandReason(prev, a, zh) : category(a.cat, zh)}
                      </span>
                    </button>
                    <button
                      className="am-locate textBtn"
                      onClick={() => {
                        show(undefined)
                        switchTo(a)
                        up(chart.current)
                      }}
                    >
                      <MapPin />
                      {islandTitle(islandOf(a), zh)}
                    </button>
                  </li>
                )
              })}
            </ol>
          </>
        ) : (
          <p>
            {t(
              '你已探索所有可见作品。进入风格区可以重看喜欢的作品。',
              'You have explored all available works. Revisit favorites in any region.',
            )}
          </p>
        )}
      </section>
      {camp && (
        <div className="ct-bridge">
          <div>
            <h2>{t('七日审美训练营', 'Seven days of seeing')}</h2>
            <p>
              {t(
                '从你的偏好和没去过的风格区里选图，每天练习观察一种画面特征。',
                'Practice a visual skill each day with familiar styles and regions you haven’t visited.',
              )}
            </p>
          </div>
          <button className="outline" onClick={camp}>
            {t('进入训练营', 'Open practice')}
          </button>
        </div>
      )}
      <details className="am-note">
        <summary>{t('地图和足迹如何计算？', 'How do regions and visits work?')}</summary>
        <p>
          {t(
            '地图按饱和度、冷暖、亮度、细节、明暗对称度和主色聚类。区域位置概括整体趋势，轮廓只作示意。点击作品散点图，可按语义相似度或冷暖与亮度逐件查看。',
            'Regions group works by visual traits and palette. Positions show broad tendencies. Boundaries are illustrative. The scatterplot groups individual works by semantic similarity or warmth and light.',
          )}
        </p>
        <p>
          {t(
            '「喜欢」来自审美测试中选中的作品、收藏和计入偏好的灵感板。「已探索」还包括测试里见过的作品、这次浏览打开的作品和地图足迹，按作品去重。隐藏和屏蔽的作品不参与统计与推荐。',
            'Likes include test choices, saves and boards used for taste. Exploration also counts works shown in tests, opened this session or visited in this map. Hidden and muted works are excluded.',
          )}
        </p>
        <p>
          {t(
            '地图足迹和进行中的路线仅保存在本浏览器，不随账号同步或偏好备份迁移。可将路线存入灵感板以便备份。',
            'Map visits and the current route are local to this browser and excluded from sync and profile backups. Save a route as a board to include it in your backup.',
          )}
        </p>
      </details>
      {print && stops.length > 0 && (
        <AtlasPrint works={stops} zh={zh} close={() => preview(false)} />
      )}
    </main>
  )
}
