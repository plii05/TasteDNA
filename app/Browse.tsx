'use client'
import { useEffect, useMemo, useState, useRef, useSyncExternalStore } from 'react'
import { exploring, exploreFeed, type HorizonPrefs } from '../lib/horizonSettings'
import { Compass, PanelsRightBottom } from 'lucide-react'
import { FeedbackStrip, type FeedbackActions } from './Feedback'
import { learnFeed } from '../lib/feedbackRank'
import { withoutRatedViews } from '../lib/feedbackView'
import { rankV3, type Focus } from '../lib/rankV3'
import { RankGuide, RankWhy } from './RankGuide'
import { trialArm, activePulse, subscribePulse } from '../lib/pulseRecorder'
import { usePulseGrid } from './usePulseGrid'
import { PulseStrip } from './Pulse'
import SessionLab from './SessionLab'
import Persona from './Persona'
import Tuning from './Tuning'
import { eligible } from '../lib/recipes'
import { readTune, rerank, tuned, type Tune } from '../lib/tuning'
import { recentPreference } from '../lib/recent'
import { interests } from '../lib/interests'
import ColorSearch from './ColorSearch'
import { applyTextFilters, searchLabel, withoutTerm, rankTitleMatches } from '../lib/searchResults'
import './search.css'
import { matchColor } from '../lib/colorMatch'
import { newImages, newCategories } from '../lib/samples'
import {
  Link2,
  GalleryHorizontal,
  Settings2,
  BookOpen,
  SwatchBook,
  PanelsTopLeft,
  LayoutGrid,
  GalleryVerticalEnd,
  Palette as Inks,
  Maximize2,
  Minimize2,
} from 'lucide-react'
import { refine, type Constraints } from '../lib/edits'
import Evidence from './Evidence'
import QuickPicks from './QuickPicks'
import { Discovery, ManageFeed } from './Discovery'
import { discover, type DiscoveryMode } from '../lib/discovery'
import { profilePDF } from '../lib/profileExport'
import { savePDF } from '../lib/pdf'
import { tasteCode } from '../lib/friends'
import {
  ChartNoAxesColumn,
  History,
  UsersRound,
  Camera,
  RotateCcw,
  Search,
  X,
  Download,
  SlidersHorizontal,
  Heart,
  Map,
  Images,
  Blend,
  Bookmark,
  Sparkles,
  Plus,
  Check,
  EyeOff,
} from 'lucide-react'
import {
  all,
  byId,
  category,
  workTitle,
  attribution,
  details,
  categories,
  desc,
  axes,
  tags,
  label,
  path,
  blend,
  byVector,
  proto,
  interpretSearch,
  vectors,
  profileWords,
  strongest,
  style,
  personalized,
} from '../lib/gallery'
import { match, type Art, type Cat, type Vote } from '../lib/engine'
import { Grid, Palette, Dialog, Mark, ShelfButton, type Tools } from './ui'
import TasteMap from './Map'
import { poster } from '../lib/poster'
import type { Board } from './Boards'
import { boardColors } from '../lib/poster'
import { boardLimit, type Entry } from '../lib/archive'
import { useCatalog } from './useCatalog'
import { api } from '../lib/api'

export type BrowseState = Constraints & {
  contact?: boolean
  color?: string
  added?: boolean
  cat: Cat | ''
  q: string
  refId: string
  mode: 'mix' | 'browse' | 'map'
}
export const initial: BrowseState = { cat: '', q: '', refId: '', mode: 'browse' }
const pool = [...all].sort((a, b) => Math.sin(+a.id.slice(1) * 13) - Math.sin(+b.id.slice(1) * 13))
export function Explore({
  atlas,
  visibleMap,
  assistant,
  mood,
  reference,
  likes,
  seen,
  tools,
  filter,
  set,
}: {
  tools: Tools
  atlas?: () => void
  visibleMap?: string[]
  likes: string[]
  seen: string[]
  reference: () => void
  mood?: (ids: string[]) => void
  assistant?: (query: string) => void
  filter: BrowseState
  set: (d: BrowseState) => void
}) {
  const { zh: z, open } = tools
  const { cat, q, mode, refId } = filter
  const [a, first] = useState('vintage'),
    [b, second] = useState('minimal'),
    [weight, ratio] = useState(40)
  const t = (cn: string, en: string) => (z ? cn : en)
  const parts = useMemo(() => interpretSearch(q), [q])
  const { include: keys, exclude, vector, required, blocked, unmatched } = parts
  const direct = !!(required.length || blocked.length)
  const recognized = !!vector || direct
  const filtered = applyTextFilters(
    pool.filter((x) => (!cat || x.cat === cat) && (!filter.added || newImages.has(x.id))),
    parts,
  )
  const posterQuery = /海报|\bposters?\b/i.test(q)
  const suggestions = posterQuery
    ? [
        t('留白 竖图', 'Minimal portrait'),
        t('咖啡店', 'Café'),
        t('黑白 建筑', 'Monochrome architecture'),
      ]
    : [
        t('海边 日落', 'Beach sunset'),
        t('室内 暖色 横图', 'Warm horizontal interiors'),
        t('复古街头，不要霓虹', 'Vintage street without neon'),
      ]
  const narrow = !!(filter.shape || filter.tone || filter.savedOnly || filter.fresh)
  const [refining, more] = useState(narrow)
  const ref = byId[refId]
  const query = ref
    ? vectors[ref.id]
    : mode === 'mix'
      ? blend(proto[a], proto[b], weight / 100)
      : vector
  let items = query
    ? byVector(
        filtered.filter((x) => x !== ref),
        query,
      )
    : q.trim() && !recognized
      ? []
      : filtered
  const limited = !!(vector || ref) && mode !== 'mix'
  // Send only known concepts or a gallery ID, never raw input, files or private photos.
  const remote = useCatalog(
    '/search',
    tools.server?.available &&
      !filter.added &&
      !exclude.length &&
      !direct &&
      mode !== 'map' &&
      (!q.trim() || keys.length || ref)
      ? {
          concepts: mode === 'mix' ? [a, b] : keys,
          image_id: refId || null,
          category: cat || null,
          weight: mode === 'mix' ? weight / 100 : null,
          limit: !narrow && mode === 'browse' && (keys.length || refId) ? 24 : all.length,
        }
      : null,
  )
  if (remote?.items) items = remote.items
  if (mode === 'map' && visibleMap) {
    const visible = new Set(visibleMap)
    items = items.filter((a) => visible.has(a.id))
  }
  if (narrow) items = refine(items, filter, tools.saved, seen)
  if (limited) items = items.slice(0, 24)
  if (keys.length && mode === 'browse' && !ref) items = rankTitleMatches(items, keys)
  if (filter.color && mode === 'browse') items = matchColor(items, filter.color)
  const choices = Object.keys(proto)
  const options = (v: string, o: string, fn: (s: string) => void) => (
    <div className="select">
      <select aria-label={t('混合风格', 'Style')} value={v} onChange={(e) => fn(e.target.value)}>
        {choices.map((k) => (
          <option key={k} value={k} disabled={o === k}>
            {label(k, z)}
          </option>
        ))}
      </select>
    </div>
  )
  return (
    <main className="wrap inner">
      <div className="between intro">
        <h1>{t('风格探索', 'Explore styles')}</h1>
        <div className="switch">
          {(['browse', 'mix', 'map'] as const).map((m, i) => (
            <button
              key={m}
              className={m === mode ? 'selected' : ''}
              onClick={() =>
                m === 'map' && atlas && !cat ? atlas() : set({ cat, mode: m, q: '', refId: '' })
              }
            >
              {[<Images key={0} />, <Blend key={1} />, <Map key={2} />][i]}
              {[t('图库', 'Gallery'), t('风格混合', 'Remix'), t('审美地图', 'Map')][i]}
            </button>
          ))}
        </div>
      </div>
      {mode === 'browse' &&
        (ref ? (
          <div className="search">
            <img src={path(ref)} alt="" />
            {t('与这件作品相似', 'Similar to this work')}
            <button onClick={() => set({ ...filter, refId: '' })}>
              <X />
            </button>
          </div>
        ) : (
          <>
            <div className="search">
              <Search />
              <input
                placeholder={t(
                  '搜索作品、作者、风格或场景，如「莫奈 油画」',
                  'Search artists, titles or styles, e.g. Monet oil painting',
                )}
                aria-label={t('搜索', 'Search')}
                maxLength={220}
                value={q}
                onChange={(e) => set({ ...filter, q: e.target.value })}
              />
              {q && (
                <button
                  aria-label={t('清空搜索', 'Clear search')}
                  onClick={() => set({ ...filter, q: '' })}
                >
                  <X />
                </button>
              )}
              <button
                className="ref-link textBtn"
                aria-label={t('以图找灵感', 'Find by photo')}
                onClick={reference}
              >
                <Camera />
                <span>{t('以图找灵感', 'Find by photo')}</span>
              </button>
            </div>
            <div
              className="examples"
              aria-label={t('搜索示例与颜色', 'Search examples and colors')}
            >
              {assistant && (
                <button onClick={() => assistant(q)}>
                  <Sparkles size={16} />
                  {t('审美助手找图', 'Taste assistant')}
                </button>
              )}
              {!q.trim() &&
                (z
                  ? ['莫奈 油画', '复古 海报', '咖啡 自然光', '海边 日落', '街头，不要霓虹']
                  : [
                      'Monet oil painting',
                      'Vintage poster',
                      'Coffee natural light',
                      'Beach sunset',
                      'Street without neon',
                    ]
                ).map((example) => (
                  <button key={example} onClick={() => set({ ...filter, q: example })}>
                    {example}
                  </button>
                ))}
              {tools.colors && (
                <button className="ed-jump" onClick={() => tools.colors!(filter.color || '')}>
                  <Inks />
                  {t('色彩漫游', 'Color journeys')}
                </button>
              )}
              <ColorSearch
                zh={z}
                value={filter.color || ''}
                onChange={(color) => set({ ...filter, color })}
              />
            </div>
            {filter.color && q.trim() && recognized && (
              <p className="note">
                {t(
                  '在文字匹配结果中按颜色接近程度排序。',
                  'Text matches are ordered by color similarity.',
                )}
              </p>
            )}
            {q.trim() && recognized && (
              <div
                className="search-cues"
                aria-label={t('已识别条件', 'Search criteria')}
                role="group"
              >
                {(
                  [
                    [t('筛选', 'Filter'), required],
                    [t('相近画面', 'Similar to'), keys],
                    [t('排除', 'Exclude'), blocked],
                    [t('减少相似画面', 'Less like'), exclude],
                  ] as const
                ).map(
                  ([title, group]) =>
                    group.length > 0 && (
                      <div key={title}>
                        <span>{title}</span>
                        {group.map((key) => {
                          const name = searchLabel(key, z)
                          return (
                            <button
                              key={key}
                              className={
                                exclude.includes(key) || blocked.includes(key) ? 'search-minus' : ''
                              }
                              aria-label={
                                t('移除条件', 'Remove criterion') + ' · ' + title + ' · ' + name
                              }
                              onClick={() => set({ ...filter, q: withoutTerm(parts, key, z) })}
                            >
                              {name}
                              <X aria-hidden />
                            </button>
                          )
                        })}
                      </div>
                    ),
                )}
                {!!unmatched.length && (
                  <p role="status">
                    {t('未纳入搜索', 'Not used in this search') + ' · ' + unmatched.join(' / ')}
                  </p>
                )}
              </div>
            )}
          </>
        ))}
      {mode === 'mix' && (
        <div className="mixer">
          <p>
            {t(
              '选择两种风格，移动滑块，寻找两者之间的画面。',
              'Choose two styles, then blend them to discover images in between.',
            )}
          </p>
          <div className="mixrow">
            {options(a, b, first)}
            <strong>{100 - weight}%</strong>
            <input
              type="range"
              aria-label={t('第二种风格权重', 'Second style weight')}
              min={0}
              max={100}
              value={weight}
              onChange={(e) => ratio(+e.target.value)}
            />
            <strong>{weight}%</strong>
            {options(b, a, second)}
          </div>
        </div>
      )}
      <div className="filters">
        {(['', ...categories] as (Cat | '')[]).map((c) => (
          <button
            key={c}
            className={c === cat ? 'active' : ''}
            onClick={() =>
              set({ ...filter, cat: c, added: c && !newCategories.has(c) ? false : filter.added })
            }
          >
            {c ? category(c, z) : t('全部', 'All')}
          </button>
        ))}
        {mode === 'browse' && !ref && (
          <button
            className={'restore new-only' + (filter.added ? ' active' : '')}
            aria-pressed={!!filter.added}
            onClick={() =>
              set({
                ...filter,
                cat: cat && !newCategories.has(cat) ? '' : cat,
                added: !filter.added,
              })
            }
          >
            {filter.added && <Check size={15} />}
            {t('只看新增', 'New only')} · {newImages.size}
          </button>
        )}
      </div>
      {mode !== 'map' && (
        <>
          <div className="ed-gridbar">
            <div className="actions">
              <button className="textBtn" aria-expanded={refining} onClick={() => more(!refining)}>
                <SlidersHorizontal />
                {t('精细筛选', 'Filters')}
                {narrow
                  ? ' · ' +
                    [filter.shape, filter.tone, filter.savedOnly, filter.fresh].filter(Boolean)
                      .length
                  : ''}
              </button>
              {tools.immerse && !!items.length && (
                <button
                  className="textBtn"
                  onClick={() => tools.immerse?.(items, items[0], t('风格探索', 'Explore styles'))}
                >
                  <GalleryHorizontal />
                  {t('沉浸看展', 'Immersive gallery')}
                </button>
              )}
              {mood && !!items.length && (
                <button
                  className="textBtn"
                  onClick={() =>
                    mood(
                      items
                        .filter((a) => !visibleMap || visibleMap.includes(a.id))
                        .slice(0, 6)
                        .map((a) => a.id),
                    )
                  }
                >
                  <PanelsRightBottom />
                  {t('制作灵感板', 'Make moodboard')}
                </button>
              )}
              <span aria-live="polite">
                {items.length}
                {t(' 张作品', ' works')}
              </span>
            </div>
            <div className="actions">
              {narrow && (
                <button
                  className="textBtn"
                  onClick={() =>
                    set({
                      ...filter,
                      shape: undefined,
                      tone: undefined,
                      savedOnly: false,
                      fresh: false,
                    })
                  }
                >
                  {t('重置筛选', 'Reset filters')}
                </button>
              )}
              <button
                className="textBtn"
                title={t('切换布局', 'Change layout')}
                aria-pressed={!!filter.contact}
                onClick={() => set({ ...filter, contact: !filter.contact })}
              >
                {filter.contact ? <GalleryVerticalEnd /> : <LayoutGrid />}
                {filter.contact ? t('原比例', 'Original') : t('方格', 'Squares')}
              </button>
            </div>
          </div>
          {refining && (
            <div className="ed-refine">
              <div className="actions">
                <span>{t('画幅', 'Format')}</span>
                {(['tall', 'wide', 'square'] as const).map((k, i) => (
                  <button
                    key={k}
                    aria-pressed={filter.shape === k}
                    onClick={() => set({ ...filter, shape: filter.shape === k ? undefined : k })}
                  >
                    {(z ? ['竖图', '横图', '近方形'] : ['Portrait', 'Landscape', 'Square'])[i]}
                  </button>
                ))}
              </div>
              <div className="actions">
                <span>{t('色调', 'Tone')}</span>
                {(['dark', 'light', 'cool', 'warm'] as const).map((k, i) => (
                  <button
                    key={k}
                    aria-pressed={filter.tone === k}
                    onClick={() => set({ ...filter, tone: filter.tone === k ? undefined : k })}
                  >
                    {(z ? ['暗调', '明亮', '冷色', '暖色'] : ['Dark', 'Light', 'Cool', 'Warm'])[i]}
                  </button>
                ))}
              </div>
              <div className="actions">
                <span>{t('范围', 'Scope')}</span>
                <button
                  aria-pressed={!!filter.savedOnly}
                  onClick={() => set({ ...filter, savedOnly: !filter.savedOnly, fresh: false })}
                >
                  {t('只看收藏', 'Saved only')}
                </button>
                <button
                  aria-pressed={!!filter.fresh}
                  onClick={() => set({ ...filter, fresh: !filter.fresh, savedOnly: false })}
                >
                  {t('发现新图', 'Unseen')}
                </button>
              </div>
              <small>
                {filter.fresh
                  ? t(
                      '排除本次打开过、最近测试中出现、已隐藏和已收藏的作品。',
                      'Excludes this visit’s views, recent test images, hidden works and saves.',
                    )
                  : t(
                      '可叠加画幅和色调。点击作品上的加号，暂存到灵感夹。',
                      'Combine format and tone. Use the plus on an image to shortlist it.',
                    )}
              </small>
            </div>
          )}
        </>
      )}
      {remote && !remote.items && (
        <p role="status" className="note">
          {t(
            '检索服务暂时不可用，已改用本机图库。',
            'Search unavailable. Using the local gallery.',
          )}
        </p>
      )}
      {mode === 'map' ? (
        <>
          {atlas && (
            <button className="textBtn" style={{ marginBottom: 18 }} onClick={atlas}>
              <Map />
              {t('打开审美探索地图', 'Open taste atlas')}
            </button>
          )}
          <TasteMap items={items} zh={z} open={open} likes={likes} seen={seen} />
        </>
      ) : items.length ? (
        <Grid items={items} {...tools} contact={filter.contact} />
      ) : (
        <div className="noMatch search-empty">
          <p role="status">
            {q.trim() && !recognized && !ref
              ? posterQuery
                ? t(
                    '试试「复古 海报」浏览历史招贴，或搜索「留白 竖图」寻找海报底图。',
                    'Try “Vintage poster” to browse print designs or “Minimal portrait” for a poster background.',
                  )
                : t(
                    '暂时没识别出可用的搜索词。可以按场景、画幅和色调组合搜索，或用「不要」排除某个词。',
                    'No recognized terms yet. Try a scene, format or tone, or use “without” to exclude a term.',
                  )
              : t(
                  '没有同时满足这些条件的作品。可以移除一个条件，或换一组搜索词。',
                  'No work meets all these conditions. Remove a filter or try another search.',
                )}
          </p>
          <div className="tags">
            {recognized && (cat || narrow || filter.added) && (
              <button
                onClick={() => set({ ...initial, q, contact: filter.contact, color: filter.color })}
              >
                {t('仅保留搜索词', 'Keep search terms only')}
              </button>
            )}
            {suggestions.map((example) => (
              <button
                key={example}
                onClick={() => set({ ...initial, q: example, contact: filter.contact })}
              >
                {example}
              </button>
            ))}
            <button
              onClick={() => {
                set(initial)
                more(false)
              }}
            >
              {t('查看全部作品', 'Show all works')}
            </button>
          </div>
          <details>
            <summary>{t('查看风格与主题词', 'Browse styles and subjects')}</summary>
            <div className="tags">
              {Object.keys(proto).map((k) => (
                <button
                  key={k}
                  onClick={() => set({ ...initial, q: label(k, z), contact: filter.contact })}
                >
                  {label(k, z)}
                </button>
              ))}
            </div>
          </details>
        </div>
      )}
    </main>
  )
}

type Personal = { tools: Tools; positive: Art[]; target: number[] }
export function Feed({
  pickThree,
  recentIds = [],
  exploration,
  feedback,
  study,
  trackDetail,
  tuning,
  tune,
  tuneJump = 0,
  report,
  scene,
  refineTaste,
  testLabel,
  tools,
  positive,
  target,
  history,
  hidden,
  manage,
  apply,
  evaluate,
  muted,
  seen,
}: {
  pickThree?: () => void
  recentIds?: string[]
  exploration?: { prefs: HorizonPrefs; visits: string[]; manage: () => void }
  feedback?: FeedbackActions
  study?: () => void
  trackDetail?: (id: string, save: () => void) => void
  tuning?: Tune
  tune?: (t: Tune) => void
  tuneJump?: number
  report?: () => void
  scene?: () => void
  refineTaste?: () => void
  testLabel?: string
  history: Entry[]
  hidden: string[]
  evaluate?: () => void
  apply: (saved: string[], hidden: string[]) => void
  manage: (muted: string[], hidden: string[]) => void
  muted: string[]
  seen: string[]
} & Personal) {
  const [localTune, adjust] = useState(() => readTune(null))
  const currentTune = readTune(tuning ?? localTune, hidden, muted)
  const adjusting = tuned(currentTune)
  const tuneSection = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!tuneJump) return
    const tick = requestAnimationFrame(() =>
      tuneSection.current?.scrollIntoView({ block: 'start' }),
    )
    return () => cancelAnimationFrame(tick)
  }, [tuneJump])
  const [session, startSession] = useState<{ pool: Art[]; scope: string }>()
  const sessionScope = JSON.stringify([hidden, muted, tools.synced?.owner])
  useEffect(() => {
    if (session && session.scope !== sessionScope) startSession(undefined)
  }, [session, sessionScope])
  const [manual, set] = useState<number>()
  // Keep the list in place when returning from a lightbox. New views only
  // enter the order on a fresh visit or when explicitly applied.
  const [sample, setSample] = useState(recentIds)
  const [focus, setFocus] = useState<Focus>('auto')
  const [refreshed, refresh] = useState(false)
  const [why, explain] = useState<Art | null>(null)
  const [localOnly, preferLocal] = useState(false)
  const recording = useSyncExternalStore(subscribePulse, activePulse, () => false)
  const arm = useSyncExternalStore(subscribePulse, trialArm, () => undefined)
  const [mode, select] = useState<DiscoveryMode>('personal')
  const [seed, shuffle] = useState(71897)
  const [basis, setBasis] = useState('')
  const pickIds = positive
    .map((a) => a.id)
    .sort()
    .join(',')
  const groups = useMemo(
    () =>
      interests(
        pickIds
          .split(',')
          .filter(Boolean)
          .map((id) => byId[id]),
      ),
    [pickIds],
  )
  const recent = recentPreference(history, Date.now())
  const direction = groups.find((g) => g.keywords.join('/') === basis)
  const weighted = basis === 'recent' ? recent : null
  const customized = !!direction || !!weighted
  const profile = direction?.target ?? weighted?.target ?? target
  const references = direction ? direction.ids.map((id) => byId[id]) : positive
  const canRecord = !adjusting && !customized && mode === 'personal' && !muted.length
  useEffect(() => {
    if (basis && !customized) setBasis('')
  }, [basis, customized])
  const [cat, choose] = useState<Cat | ''>('')
  const sync = customized || localOnly ? undefined : tools.synced
  const applied =
    feedback?.store.memory.enabled && mode === 'personal' && !customized && !sync
      ? feedback.available
      : undefined
  const learning = !!applied?.length
  // Only the all-category local personal feed participates. Never mix exploration with trial arms.
  const mix =
    exploration &&
    exploring(exploration.prefs) &&
    mode === 'personal' &&
    !customized &&
    !cat &&
    !sync
      ? exploration.prefs
      : undefined
  const customRank = manual !== undefined || focus !== 'auto' || refreshed || learning || !!mix
  const eligibleStudy =
    !!positive.length && !!arm && canRecord && !cat && !customRank && !sync && !tools.synced
  const classic = eligibleStudy && arm === 'A'
  const d = manual ?? 35
  const pulse = usePulseGrid(
    adjusting || customized || customRank ? 'custom' : mode,
    eligibleStudy,
    JSON.stringify([
      cat,
      mode,
      d,
      seed,
      basis,
      currentTune.axes,
      currentTune.anchor,
      muted,
      arm,
      focus,
      sample,
      localOnly,
      applied?.map((row) => row.at),
      mix,
    ]),
    recording,
  )
  const [show, toggle] = useState(false)
  const z = tools.zh
  const t = (cn: string, en: string) => (z ? cn : en)
  const [consentOwner, allowRecording] = useState<string | null>(null)
  const record = canRecord && !!sync && consentOwner === sync.owner
  useEffect(() => {
    allowRecording(null)
  }, [sync?.owner, canRecord])
  const remote = useCatalog(
    '/recommendations',
    sync
      ? {
          revision: sync.revision,
          diversity: d / 100,
          category: cat || null,
          limit: all.length,
          record: !!tools.server?.activity && record,
        }
      : null,
    sync?.owner,
  )
  // Sliders re-order a fixed candidate list. Avoid rebuilding the diversity
  // ranking or re-running the semantic search on every pointer movement.
  const referenceIds = references.map((a) => a.id).join(',')
  const result = useMemo(() => {
    if (mode !== 'personal' || customized || sync) return null
    return rankV3({
      pool: all.filter((a) => !cat || a.cat === cat),
      target: profile,
      positive: eligible(references, hidden, muted),
      exclude: [...hidden, ...positive.map((a) => a.id), ...seen],
      muted,
      diversity: d / 100,
      history,
      focus,
      recentIds: withoutRatedViews(sample, applied ?? []),
    })
  }, [
    mode,
    customized,
    !!sync,
    cat,
    profile.join(','),
    referenceIds,
    hidden.join(','),
    pickIds,
    seen.join(','),
    muted.join(','),
    d,
    history,
    focus,
    sample,
    applied,
  ])
  const baseline = useMemo(() => {
    if (result && !classic) return result.items
    const ranked =
      remote?.items ??
      personalized(
        all.filter((a) => !cat || a.cat === cat),
        profile,
        references,
        [...hidden, ...positive.map((a) => a.id), ...seen],
        d / 100,
      )
    return discover(ranked, profile, references, mode, muted, seed)
  }, [
    result,
    classic,
    remote?.items,
    cat,
    profile.join(','),
    referenceIds,
    hidden.join(','),
    pickIds,
    seen.join(','),
    d,
    mode,
    muted.join(','),
    seed,
  ])
  const learned = useMemo(
    () => (learning && applied ? learnFeed(baseline, applied) : null),
    [baseline, applied, learning],
  )
  const v31 = learned?.items ?? baseline
  const expanded = useMemo(
    () =>
      mix && result
        ? exploreFeed(v31, positive, exploration?.visits ?? [], sample, hidden, muted, mix).ranking
        : undefined,
    [v31, result, mix, sample, exploration?.visits, pickIds, hidden.join(','), muted.join(',')],
  )
  const base = expanded?.items ?? v31
  const items = useMemo(
    () => rerank(base, profile, currentTune),
    [base, currentTune.axes.join(','), currentTune.anchor],
  )
  function log(art: Art, action: 'open' | 'save') {
    if (!sync || !record || !remote?.logId) return
    void api('/interactions', {
      method: 'POST',
      headers: { 'X-Profile-Owner': sync.owner },
      body: JSON.stringify({ recommendation_id: remote.logId, image_id: art.id, action }),
    }).catch(() => {})
  }
  if (session && session.scope === sessionScope)
    return <SessionLab pool={session.pool} tools={tools} exit={() => startSession(undefined)} />
  const sessionPool = result?.items.filter((a) => !tools.saved.includes(a.id)) ?? []
  return (
    <main className="wrap inner">
      <div className="between intro">
        <h1>{t('为你推荐', 'For you')}</h1>
        <div className="actions">
          {tools.immerse && items.length > 0 && (
            <button
              className="textBtn"
              onClick={() => tools.immerse?.(items, items[0], t('为你推荐', 'For you'))}
            >
              <GalleryHorizontal />
              {t('沉浸看展', 'Immersive gallery')}
            </button>
          )}
          {report && (
            <button className="textBtn" onClick={report}>
              <BookOpen />
              {t('审美报告', 'My report')}
            </button>
          )}
          {scene && (
            <button className="textBtn" onClick={scene}>
              <PanelsTopLeft />
              {t('场景推荐', 'Scene picks')}
            </button>
          )}
          {evaluate && (
            <button className="textBtn" onClick={evaluate}>
              <ChartNoAxesColumn />
              {t('推荐评测', 'Evaluation')}
            </button>
          )}
          <QuickPicks
            items={items}
            zh={z}
            target={profile}
            apply={(saved, hidden) => {
              for (const id of saved) log(byId[id], 'save')
              apply(saved, hidden)
            }}
          />
          {mode !== 'opposite' && (
            <button className="outline" aria-expanded={show} onClick={() => toggle(!show)}>
              <SlidersHorizontal />
              {t('探索度', 'Variety')} {d}%
            </button>
          )}
        </div>
      </div>
      {sessionPool.length > 6 && (
        <section className="td43">
          <header>
            <strong>{t('即时推荐实验', 'Live recommendations')}</strong>
            <button
              className="session-start"
              onClick={() => startSession({ pool: sessionPool, scope: sessionScope })}
            >
              {t('开始体验', 'Start session')}
            </button>
          </header>
          <p>
            {t(
              '每轮 6 张，先预热，再交替体验本机基础排序与即时学习。最多 7 轮，可随时结束。',
              'Six works per batch. Warm up, then compare local base and adaptive rankings for up to seven batches.',
            )}
          </p>
          <small>
            {t(
              '记录本页曝光、打开、收藏与反馈，退出即清空。收藏照常保留。实验不写入推荐研究。',
              'Views, opens, saves and feedback stay in this page until exit. Saves persist. This session is separate from the study.',
            )}
          </small>
        </section>
      )}
      {study && <PulseStrip zh={z} show={study} eligible={eligibleStudy} />}
      {exploration && (
        <div className="hz32-strip">
          <button className="textBtn" onClick={exploration.manage}>
            <Compass size={17} />
            {t('审美探索', 'Explore your taste')}
          </button>
          <span>
            {expanded
              ? [
                  t('探索入选 ', 'Discoveries ') + expanded.inserted + ' / ' + expanded.quota,
                  mix?.suppress ? t('已减少重复', 'Fewer repeats on') : null,
                  adjusting ? t('随后应用微调', 'Before fine-tuning') : null,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : exploring(exploration.prefs)
                ? t(
                    '当前模式未应用探索，仅限本机全领域精选。',
                    'Inactive here. Use local For you across all categories.',
                  )
                : t('预览跨领域推荐，减少重复作品。', 'Preview new categories and reduce repeats.')}
          </span>
        </div>
      )}
      {feedback && <FeedbackStrip actions={feedback} zh={z} local={!!result} />}
      {!positive.length && (
        <div className="fb31-inline">
          {pickThree && (
            <button className="textBtn" onClick={pickThree}>
              {t('再选 3 张喜欢的作品', 'Pick 3 favorites')}
            </button>
          )}
          {refineTaste && (
            <button className="textBtn" onClick={refineTaste}>
              {t('补充审美测试', 'Add quiz results')}
            </button>
          )}
        </div>
      )}
      {refineTaste && !!positive.length && !customized && mode === 'personal' && (
        <div className="td-picks-note">
          <div className="basis-picks">
            {positive.slice(0, 3).map((art) => (
              <button key={art.id} onClick={() => tools.open(art)}>
                <img src={path(art)} alt={desc(art, z)} />
              </button>
            ))}
          </div>
          <span>
            {t(
              '根据你喜欢的 ' + positive.length + ' 张作品初步推荐',
              'Initial picks based on ' +
                positive.length +
                ' favorite' +
                (positive.length === 1 ? '' : 's'),
            )}
          </span>
          <button className="textBtn" onClick={refineTaste}>
            {testLabel ?? t('开始审美测试', 'Discover my DNA')}
          </button>
        </div>
      )}
      {show && mode !== 'opposite' && (
        <div className="mixer">
          <div className="mixrow">
            {t('更熟悉', 'Familiar')}
            <input
              type="range"
              value={d}
              aria-label={t('探索度', 'Variety')}
              onChange={(e) => set(+e.target.value)}
            />
            {t('更多样', 'Diverse')}
          </div>
          {manual !== undefined && (
            <button className="textBtn" onClick={() => set(undefined)}>
              {t('恢复默认探索度', 'Restore default variety')}
            </button>
          )}
          <p>
            {t(
              '探索度控制画面差异。要加入其他领域的作品，请调整「审美探索」。',
              'Higher variety brings more distinct images to the top.',
            )}
          </p>
        </div>
      )}
      <Discovery
        zh={z}
        mode={mode}
        select={(m) => {
          select(m)
          if (m === 'surprise') shuffle((n) => n + 197)
        }}
        shuffle={() => shuffle((n) => n + 197)}
      />
      {tools.synced && !customized && mode === 'personal' && (
        <button className="textBtn" onClick={() => preferLocal(!localOnly)}>
          {localOnly
            ? t('使用服务端推荐', 'Use server ranking')
            : t('切换到本机多路融合', 'Use local multi-source ranking')}
        </button>
      )}
      {result && (
        <RankGuide
          zh={z}
          result={result}
          classic={classic}
          focus={focus}
          pending={recentIds.join(',') !== sample.join(',')}
          change={(next) => setFocus(next)}
          update={() => {
            setSample(recentIds)
            refresh(true)
            if (focus === 'steady') setFocus('auto')
          }}
        />
      )}
      {(groups.length > 0 || recent) && (
        <div className="feed-basis">
          <label>
            {t('推荐依据', 'Based on')}
            <span className="select">
              <select value={customized ? basis : ''} onChange={(e) => setBasis(e.target.value)}>
                <option value="">{t('完整画像', 'Full profile')}</option>
                {recent && <option value="recent">{t('近期偏好', 'Recent taste')}</option>}
                {groups.map((g) => (
                  <option key={g.keywords.join('/')} value={g.keywords.join('/')}>
                    {g.keywords.map((k) => label(k, z)).join(' · ')} ({g.ids.length})
                  </option>
                ))}
              </select>
            </span>
          </label>
          {customized && (
            <p role="status" className="note">
              {weighted
                ? t(
                    '已纳入 ' +
                      weighted.count +
                      ' 天的记录，每天取最后一份。记录每相差 90 天，较早一份的权重减半。',
                    'Using the last snapshot of each of ' +
                      weighted.count +
                      ' days. Weight halves every 90 days.',
                  )
                : t(
                    '按这组喜欢的作品重新排序，仅影响当前推荐。',
                    'These picks shape this view only.',
                  )}
            </p>
          )}
          {direction && (
            <div className="basis-picks">
              {references.slice(0, 5).map((a) => (
                <button key={a.id} onClick={() => tools.open(a)}>
                  <img alt={desc(a, z)} src={path(a)} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="filters">
        {(['', ...categories] as (Cat | '')[]).map((c) => (
          <button key={c} className={c === cat ? 'active' : ''} onClick={() => choose(c)}>
            {c ? category(c, z) : t('全部', 'All')}
          </button>
        ))}
        <ManageFeed zh={z} hidden={hidden} muted={muted} apply={manage} />
      </div>
      <div ref={tuneSection} style={{ scrollMarginTop: '6rem' }}>
        <Tuning
          key={tuneJump}
          initialOpen={!!tuneJump}
          zh={z}
          value={currentTune}
          onChange={tune ?? adjust}
          target={profile}
          base={base}
          items={items}
          picks={eligible(references, hidden, muted)}
        />
      </div>
      {muted.length > 0 && (
        <p className="note">
          {t('本机已隐藏风格 · ', 'Hidden styles on this device · ')}
          {muted.map((k) => label(k, z)).join(' / ')}
        </p>
      )}
      {sync && tools.server?.activity && canRecord && (
        <label className="activity-setting">
          <input
            type="checkbox"
            checked={record}
            onChange={(e) => allowRecording(e.target.checked ? sync.owner : null)}
          />
          {t(
            '允许记录本次推荐列表和在列表上的打开、收藏操作',
            'Allow this recommendation list and its open and save actions to be logged',
          )}
        </label>
      )}
      {remote && (
        <p className="note feed-origin" role="status">
          {remote.items
            ? t('基于已同步的档案 · 版本 ', 'From synced profile · v') + sync?.revision
            : t(
                '无法使用当前服务端版本，已用本机记录推荐。可到「账号与同步」检查版本。',
                'Using local recommendations. Check your version in Account & sync.',
              )}
        </p>
      )}
      {items.length ? (
        <Grid
          {...tools}
          items={items}
          rate={feedback?.edit}
          explored={expanded?.evidence}
          explain={result ? explain : undefined}
          observe={recording ? pulse.observe : undefined}
          open={(art, list) => {
            log(art, 'open')
            pulse.act(art.id, 'open')
            tools.open(art, list)
            if (recording) trackDetail?.(art.id, () => pulse.act(art.id, 'save'))
          }}
          toggle={(art) => {
            if (!tools.saved.includes(art.id)) log(art, 'save')
            tools.toggle(art, () => pulse.act(art.id, 'save'))
          }}
        />
      ) : (
        <p>
          {t(
            '没有更多符合条件的作品。试试其他领域或调整隐藏设置。',
            'No matches left. Choose another category or change your hidden items.',
          )}
        </p>
      )}
      {result && why && items.includes(why) && (
        <RankWhy
          art={why}
          zh={z}
          result={result}
          classic={classic}
          adjusting={adjusting}
          exploration={expanded?.evidence.get(why.id)}
          evidence={learned?.evidence.get(why.id)}
          rate={
            feedback
              ? () => {
                  explain(null)
                  feedback.edit(why)
                }
              : undefined
          }
          place={items.indexOf(why) + 1}
          close={() => explain(null)}
          hide={() => {
            manage(muted, [...hidden, why.id])
            explain(null)
          }}
          similar={() => {
            ;(tune ?? adjust)({ ...currentTune, anchor: why.id })
            explain(null)
            requestAnimationFrame(() => tuneSection.current?.scrollIntoView({ block: 'start' }))
          }}
        />
      )}
    </main>
  )
}
export function Dna({
  diagnose,
  growth,
  personaCard,
  tune,
  report,
  card,
  domains,
  evaluate,
  studio,
  review,
  tools,
  muted,
  hidden,
  positive,
  target,
  votes,
  history,
  friends,
  start,
  feed,
  find,
}: {
  muted: string[]
  hidden: string[]
  report: () => void
  card: () => void
  diagnose?: () => void
  growth?: () => void
  personaCard?: () => void
  tune?: () => void
  domains?: React.ReactNode
  studio: () => void
  evaluate: () => void
  review: () => void
  history: () => void
  friends: () => void
  votes: Vote[]
  start: () => void
  feed: () => void
  find: (s: string) => void
} & Personal) {
  const z = tools.zh,
    t = (cn: string, en: string) => (z ? cn : en)
  const [exporting, set] = useState(false),
    [err, error] = useState(false)
  const [name, cn] = style(target)
  const top = strongest(target)
  const keywords = profileWords(target, z)
  const shots = positive.slice().sort((a, b) => match(b, target) - match(a, target))
  const colors = boardColors(positive)
  const [share, showShare] = useState<'idle' | 'offer' | 'copied' | 'manual'>('idle')
  const currentCode = tasteCode(target)
  useEffect(() => {
    showShare('idle')
  }, [currentCode])
  const sample = discover(
    personalized(
      all,
      target,
      positive,
      [...hidden, ...positive.map((a) => a.id), ...votes.flatMap((v) => [v.a, v.b])],
      0.35,
    ),
    target,
    positive,
    'personal',
    muted,
    0,
  ).slice(0, 4)
  const shareValue = () =>
    /^https?:$/.test(location.protocol)
      ? location.origin + location.pathname + '#taste=' + tasteCode(target)
      : tasteCode(target)
  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(shareValue())
      showShare('copied')
    } catch {
      showShare('manual')
    }
  }
  const tone = colors.reduce((best, c) => {
    const saturation = (v: string) => {
      const rgb = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16))
      return Math.max(...rgb) - Math.min(...rgb)
    }
    return saturation(c) > saturation(best) ? c : best
  }, colors[0])

  const freq: Record<string, number> = {}
  positive.forEach((a) => tags(a).forEach((k) => (freq[k] = (freq[k] || 0) + 1)))
  const keys = Object.keys(freq)
    .sort((a, b) => freq[b] - freq[a])
    .slice(0, 5)
  const i = top[0],
    count = shots.filter((a) => (a.v[i] - 0.5) * (target[i] - 0.5) > 0).length
  const effective = votes.filter((v) => v.choice !== 'skip').length
  function data() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              version: 1,
              name,
              colors,
              axes: axes(false),
              target,
              positive: positive.map((a) => a.id),
              votes,
            },
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
    )
    a.download = 'TasteDNA-profile.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  return (
    <main className="wrap inner dna" style={{ '--picked-color': tone } as React.CSSProperties}>
      <section className="result">
        <div>
          <div className="eyebrow">
            <Mark size={26} /> My TasteDNA
          </div>
          <h1>{name}</h1>
          {!votes.length && (
            <p className="note">
              {t(
                '根据收藏和计入偏好的灵感板生成初步画像。完成测试后可查看图对证据和历史变化。',
                'A starting profile from favorites and boards included in your taste. Take the test for pair evidence and history.',
              )}
            </p>
          )}
          <h3>
            {z ? cn + '　·　' : ''}
            {keywords.join(' / ')}
          </h3>
          <p>
            {Math.round(100 * Math.abs(target[i] - 0.5)) < 5
              ? t(
                  '目前八项指数都接近中间值。打开审美报告，看看你喜欢的作品和同领域图库相比有哪些不同。',
                  'All eight scores are near the midpoint. Open your taste report to compare your picks with works in the same categories.',
                )
              : t(
                  '你选中或收藏了 ' +
                    shots.length +
                    ' 张不同的作品，其中 ' +
                    count +
                    ' 张偏向「' +
                    keywords[0] +
                    '」。点开作品或风格标签，看看这些特征如何出现在不同场景。',
                  'Of the ' +
                    shots.length +
                    ' distinct works you picked or saved, ' +
                    count +
                    ' lean toward “' +
                    keywords[0] +
                    '”. Explore the images and tags to see where this appears.',
                )}
          </p>
          <div className="tags">
            {keys.map((k) => (
              <button key={k} onClick={() => find(label(k, z))}>
                {label(k, z)} · {freq[k]}
              </button>
            ))}
          </div>
          <div className="actions">
            <button className="primary" onClick={report}>
              <BookOpen />
              {t('查看审美报告', 'My taste report')}
            </button>
            <button className="outline" onClick={card}>
              <Images />
              {t('制作分享卡', 'Make a share card')}
            </button>
          </div>
          <div className="dna-more">
            <button className="textBtn" onClick={feed}>
              <Sparkles />
              {t('查看推荐', 'For you')}
            </button>
            <button
              className="textBtn"
              disabled={exporting}
              onClick={async () => {
                set(true)
                error(false)
                try {
                  await poster(shots.slice(0, 6), name, colors, keywords.join(' / '))
                } catch {
                  error(true)
                } finally {
                  set(false)
                }
              }}
            >
              <Download />
              {t('保存海报', 'Save poster')}
            </button>
            {diagnose && (
              <button className="textBtn" onClick={diagnose}>
                <Blend />
                {t('风格诊断', 'Style insights')}
              </button>
            )}
            {growth && (
              <button className="textBtn" onClick={growth}>
                <Sparkles />
                {t('审美成长', 'Taste growth')}
              </button>
            )}
            <button className="textBtn" onClick={history}>
              <History />
              {t('审美轨迹', 'Taste history')}
            </button>
            <button className="textBtn" onClick={friends}>
              <UsersRound />
              {t('好友匹配', 'Taste match')}
            </button>
            <button
              className="textBtn"
              aria-expanded={share !== 'idle'}
              onClick={() => showShare(share === 'idle' ? 'offer' : 'idle')}
            >
              <Link2 />
              {t('分享偏好', 'Share taste')}
            </button>
          </div>
          {share !== 'idle' && (
            <div className="share-tip">
              <p>
                {t(
                  '仅分享八项偏好的近似值，不含照片或选择记录。好友需有站点访问权限，离线版可复制审美码。',
                  'Only eight rounded preferences are included. Friends need site access. Offline files share a code instead.',
                )}
              </p>
              <button className="outline" onClick={copyInvite}>
                {share === 'copied'
                  ? t('已复制', 'Copied')
                  : shareValue().startsWith('http')
                    ? t('复制匹配链接', 'Copy match link')
                    : t('复制审美码', 'Copy taste code')}
              </button>
              {share === 'manual' && (
                <input
                  aria-label={t('手动复制', 'Copy manually')}
                  readOnly
                  value={shareValue()}
                  onFocus={(e) => e.target.select()}
                />
              )}
            </div>
          )}
          {err && <p role="alert">{t('导出失败，请重试。', 'Export failed. Please retry.')}</p>}
        </div>
        <div className={'picks n' + Math.min(3, shots.length)}>
          {shots.slice(0, 3).map((a) => (
            <button key={a.id} onClick={() => tools.open(a)}>
              <img src={path(a)} alt={desc(a, z)} />
            </button>
          ))}
        </div>
      </section>
      <Persona
        zh={z}
        target={target}
        positive={eligible(positive, hidden, muted)}
        open={tools.open}
        poster={personaCard ?? card}
        tune={tune ?? feed}
      />
      <section className="between analysis">
        <div>
          <h2>{t('你的色卡', 'Your palette')}</h2>
          <Palette colors={colors} zh={z} />
          <p className="note">
            {t(
              '从选中与收藏的作品中提取，点击复制 HEX 色值。',
              'Sampled from your picks and saves. Tap to copy HEX.',
            )}
          </p>
          <h3>{t('如何解读', 'Reading the profile')}</h3>
          <p>
            {t(
              '有效选择 ' +
                effective +
                ' 组，跳过不计入。前五项由像素统计估计，后三项来自 CLIP 对画面语义的推断。条上的位置表示相对偏好，越靠近中间倾向越弱。',
              'Based on ' +
                effective +
                ' non-skipped rounds. Five pixel measures and three CLIP estimates describe relative preferences. Near the middle means less of a lean.',
            )}
          </p>
          <p>
            {t(
              '风格名称取自最接近的预设组合，仅作灵感参考。它会随收藏与反馈改变，不代表人格或测量概率。',
              'Your closest style template can change with feedback. It describes visual choices, not personality or probabilities.',
            )}
          </p>
          <div className="actions">
            <button className="textBtn" onClick={evaluate}>
              <ChartNoAxesColumn />
              {t('我的实测', 'My evaluation')}
            </button>
            {votes.length === 20 && (
              <button className="textBtn" onClick={review}>
                <Check />
                {t('回看与改选', 'Review answers')}
              </button>
            )}
            <button className="textBtn" onClick={start}>
              <RotateCcw />
              {votes.length ? t('重新测试', 'Retake') : t('开始测试', 'Take test')}
            </button>
            <button
              className="textBtn"
              disabled={exporting}
              onClick={async () => {
                set(true)
                error(false)
                try {
                  savePDF(await profilePDF(shots, positive, target, votes, z), 'Profile')
                } catch {
                  error(true)
                } finally {
                  set(false)
                }
              }}
            >
              <Download />
              {t('双页简报', 'Summary')} PDF
            </button>
            <button className="textBtn" onClick={data}>
              <Download />
              {t('导出档案', 'Export')} JSON
            </button>
          </div>
        </div>
        <div>
          <div className="between st-analysis">
            <h2>{t('审美维度', 'Visual traits')}</h2>
            <button className="textBtn" onClick={studio}>
              <SlidersHorizontal />
              {t('风格实验室', 'Style studio')}
            </button>
          </div>
          {target.map((x, i) => (
            <div className="axis" key={i}>
              <span>{axes(z)[i][0]}</span>
              <div>
                <i style={{ left: 100 * x + '%' }} />
              </div>
              <span>{axes(z)[i][1]}</span>
            </div>
          ))}
        </div>
      </section>
      {domains}
      {!!votes.length && (
        <Evidence votes={votes} tools={tools} target={target} positive={positive} hidden={hidden} />
      )}
      {!!sample.length && (
        <section className="mini-recs">
          <div className="between">
            <h2>{t('你可能也喜欢', 'You might also like')}</h2>
            <button className="textBtn" onClick={feed}>
              {t('查看全部推荐', 'More picks')}
            </button>
          </div>
          <div className="rec-row">
            {sample.map((a) => (
              <button key={a.id} onClick={() => tools.open(a)}>
                <img loading="lazy" src={path(a)} alt={desc(a, z)} />
              </button>
            ))}
          </div>
        </section>
      )}
      <h2>{t('你选中的画面', 'Your picks')}</h2>
      <Grid items={shots} {...tools} />
    </main>
  )
}
export function Lightbox({
  feedback,
  rated,
  transferStyle,
  pair,
  tune,
  item: a,
  deck = [],
  tools,
  boards,
  change,
  close,
  hide,
  similar,
  analyze,
  find,
  target,
  ignored,
  studio,
}: {
  feedback?: () => void
  rated?: boolean
  transferStyle?: () => void
  pair?: () => void
  studio?: () => void
  tune?: () => void
  item: Art
  deck?: Art[]
  tools: Tools
  boards: Board[]
  change: (b: Board[]) => void
  close: () => void
  hide: () => void
  similar: () => void
  analyze?: () => void
  find: (s: string) => void
  target?: number[]
  ignored: boolean
}) {
  const { zh: z, saved, toggle } = tools,
    t = (cn: string, en: string) => (z ? cn : en)
  const [projectOnly, asProject] = useState(false)
  const [edit, set] = useState(false),
    [name, rename] = useState('')
  const [large, enlarge] = useState(false)
  const at = deck.indexOf(a)
  const cycling = deck.length > 1 && at >= 0
  const move = (by: number) => {
    if (!cycling) return
    set(false)
    rename('')
    tools.open(deck[(at + by + deck.length) % deck.length], deck)
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        edit ||
        !cycling ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.target instanceof HTMLInputElement
      )
        return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        move(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    addEventListener('keydown', keys)
    return () => removeEventListener('keydown', keys)
  })
  const active = saved.includes(a.id)
  const duplicate = ['我的收藏', 'saved', ...boards.map((b) => b.name.toLowerCase())].includes(
    name.trim().toLowerCase(),
  )
  const reasons = target
    ? strongest(target)
        .filter((i) => (target[i] - 0.5) * (a.v[i] - 0.5) > 0 && Math.abs(target[i] - 0.5) > 0.03)
        .slice(0, 2)
        .map((i) => axes(z)[i][Number(target[i] > 0.5)])
    : []
  return (
    <Dialog close={close} title={category(a.cat, z)} name={large ? 'light ed-full' : 'light'}>
      <div className="viewer">
        <button
          className="ed-expand"
          aria-label={large ? t('收起大图', 'Fit back') : t('查看大图', 'View full photo')}
          onClick={() => enlarge(!large)}
        >
          <img src={path(a)} alt={desc(a, z)} />
          <i>{large ? <Minimize2 /> : <Maximize2 />}</i>
        </button>
        {cycling && (
          <div className="ed-cycle">
            <button onClick={() => move(-1)}>{t('上一张', 'Previous')}</button>
            <span aria-live="polite">
              {at + 1} / {deck.length}
            </span>
            <button onClick={() => move(1)}>{t('下一张', 'Next')}</button>
          </div>
        )}
      </div>
      <section key={a.id}>
        {a.title && (
          <div className="work-meta">
            {[category(a.cat, z), details[a.id]?.year].filter(Boolean).join(' · ')}
          </div>
        )}
        <h2 className="work-title">{workTitle(a, z)}</h2>
        <a className="work-source" target="_blank" rel="noreferrer" href={a.url}>
          {z && details[a.id]?.author && details[a.id].author !== a.credit
            ? details[a.id].author + ' / '
            : ''}
          {attribution(a)}
        </a>
        <div className="tags">
          {tags(a).map((k) => (
            <button key={k} onClick={() => find(label(k, z))}>
              {label(k, z)}
            </button>
          ))}
        </div>
        <Palette zh={z} colors={a.palette} />
        {target && (
          <p className="note">
            {t('与我的 DNA 匹配 ', 'Fit with my DNA ')}
            {match(a, target)}/100 ·{' '}
            {reasons.length
              ? t('共同特征 · ', 'Shared traits · ') + reasons.join(' / ')
              : t('探索不同的视觉方向', 'A different direction')}
          </p>
        )}
        <div className="actions">
          <button className="primary" onClick={() => toggle(a)}>
            <Heart fill={active ? 'currentColor' : 'none'} />
            {active ? t('已收藏', 'Saved') : t('收藏', 'Save')}
          </button>
          {feedback && (
            <button className="outline" onClick={feedback}>
              {rated ? t('编辑反馈', 'Edit rating') : t('审美反馈', 'Rate details')}
            </button>
          )}
          <button className="outline" onClick={() => set(!edit)} aria-expanded={edit}>
            <Bookmark />
            {t('加入灵感板', 'Add to board')}
          </button>
        </div>
        {edit && (
          <div className="board-picker">
            {boards.map((b) => (
              <button
                key={b.id}
                onClick={() =>
                  change(
                    boards.map((o) =>
                      o === b
                        ? {
                            ...b,
                            ids: b.ids.includes(a.id)
                              ? b.ids.filter((id) => id !== a.id)
                              : [...b.ids, a.id],
                          }
                        : o,
                    ),
                  )
                }
              >
                <span>
                  {b.name || t('我的收藏', 'Saved')}
                  {b.projectOnly && <small> · {t('仅用于项目', 'Project only')}</small>}
                </span>
                {b.ids.includes(a.id) ? <Check /> : <Plus />}
              </button>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (name.trim() && !duplicate && boards.length < boardLimit) {
                  change([
                    ...boards,
                    {
                      name: name.trim(),
                      id: Date.now().toString(),
                      ids: [a.id],
                      ...(projectOnly ? { projectOnly: true } : {}),
                    },
                  ])
                  rename('')
                }
              }}
            >
              <input
                aria-label={t('新建灵感板', 'New board')}
                placeholder={t('新建灵感板', 'New board')}
                value={name}
                maxLength={28}
                onChange={(e) => rename(e.target.value)}
              />
              <button disabled={!name.trim() || duplicate || boards.length >= boardLimit}>
                {t('创建', 'Create')}
              </button>
            </form>
            <label className="td-create-purpose">
              <input
                type="checkbox"
                checked={projectOnly}
                onChange={(e) => asProject(e.target.checked)}
              />
              {t('新板仅用于项目，不影响推荐', 'New board for project use only')}
            </label>
          </div>
        )}
        <div className="actions">
          {tools.immerse && !ignored && (
            <button
              className="textBtn"
              onClick={() =>
                tools.immerse?.(cycling ? deck : [a], a, t('作品选集', 'Selected works'))
              }
            >
              <GalleryHorizontal />
              {t('沉浸看展', 'Immersive gallery')}
            </button>
          )}
          {tune && (
            <button className="textBtn" onClick={tune}>
              <Settings2 />
              {t('以此微调推荐', 'Tune picks with this work')}
            </button>
          )}
          {tools.pick && tools.shortlist && (
            <ShelfButton zh={z} pick={tools.pick} art={a} ids={tools.shortlist} />
          )}
          {tools.colors && (
            <button className="textBtn" onClick={() => tools.colors!(a.palette[0])}>
              <Inks />
              {t('用主色漫游', 'Explore main color')}
            </button>
          )}
          {transferStyle && (
            <button className="textBtn" onClick={transferStyle}>
              <SwatchBook />
              {t('风格迁移', 'Style transfer')}
            </button>
          )}
          {pair && (
            <button className="textBtn" onClick={pair}>
              <Blend />
              {t('以此图搭配', 'Pair with this work')}
            </button>
          )}
          <button className="textBtn" onClick={similar}>
            <Images />
            {t('更多相似', 'Similar')}
          </button>
          {analyze && (
            <button className="textBtn" onClick={analyze}>
              <Camera />
              {t('用作参考图', 'Use as reference')}
            </button>
          )}
          {studio && (
            <button className="textBtn" onClick={studio}>
              <SlidersHorizontal />
              {t('从这张开始调', 'Start in studio')}
            </button>
          )}
          <button className="textBtn" onClick={hide}>
            <EyeOff />
            {ignored ? t('恢复推荐', 'Restore') : t('不感兴趣', 'Not interested')}
          </button>
        </div>
      </section>
    </Dialog>
  )
}
