'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Blend,
  BookOpen,
  BookmarkPlus,
  Check,
  Fingerprint,
  Focus,
  GalleryHorizontal,
  Heart,
  PanelsRightBottom,
  ImagePlus,
  Image as ImageIcon,
  Info,
  Plus,
  ScanEye,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import type { AppState } from '../lib/archive'
import type { Art } from '../lib/engine'
import type { Book } from '../lib/book'
import { byId, category, desc, path, workTitle } from '../lib/gallery'
import type { Mode as ImageMode } from '../lib/reference'
import {
  visibleSource,
  type VisualSource,
  type VisualMix,
  type VisualResults,
} from '../lib/visualFusion'
import {
  appendTurn,
  jump,
  startFrame,
  startTrail,
  searchFrame,
  type Trail,
  type Turn,
  type Frame,
} from '../lib/advisorSearch'
import { TextMethods } from './TextMethods'
import SearchAdvisor from './SearchAdvisor'
import VisualReference from './VisualReference'
import { MatchDetails, VisualControls, QueryDetails, Relaxations } from './VisualMatch'
import { fromGallery } from './readVisual'
import { visibleWorks } from '../lib/editionMaker'
import type { Tools } from './ui'
import PairLab from './PairLab'
import StyleLens from './StyleLens'
import AutoBook from './AutoBook'
import './assistant.css'

const tabs = [
  ['find', Search, '图文找图', 'Visual search'],
  ['lens', ScanEye, '风格诊断', 'Style insights'],
  ['pair', Blend, '智能搭配', 'Pairings'],
  ['book', BookOpen, '主题画册', 'Make a book'],
] as const
export type Mode = (typeof tabs)[number][0]
export const modeFrom = (hash: string): Mode =>
  tabs.find(([key]) => hash === '#assistant/' + key)?.[0] ?? 'find'
export type BriefSession = {
  query?: string
  likes?: boolean
  picks?: string[]
  anchor?: string
  handoff?: { ids: string[]; title: string }
}
type Props = {
  mode: Mode
  mood?: (ids: string[]) => void
  evaluate?: () => void
  tools: Tools
  state: AppState
  positive: Art[]
  target: number[]
  session: BriefSession
  patch: (patch: BriefSession) => void
  visit: (key: Mode, patch?: BriefSession) => void
  start: () => void
  save: (ids: string[], title: string, intro: string, asBook: boolean) => void
  create: (book: Book) => void
}
export const prompts = [
  [
    '帮我找几张安静的蓝色海边照片，不要人物',
    'Quiet blue seaside photos without people',
    '蓝色海岸',
    'Blue coast',
  ],
  [
    '适合做手机壁纸的森林，光线柔和一点',
    'A soft light forest for a phone wallpaper',
    '森系壁纸',
    'Forest wallpaper',
  ],
  [
    '适合做封面的复古花卉插画',
    'Vintage flower illustrations for a book cover',
    '花卉封面',
    'Floral covers',
  ],
  [
    '有电影感的城市夜景，不要人物',
    'A moody city at night without people',
    '城市夜色',
    'City at night',
  ],
] as const
export const rainPrompt = [
  '低饱和、清冷、有电影感的城市雨夜',
  'Low saturation, chilly cinematic city on a rainy night',
  '城市雨夜',
  'Rainy city',
] as const
const examples = [rainPrompt, ...prompts] as const
export default function Assistant(p: Props) {
  const { mode, state, session, tools, visit, positive, target } = p
  const { zh, hidden, muted = [] } = state
  const t = (cn: string, en: string) => (zh ? cn : en)
  const lang = zh ? 0 : 1
  // Keep image data out of BriefSession, exports, URLs and storage. Only this
  // mounted assistant can see the reference, even when switching its tabs.
  const [trail, setTrail] = useState(() =>
    startTrail({
      ...startFrame(session.query ?? rainPrompt[lang]),
      method: 'original',
      personal: session.likes !== false,
    }),
  )
  const frame = trail.turns[trail.cursor].frame
  const { query } = frame
  const source = visibleSource(frame.source, hidden, muted)
  useEffect(() => {
    // Purge all previous references, including ones in the undo history.
    const clear = () =>
      setTrail((old) =>
        startTrail({
          ...old.turns[old.cursor].frame,
          source: undefined,
          mode: 'balanced',
          mix: 50,
        }),
      )
    window.addEventListener('pagehide', clear)
    return () => window.removeEventListener('pagehide', clear)
  }, [])
  const choiceKey = JSON.stringify([hidden, muted, session.picks])
  const focus = useMemo(() => visibleWorks(session.picks ?? [], hidden, muted), [choiceKey])
  const likes = visibleWorks(
    positive.map((a) => a.id),
    hidden,
    muted,
  )
  const personal = !!likes.length && frame.personal
  const contextKey = JSON.stringify([hidden, muted, zh, likes.map((a) => a.id), target])
  const ctx = useMemo(() => ({ zh, hidden, muted, positive: likes, target }), [contextKey])
  const results = useMemo(() => searchFrame(frame, ctx), [frame, ctx])
  const previous = trail.turns[trail.cursor - 1]?.frame
  const lastResults = useMemo(
    () => (previous ? searchFrame(previous, ctx) : undefined),
    [previous, ctx],
  )
  function restart(q: string) {
    setTrail((old) => {
      const active = old.turns[old.cursor].frame
      return startTrail({ ...active, query: q, axes: Array(8).fill(0) })
    })
    p.patch({ query: q, handoff: undefined, likes: frame.personal })
  }
  function adjust(turn: Turn) {
    setTrail((old) => appendTurn(old, turn))
    p.patch({ handoff: undefined })
  }
  function update(value: Partial<Frame>) {
    setTrail((old) => {
      const turns = old.turns.slice(0, old.cursor + 1)
      const turn = turns[old.cursor]
      turns[old.cursor] = { ...turn, frame: { ...turn.frame, ...value } }
      return { ...old, turns }
    })
  }
  function reference(next?: VisualSource) {
    // Gallery choices can participate in a conversation. Explicit removal
    // or replacement of a device photo forgets it from every undo step.
    if (next?.example && (!source || source.example) && trail.turns.length > 1) {
      adjust({
        frame: { ...frame, source: next },
        message: t('更换图库参考图', 'Change gallery reference'),
        unknown: [],
      })
      return
    }
    setTrail((old) => {
      const active = old.turns[old.cursor].frame
      return startTrail({
        ...active,
        source: next,
        ...(next ? {} : { mode: 'balanced' as const, mix: 50 as const }),
      })
    })
  }
  const book = (ids: string[], title: string) => visit('book', { handoff: { ids, title } })
  const pair = (art: Art) => visit('pair', { anchor: art.id })
  const find = () => visit('find')
  const anchor = visibleWorks(session.anchor ? [session.anchor] : [], hidden, muted)[0]
  const common = { tools, positive: likes, target, focus, book, find }
  return (
    <main className="wrap as-room" lang={zh ? 'zh-CN' : 'en'}>
      <div className="as-top">
        <h1>{t('审美助手', 'Taste assistant')}</h1>
        <div role="navigation" aria-label={t('助手工具', 'Assistant tools')}>
          {tabs.map(([key, Icon, cn, en]) => (
            <button
              key={key}
              aria-current={mode === key ? 'page' : undefined}
              onClick={() => {
                if (key !== mode) visit(key)
              }}
            >
              <Icon />
              {t(cn, en)}
            </button>
          ))}
        </div>
      </div>
      {mode === 'find' ? (
        <Find
          {...p}
          key={String(zh)}
          trail={trail}
          previous={lastResults}
          restart={restart}
          onTurn={adjust}
          goTo={(i) => setTrail((old) => jump(old, i))}
          clearTurns={() => setTrail((old) => startTrail(old.turns[0].frame))}
          toggleTaste={() => {
            update({ personal: !personal })
            p.patch({ likes: !personal })
          }}
          query={query}
          results={results}
          changeSource={reference}
          changeMode={(mode) => update({ mode })}
          changeMix={(mix) => update({ mix })}
          pair={pair}
          book={book}
          focus={focus}
          personal={personal}
          hasLikes={likes.length > 0}
        />
      ) : mode === 'lens' ? (
        <StyleLens {...common} state={state} pair={pair} start={p.start} />
      ) : mode === 'pair' ? (
        <PairLab {...common} save={p.save} anchor={anchor} hidden={hidden} muted={muted} />
      ) : (
        <AutoBook
          state={state}
          handoff={session.handoff}
          focus={focus}
          results={session.query?.trim() || source || trail.cursor ? results.works : []}
          create={p.create}
          find={find}
        />
      )}
    </main>
  )
}

function Find(
  p: Props & {
    query: string
    results: VisualResults
    previous?: VisualResults
    trail: Trail
    onTurn: (turn: Turn) => void
    goTo: (cursor: number) => void
    restart: (q: string) => void
    clearTurns: () => void
    toggleTaste: () => void
    changeSource: (next?: VisualSource) => void
    changeMode: (next: ImageMode) => void
    changeMix: (next: VisualMix) => void
    pair: (a: Art) => void
    book: (ids: string[], title: string) => void
    focus: Art[]
    personal: boolean
    hasLikes: boolean
  },
) {
  const { query, tools, results, focus, patch, visit, save, book, pair } = p
  const { zh } = tools,
    lang = zh ? 0 : 1
  const t = (cn: string, en: string) => (zh ? cn : en)
  const { works, chips, source } = results
  const { hidden, muted = [] } = p.state
  const [why, explain] = useState<Art>()
  const top = useRef<HTMLElement>(null)
  const [edit, write] = useState<string>()
  const input = edit ?? query
  const text = useRef<HTMLInputElement>(null)
  const [limit, more] = useState(8)
  const clean = input.trim()
  const frame = p.trail.turns[p.trail.cursor].frame
  useEffect(() => {
    more(8)
    explain(undefined)
  }, [frame, query])
  useEffect(() => write(undefined), [query])
  const [undo, restore] = useState<string[]>([])
  const ids = focus.map((a) => a.id)
  const group = focus.length ? focus : works.slice(0, 6)
  const groupIds = group.map((a) => a.id)
  const full = ids.length >= 12
  function search(value: string) {
    const next = value.trim().slice(0, 180)
    write(undefined)
    more(8)
    p.restart(next)
  }
  function useArt(art: Art) {
    explain(undefined)
    p.changeSource(fromGallery(art))
    if (clean !== query) search(clean)
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }))
  }
  const select = (picks: string[]) => {
    restore(picks.length ? [] : ids)
    patch({ picks, handoff: undefined, anchor: undefined })
  }
  const toggle = (id: string) =>
    select(ids.includes(id) ? ids.filter((k) => k !== id) : [...ids, id].slice(0, 12))
  return (
    <section className="as-find" ref={top}>
      <form
        className="as-query"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          search(clean)
        }}
      >
        <Search strokeWidth={1.7} />
        <input
          ref={text}
          aria-label={t('描述想找的画面', 'Describe the image')}
          autoComplete="off"
          placeholder={t(
            source ? '加一句描述，或直接按参考图查找' : '描述画面、用途，也可以加上「不要…」',
            source
              ? 'Describe the image or use the reference alone'
              : 'Describe an image or say what to avoid',
          )}
          value={input}
          maxLength={180}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') write(query)
          }}
        />
        {!!input && (
          <button
            type="button"
            className="as-x"
            aria-label={t('清空输入', 'Clear input')}
            onClick={() => {
              write('')
              text.current?.focus()
            }}
          >
            <X />
          </button>
        )}
        <button className="primary" type="submit" disabled={!clean && !source}>
          {p.trail.turns.length > 1 ? t('重新找图', 'New search') : t('找图', 'Search')}
        </button>
      </form>
      <div className="as-presets">
        <div>
          <span>{t('试一试', 'Try')}</span>
          {examples.map((row) => (
            <button
              key={row[0]}
              aria-pressed={query === row[lang]}
              title={row[lang]}
              onClick={() => {
                search(row[lang])
              }}
            >
              {row[2 + lang]}
            </button>
          ))}
        </div>
        {p.hasLikes ? (
          <button className="as-personal" aria-pressed={p.personal} onClick={p.toggleTaste}>
            <Fingerprint />
            {t('结合我的偏好', 'Personalize')}
            <i />
          </button>
        ) : (
          <span>{t('在本机图库中搜索', 'Searches your local gallery')}</span>
        )}
      </div>
      <VisualReference
        zh={zh}
        hidden={hidden}
        muted={muted}
        positive={p.positive}
        value={source}
        change={(next) => {
          p.changeSource(next)
          more(8)
          if (next && clean !== query) search(clean)
        }}
      />
      <VisualControls
        zh={zh}
        results={results}
        changeMode={p.changeMode}
        changeMix={p.changeMix}
        hasText={!!query || frame.axes.some(Boolean)}
        solo={() => search('')}
      />
      {!!chips.length && clean === query && (
        <TextMethods
          zh={zh}
          results={results}
          method={frame.method ?? 'original'}
          choose={(method, message) =>
            p.onTurn({ frame: { ...frame, method }, message, unknown: [] })
          }
        />
      )}
      <QueryDetails
        zh={zh}
        results={results}
        search={(q) =>
          p.onTurn({
            frame: { ...frame, query: q },
            message: t('移除检索条件', 'Remove filter'),
            unknown: [],
          })
        }
        evaluate={p.evaluate}
      />
      {clean === query &&
        (!!works.length || p.trail.turns.length > 1 || !!chips.length || source) && (
          <SearchAdvisor
            zh={zh}
            trail={p.trail}
            current={results}
            previous={p.previous}
            onTurn={p.onTurn}
            goTo={p.goTo}
            clearTurns={p.clearTurns}
            open={tools.open}
          />
        )}
      {clean !== query && (
        <p className="as-note" role="status">
          {t(
            '下方仍是上次结果。按回车或「找图」应用新描述。',
            'These are the previous results. Press Enter to apply your changes.',
          )}
        </p>
      )}
      <div className="as-toolbar">
        <div className="as-summary" role="status" aria-live="polite">
          <strong>
            {focus.length
              ? t('已选 ' + focus.length + ' / 12', focus.length + ' / 12 selected')
              : t('推荐作品', 'Suggested works')}
          </strong>
          {focus.length ? (
            <button onClick={() => select([])}>{t('清空选图', 'Clear picks')}</button>
          ) : undo.length ? (
            <button onClick={() => select(undo)}>{t('撤销清空', 'Undo clear')}</button>
          ) : (
            !!works.length && (
              <span>
                {t('可直接使用前 ' + group.length + ' 张', 'Use the first ' + group.length)}
              </span>
            )
          )}
        </div>
        {!!group.length && (
          <div className="as-send">
            {p.mood && (
              <button onClick={() => p.mood?.(groupIds)}>
                <PanelsRightBottom />
                {t('制作灵感板', 'Make moodboard')}
              </button>
            )}
            <button onClick={() => visit('lens', { picks: groupIds })}>
              <ScanEye />
              {t('诊断选图', 'Analyze')}
            </button>
            <button onClick={() => pair(group[0])}>
              <Blend />
              {t('用首图搭配', 'Pair first')}
            </button>
            <button onClick={() => book(groupIds, '')}>
              <BookOpen />
              {t('生成画册', 'Make book')}
            </button>
          </div>
        )}
      </div>
      {!!focus.length && (
        <div className="as-chosen">
          <div>
            {focus.map((a, i) => (
              <button
                key={a.id}
                aria-label={t('移除选图', 'Remove pick') + ' · ' + (i + 1) + ' · ' + desc(a, zh)}
                onClick={() => toggle(a.id)}
              >
                <img src={path(a)} alt="" />
                <i>
                  <X />
                </i>
              </button>
            ))}
          </div>
          <div>
            <span>{t('换搜索词会保留已选作品。', 'Picks stay across searches.')}</span>
            <button
              className="textBtn"
              onClick={() => save(ids, t('助手选图', 'Assistant picks'), '', false)}
            >
              <BookmarkPlus />
              {t('存为灵感板', 'Save board')}
            </button>
          </div>
        </div>
      )}
      {!works.length ? (
        <div className="as-empty">
          <Focus />
          <h2>
            {!query && source
              ? t('没有其他可见作品', 'No other works available')
              : !query
                ? t('想找什么样的画面？', 'What do you have in mind?')
                : chips.length
                  ? t('没有同时满足条件的作品', 'No works fit these filters')
                  : t('还没识别出画面条件', 'No recognized details yet')}
          </h2>
          <p>
            {!query && source
              ? t(
                  '可以更换参考图，或调整隐藏设置。',
                  'Try a different image or check hidden works.',
                )
              : chips.length
                ? t(
                    '试试移除上方的一项条件，或换个题材。',
                    'Remove a filter above or try a different subject.',
                  )
                : t(
                    '可以写下主题、色调、画幅，或点选上面的示例。',
                    'Describe a subject, color or format, or try an example above.',
                  )}
          </p>
          <Relaxations
            results={results}
            zh={zh}
            hidden={hidden}
            muted={muted}
            search={(q) =>
              p.onTurn({
                frame: { ...frame, query: q },
                message: t('放宽检索条件', 'Relax filter'),
                unknown: [],
              })
            }
          />
        </div>
      ) : (
        <>
          <div className="as-grid">
            {works.slice(0, limit).map((a, i) => {
              const picked = ids.includes(a.id),
                saved = tools.saved.includes(a.id)
              const title = workTitle(a, zh)
              return (
                <article key={a.id}>
                  <div className="as-photo">
                    <span className="sa-rank" aria-hidden="true">
                      {i + 1}
                    </span>
                    <button
                      className="as-view"
                      onClick={() => tools.open(a, works)}
                      aria-label={
                        t('查看作品', 'View work') + ' · ' + (i + 1) + ' · ' + desc(a, zh)
                      }
                    >
                      <img src={path(a)} loading={i < 4 ? 'eager' : 'lazy'} alt={desc(a, zh)} />
                    </button>
                    <button
                      className="as-pick"
                      aria-pressed={picked}
                      aria-label={t('选图', 'Select') + ' · ' + (i + 1) + ' · ' + title}
                      disabled={full && !picked}
                      onClick={() => toggle(a.id)}
                    >
                      {picked ? (
                        <>
                          <Check />
                          {ids.indexOf(a.id) + 1}
                        </>
                      ) : (
                        <Plus />
                      )}
                    </button>
                    <button
                      className="as-heart"
                      aria-pressed={saved}
                      aria-label={
                        (saved ? t('取消收藏', 'Unsave') : t('收藏', 'Save')) +
                        ' · ' +
                        (i + 1) +
                        ' · ' +
                        title
                      }
                      onClick={() => tools.toggle(a)}
                    >
                      <Heart fill={saved ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <div className="as-caption">
                    <div>
                      <strong title={title}>{title}</strong>
                      <span>
                        {chips.length
                          ? results.explain(a)
                          : category(a.cat, zh) +
                            ' · ' +
                            (source
                              ? t('参考图相似作品', 'Similar work')
                              : t('按调整方向排序', 'Refined ranking'))}
                      </span>
                    </div>
                    <button
                      aria-label={
                        t('以此图搭配', 'Pair with this') + ' · ' + (i + 1) + ' · ' + title
                      }
                      title={t('以此图搭配', 'Pair with this work')}
                      onClick={() => pair(a)}
                    >
                      <Blend />
                    </button>
                  </div>
                  <div className="vm33-item">
                    <button
                      aria-label={t('匹配依据', 'Why this match') + ' · ' + title}
                      onClick={() => explain(a)}
                    >
                      <Info size={15} />
                      {t('匹配依据', 'Why')}
                    </button>
                    <button
                      aria-label={t('用作参考', 'Use reference') + ' · ' + title}
                      onClick={() => useArt(a)}
                    >
                      <ImageIcon size={15} />
                      {t('作参考', 'Reference')}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
          <div className="as-more">
            {works.length > limit && (
              <button className="outline" onClick={() => more((x) => x + 8)}>
                <ImagePlus />
                {t('查看更多', 'Load more')}
              </button>
            )}
            {tools.immerse && (
              <button
                className="textBtn"
                onClick={() => tools.immerse?.(works, works[0], t('灵感找图', 'Image search'))}
              >
                <GalleryHorizontal />
                {t('沉浸浏览', 'View prints')}
              </button>
            )}
          </div>
          <p className="as-note">
            {t(
              '按画面相似度与已识别条件推荐，最多展示 24 件。人物标注可能漏掉远处的小人像。',
              'Up to 24 suggestions using recognized filters and visual similarity. The figure index can miss small, distant people.',
            )}
          </p>
        </>
      )}
      {why && (
        <MatchDetails
          art={why}
          results={results}
          zh={zh}
          useArt={useArt}
          close={() => explain(undefined)}
        />
      )}
    </section>
  )
}

export function BriefBar({ zh, submit }: { zh: boolean; submit: (query: string) => void }) {
  const [input, write] = useState('')
  const t = (a: string, b: string) => (zh ? a : b)
  return (
    <form
      className="as-home"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        submit(input.trim())
      }}
    >
      <button type="button" onClick={() => submit(input.trim())}>
        <Sparkles />
        {t('审美助手', 'Taste assistant')}
      </button>
      <input
        placeholder={t(
          '描述想找的画面，找到后还能继续调整',
          'Describe a scene, then refine the results',
        )}
        aria-label={t('描述你想找的画面', 'Describe the image you want')}
        value={input}
        maxLength={180}
        autoComplete="off"
        onChange={(e) => write(e.target.value)}
      />
      <button type="submit">
        <Search />
        <span>{t('找图', 'Search')}</span>
      </button>
    </form>
  )
}
