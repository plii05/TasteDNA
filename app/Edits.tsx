'use client'
import { useState, useEffect, useRef } from 'react'
import { BriefBar } from './Assistant'
import JournalNav, { type JournalPage } from './JournalNav'
import {
  Share2,
  ScanEye,
  Compass,
  NotebookPen,
  Map as MapIcon,
  GalleryHorizontal,
  Shuffle,
  Camera,
  Images,
  Layers,
  History,
  UsersRound,
  SlidersHorizontal,
  Check,
  Palette as Inks,
  BookOpen,
  GalleryHorizontalEnd,
  Library,
  Plus,
} from 'lucide-react'
import { type Art, type Cat } from '../lib/engine'
import { all, byId, path, desc, categories, category } from '../lib/gallery'
import { scenes } from '../lib/scenes'
import { eligible } from '../lib/recipes'
import { series } from '../lib/samples'
import { edits, type Edition, related, localDay, dailySelection } from '../lib/edits'
import { journeys } from '../lib/colorJourney'
import { covers, Spark, Grid, type Tools } from './ui'
import './edits.css'
type Base = {
  tools: Tools
  hidden: string[]
  muted: string[]
  createBook?: (title: string, ids: string[], intro: string) => void
  showEdit: (slug?: string) => void
  analyze: (arts: Art[]) => void
  save: (ids: string[], name: string) => void
  colors: (hex?: string) => void
  studio: (ids: string[]) => void
}
type Props = Base & {
  assistant?: (q: string) => void
  now?: number
  scene?: (slug: string) => void
  report?: () => void
  create?: (dest: 'walk' | 'curate', seeds?: string[]) => void
  space?: () => void
  start: () => void
  status: string
  visit: (
    p:
      | JournalPage
      | 'community'
      | 'calendar'
      | 'photos'
      | 'exhibit'
      | 'profile'
      | 'discover'
      | 'atlas'
      | 'advisor'
      | 'practice'
      | 'camp'
      | 'friends'
      | 'history'
      | 'horizon'
      | 'evaluation'
      | 'feed'
      | 'dna',
  ) => void
  view: (cat: Cat | '') => void
  positive: Art[]
  target?: number[]
  seen: string[]
  resume: boolean
}
function Swatches({
  inks,
  colors,
  zh,
}: {
  inks: string[]
  colors: (c: string) => void
  zh: boolean
}) {
  return (
    <span className="ed-swatches">
      {inks.map((c) => (
        <button
          key={c}
          style={{ backgroundColor: c }}
          title={c.toUpperCase()}
          aria-label={(zh ? '用这个颜色漫游 ' : 'Explore this color ') + c.toUpperCase()}
          onClick={() => colors(c)}
        />
      ))}
    </span>
  )
}
function Triptych({ entry, open, zh }: { entry: Edition; open: (i: number) => void; zh: boolean }) {
  return (
    <div className="ed-triptych" data-edition={entry.slug} key={entry.slug}>
      {entry.ids.slice(0, 3).map((id, i) => (
        <button key={id} onClick={() => open(i)}>
          <img src={path(byId[id])} alt={desc(byId[id], zh)} draggable={false} />
        </button>
      ))}
    </div>
  )
}

function Daily({ positive, target, tools, save, hidden, muted, seen }: Props) {
  const { zh } = tools
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [day, clock] = useState(0)
  const [current, set] = useState<{
    arts: Art[]
    history: string[]
    round: number
    day: number
  } | null>(null)
  useEffect(() => {
    const tick = () => clock(localDay(new Date()))
    tick()
    document.addEventListener('visibilitychange', tick)
    const timer = setInterval(tick, 60000)
    return () => {
      document.removeEventListener('visibilitychange', tick)
      clearInterval(timer)
    }
  }, [])
  const fresh = (round: number, history: string[]) => ({
    day,
    round,
    history,
    arts: dailySelection(day, round, history, hidden, muted, seen, positive, target),
  })
  // Pin the day's order during a visit, even when a user hearts one of the photos.
  useEffect(() => {
    if (day) set(fresh(0, []))
  }, [day, hidden.join(), muted.join()])
  if (!current || !current.arts.length) return null
  const { arts, history, round } = current
  const month = String(day).slice(4, 6),
    date = String(day).slice(6)
  const ids = arts.map((a) => a.id)
  return (
    <section className="ed-section">
      <div className="between ed-heading">
        <div>
          <h2>
            {t('今日灵感', 'Today’s selection')}{' '}
            <em>
              {month}.{date}
            </em>
          </h2>
          <p>
            {target
              ? t(
                  '根据你的选择，找一些不同领域的画面。',
                  'Across the gallery, based on your picks.',
                )
              : t('每天一组，从不同领域找灵感。', 'A fresh mix of subjects every day.')}
          </p>
        </div>
        <div className="actions">
          {tools.immerse && (
            <button
              className="textBtn"
              onClick={() => tools.immerse?.(arts, arts[0], t('今日灵感', 'Today’s selection'))}
            >
              <GalleryHorizontal />
              {t('沉浸看展', 'Immersive gallery')}
            </button>
          )}
          <button className="textBtn" onClick={() => set(fresh(round + 1, [...history, ...ids]))}>
            <Shuffle />
            {t('换一组灵感', 'Shuffle images')}
          </button>
          <button
            className="outline"
            onClick={() => save(ids, t('今日灵感', 'Today’s selection') + ' ' + month + '.' + date)}
          >
            <Plus />
            {t('整组存板', 'Save as board')}
          </button>
        </div>
      </div>
      <div className="ed-daily">
        {arts.map((a) => (
          <button key={a.id} onClick={() => tools.open(a, arts)}>
            <img loading="lazy" src={path(a)} alt={desc(a, zh)} />
          </button>
        ))}
      </div>
    </section>
  )
}
export function Home(props: Props) {
  const { tools, showEdit, view, status, start, visit, colors, analyze, studio, resume } = props
  const { zh } = tools
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [index, select] = useState(0)
  const prompts = [
    ['r136510', 'g141146', 'n61023'],
    ['r135185', 'n61021'],
  ]
  const allowed = new Set(
    eligible(
      prompts.flat().map((id) => byId[id]),
      props.hidden,
      props.muted,
    ).map((a) => a.id),
  )
  const [purposes, showScenes] = useState(!!props.scene)
  const current = edits[index]
  const [offset, setOffset] = useState(0)
  const [colorSet, replace] = useState(0)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const next = (by = 1) => select((x) => (x + by + edits.length) % edits.length)
  const extras = [
    [
      Camera,
      t('以图找灵感', 'Find by photo'),
      t('分析参考图，找相似作品', 'Search with your photos'),
      () => analyze([]),
    ],
    [
      SlidersHorizontal,
      t('风格实验室', 'Style studio'),
      t('混搭一组作品，比较两套方案', 'Build and compare two looks'),
      () => studio([]),
    ],
    [
      History,
      t('审美轨迹', 'Taste history'),
      t('重看不同时间的偏好', 'Revisit your past palettes'),
      () => visit('history'),
    ],
    [
      UsersRound,
      t('好友匹配', 'Taste match'),
      t('和朋友做一张双人灵感板', 'Make a board for two'),
      () => visit('friends'),
    ],
  ] as const
  return (
    <main className="wrap ed-home">
      <section className="ed-cover">
        <div className="ed-intro">
          <div className="ed-kicker">
            <i /> {t('视觉偏好测试', 'Visual taste test')}
            <span /> {t('约 2 分钟', '2 minutes')}
          </div>
          <h1 lang="en">
            What’s your
            <br />
            <em>taste?</em>
            <svg aria-hidden="true" className="ed-star" viewBox="0 0 92 90" fill="none">
              <path
                d="M7 50C31 45 48 41 82 35M40 6C43 26 48 57 53 83M18 18C34 35 54 50 76 66M22 74C39 51 52 30 66 11"
                stroke="currentColor"
                strokeWidth="4.8"
                strokeLinecap="round"
              />
            </svg>
          </h1>
          <p>
            {t('从绘画到日常，选出让你心动的画面。', 'Choose from 20 pairs across eight fields.')}
            <br />
            {t(
              '20 组选择，看见你在不同领域的偏好。',
              'See how your taste changes from art to life.',
            )}
          </p>
          <div className="actions">
            <button className="primary" onClick={start}>
              <Spark />
              {status}
            </button>
            <button className="outline" onClick={() => visit(resume ? 'dna' : 'feed')}>
              {resume
                ? t('查看我的 DNA', 'View my DNA')
                : props.target
                  ? t('为你推荐', 'For you')
                  : t('选 3 张看推荐', 'Pick 3 images')}
            </button>
          </div>
          <div className="ed-creative-links">
            <button className="ed-myreport textBtn" onClick={() => visit('community')}>
              <UsersRound />
              {t('社区挑战', 'Community challenges')}
            </button>
            <button className="ed-myreport textBtn" onClick={() => visit('horizon')}>
              <Compass />
              {t('审美探索', 'Explore your taste')}
            </button>
            <button className="ed-myreport textBtn" onClick={() => visit('advisor')}>
              <ScanEye />
              {t('AI 审美顾问', 'AI photo advisor')}
            </button>
            <button className="ed-myreport textBtn" onClick={() => visit('practice')}>
              <Camera />
              {t('拍摄作业', 'Photo assignments')}
            </button>
            <button className="ed-myreport textBtn" onClick={() => visit('camp')}>
              <NotebookPen />
              {t('七日审美训练营', '7-day practice')}
            </button>
            <button className="ed-myreport textBtn" onClick={() => visit('atlas')}>
              <MapIcon />
              {t('审美探索地图', 'Taste atlas')}
            </button>
            <button className="ed-myreport textBtn" onClick={() => visit('photos')}>
              <Images />
              {t('个人图库', 'My photos')}
            </button>
            {tools.immerse && (
              <button
                className="ed-myreport textBtn"
                onClick={() => tools.immerse?.(undefined, byId[current.ids[0]])}
              >
                <GalleryHorizontal />
                {t('沉浸看展', 'Immersive gallery')}
              </button>
            )}
            {props.report && (
              <button className="ed-myreport textBtn" onClick={props.report}>
                <BookOpen />
                {t('查看我的审美报告', 'Read my taste report')}
              </button>
            )}
            {props.create && (
              <button className="ed-myreport textBtn" onClick={() => props.create?.('curate')}>
                <Library />
                {t('灵感策展', 'Curate a show')}
              </button>
            )}
            {props.create && (
              <button className="ed-myreport textBtn" onClick={() => props.create?.('walk')}>
                <GalleryHorizontalEnd />
                {t('灵感漫游', 'Visual walk')}
              </button>
            )}
          </div>
        </div>
        <div
          className="ed-hero"
          onTouchStart={(e) => {
            const point = e.touches[0]
            touch.current = e.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null
          }}
          onTouchEnd={(e) => {
            if (touch.current !== null) {
              const dx = e.changedTouches[0].clientX - touch.current.x
              const dy = e.changedTouches[0].clientY - touch.current.y
              if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) next(dx > 0 ? -1 : 1)
            }
            touch.current = null
          }}
        >
          <Triptych
            entry={current}
            zh={zh}
            open={(i) =>
              tools.open(
                byId[current.ids[i]],
                current.ids.map((id) => byId[id]),
              )
            }
          />
          <div className="ed-caption">
            <button className="ed-name" aria-live="polite" onClick={() => showEdit(current.slug)}>
              <BookOpen />
              {t(current.zh, current.en)}
            </button>
            <Swatches inks={current.inks} colors={colors} zh={zh} />
            <button className="textBtn" onClick={() => next()}>
              <Shuffle />
              {t('换一辑', 'Next set')}
            </button>
          </div>
        </div>
      </section>
      {props.assistant && <BriefBar zh={zh} submit={props.assistant} />}
      <JournalNav now={props.now ?? 0} visit={visit} zh={zh} />
      <section className="ed-section ed-domains">
        <div className="between ed-heading">
          <h2 className="ed-switches">
            {props.scene && (
              <button aria-pressed={purposes} onClick={() => showScenes(true)}>
                {t('按场景推荐', 'Scene picks')}
              </button>
            )}
            <button aria-pressed={!purposes} onClick={() => showScenes(false)}>
              {t('按领域探索', 'Explore by category')}
            </button>
          </h2>
          <button onClick={() => view('')} className="ed-link">
            {t('探索风格', 'Explore styles')} · {all.length}
          </button>
        </div>
        {purposes && props.scene ? (
          <div className="ed-scenes">
            {scenes.map((s) => (
              <button key={s.slug} onClick={() => props.scene?.(s.slug)}>
                <span className="ed-scene-image">
                  <img alt="" src={path(byId[s.cover])} loading="lazy" />
                </span>
                <span>{t(s.zh, s.en)}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="ed-four ed-cats">
            {[...categories.slice(4), ...categories.slice(0, 4)].map((c) => (
              <button key={c} onClick={() => view(c)}>
                <span className="ed-photo">
                  <img src={path(byId[covers[c]])} alt="" loading="lazy" />
                </span>
                <span className="ed-tile-info">
                  {category(c, zh)}
                  <small>{all.filter((a) => a.cat === c).length}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
      {props.space &&
        props.create &&
        prompts.every((ids) => ids.every((id) => allowed.has(id))) && (
          <section className="ed-make ed-section">
            <div className="between ed-heading">
              <h2>{t('用作品讲故事', 'Tell a story')}</h2>
              <button className="ed-link" onClick={props.space}>
                {t('布置我的空间', 'Arrange my space')}
              </button>
            </div>
            <div className="ed-make-grid">
              {(['curate', 'walk'] as const).map((dest, i) => {
                const ids = prompts[i]
                return (
                  <button
                    key={dest}
                    onClick={() => props.create?.(dest, i ? ids : ids.slice(0, 1))}
                  >
                    <span className="ed-make-images">
                      {ids.map((id) => (
                        <img loading="lazy" alt="" key={id} src={path(byId[id])} />
                      ))}
                    </span>
                    <span>
                      <strong>
                        {i
                          ? t('从山峦到沙浪', 'From peaks to dunes')
                          : t('从一池睡莲开始', 'Start with water lilies')}
                      </strong>
                      <small>
                        {i
                          ? t(
                              '在两幅画面间，沿着色彩或意象漫游。',
                              'Connect two works through color or subject.',
                            )
                          : t(
                              '以这张画开场，编排六件作品的小展。',
                              'Use this painting to open a six-work show.',
                            )}
                      </small>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        )}
      <section className="ed-section ed-index">
        <div className="between ed-heading">
          <h2>{t('灵感特辑', 'The edits')}</h2>
          <button onClick={() => showEdit()} className="ed-link">
            {t('查看全部', 'View all')} · {edits.length}
          </button>
        </div>
        <div className="ed-four">
          {[1, 2, 3, 4].map((d) => {
            const entry = edits[(index + d) % edits.length]
            return (
              <button key={entry.slug} onClick={() => showEdit(entry.slug)}>
                <span className="ed-photo">
                  <img src={path(byId[entry.ids[0]])} alt="" loading="lazy" />
                </span>
                <span className="ed-tile-info">
                  {t(entry.zh, entry.en)}
                  <small>{t('6 张', '6 works')}</small>
                </span>
              </button>
            )
          })}
        </div>
      </section>
      <section className="ed-section ed-color">
        <div className="between ed-heading">
          <h2>{t('色彩漫游', 'Color journeys')}</h2>
          <div className="actions">
            <button className="textBtn" onClick={() => replace((colorSet + 4) % journeys.length)}>
              <Shuffle />
              {t('换色卡', 'Shuffle')}
            </button>
            <button className="ed-link" onClick={() => colors()}>
              {t('自选主色', 'Custom color')}
            </button>
          </div>
        </div>
        <div className="ed-four">
          {journeys.slice(colorSet, colorSet + 4).map((j) => (
            <button className="ed-ink" onClick={() => colors(j.colors[0])} key={j.en}>
              <span>
                {j.colors.map((c) => (
                  <i key={c} style={{ backgroundColor: c }} />
                ))}
              </span>
              <span className="ed-tile-info">
                {t(j.zh, j.en)}
                <small>{j.colors[0].toUpperCase()}</small>
              </span>
            </button>
          ))}
        </div>
      </section>
      <Daily {...props} />
      <section className="ed-section">
        <div className="ed-extra">
          {extras.map(([Icon, title, caption, go]) => (
            <button key={title} onClick={go}>
              <Icon />
              <span>
                <strong>{title}</strong>
                <small>{caption}</small>
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="ed-section series-shelf">
        <div className="between ed-heading">
          <h2>{t('主题样图', 'Image sets')}</h2>
          <button
            type="button"
            className="textBtn"
            onClick={() => setOffset((offset + 3) % series.length)}
          >
            <Shuffle />
            {t('换一组主题', 'More themes')}
          </button>
        </div>
        <div className="series-cards">
          {[0, 1, 2]
            .map((i) => series[(offset + i) % series.length])
            .map((e) => (
              <button key={e.en} onClick={() => analyze(e.ids.map((id) => byId[id]))}>
                <span className="series-strip">
                  {e.ids.map((id) => (
                    <img key={id} src={path(byId[id])} alt="" loading="lazy" />
                  ))}
                </span>
                <span className="series-meta">
                  <strong>{t(e.zh, e.en)}</strong>
                  <small>{t('分析这组', 'Analyze set')}</small>
                </span>
              </button>
            ))}
        </div>
      </section>
      <div className="ev-home">
        <div>
          <h2>{t('哪一种推荐更懂你？', 'Which feed knows you better?')}</h2>
          <p>
            {t(
              '比较六种算法，或用自己的选择做一次推荐盲测。',
              'Compare six rankers or try a blind test using your picks.',
            )}
          </p>
        </div>
        <button className="outline" onClick={() => visit('evaluation')}>
          {t('查看推荐评测', 'Explore evaluation')}
        </button>
      </div>
    </main>
  )
}
export function Editions({
  tools,
  hidden,
  muted,
  showEdit,
  analyze,
  save,
  colors,
  studio,
  entry,
  createBook,
}: Base & { entry?: Edition }) {
  const { zh } = tools
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [topic, filter] = useState('')
  const [ref, choose] = useState<Art>()
  const [copied, copy] = useState(false)
  const labels = {
    color: t('色彩', 'Color'),
    shape: t('构图', 'Composition'),
    light: t('光影', 'Light'),
  }
  const http = typeof location !== 'undefined' && /^https?:$/.test(location.protocol)
  async function share() {
    const url = location.origin + location.pathname + '#edits/' + entry!.slug
    try {
      await navigator.clipboard.writeText(url)
      copy(true)
      setTimeout(() => copy(false), 2000)
    } catch {
      window.prompt(t('复制特辑链接', 'Copy the link'), url)
    }
  }
  if (!entry)
    return (
      <main className="wrap inner ed-library">
        <h1>{t('灵感特辑', 'The edits')}</h1>
        <div className="filters">
          {['', 'color', 'light', 'shape'].map((k) => (
            <button
              key={k}
              className={k === topic ? 'active' : ''}
              aria-pressed={k === topic}
              onClick={() => filter(k)}
            >
              {k ? labels[k as keyof typeof labels] : t('全部', 'All')}
            </button>
          ))}
        </div>
        <div className="ed-catalog">
          {edits
            .filter((e) => !topic || topic === e.topic)
            .map((e) => (
              <button key={e.slug} onClick={() => showEdit(e.slug)}>
                <span className="ed-triptych">
                  {e.ids.slice(0, 3).map((id) => (
                    <img key={id} src={path(byId[id])} loading="lazy" alt="" />
                  ))}
                </span>
                <span className="ed-tile-info">
                  {t(e.zh, e.en)}
                  <small>
                    {labels[e.topic]} · {t('6 张', '6 photos')}
                  </small>
                </span>
              </button>
            ))}
        </div>
      </main>
    )
  const photos = entry.ids.map((id) => byId[id])
  const name = t(entry.zh, entry.en)
  const suggested = related(entry, hidden, muted, ref)
  return (
    <main className="wrap inner ed-library">
      <div className="between ed-bar">
        <button className="textBtn" onClick={() => showEdit()}>
          <BookOpen />
          {t('全部特辑', 'All edits')}
        </button>
        {http && (
          <button className="textBtn" onClick={share}>
            {copied ? <Check /> : <Share2 />}
            {copied ? t('链接已复制', 'Link copied') : t('复制特辑链接', 'Copy link')}
          </button>
        )}
      </div>
      <section className="ed-detail">
        <div className="ed-story">
          <span className="ed-kicker">
            <i />
            {labels[entry.topic]} / {t(entry.en, entry.zh)}
          </span>
          <h1>{name}</h1>
          <p>{entry.copy[zh ? 0 : 1]}</p>
          <Swatches inks={entry.inks} colors={colors} zh={zh} />
          <small>
            {t('点选特辑配色，开始色彩漫游。', 'Choose an accent to start a color journey.')}
          </small>
          <div className="actions">
            <button className="primary" onClick={() => save(entry.ids, name)}>
              <Layers />
              {t('整组存板', 'Save as board')}
            </button>
            <button className="outline" onClick={() => studio(entry.ids)}>
              <SlidersHorizontal />
              {t('调整搭配', 'Remix set')}
            </button>
            {createBook && (
              <button
                className="textBtn"
                onClick={() => createBook(name, entry.ids, entry.copy[zh ? 0 : 1])}
              >
                <BookOpen />
                {t('存板做画册', 'Save as book')}
              </button>
            )}
            <button className="textBtn" onClick={() => analyze(photos)}>
              <Inks />
              {t('分析这组', 'Analyze set')}
            </button>
          </div>
        </div>
        <div className="ed-prints">
          {photos.map((a) => (
            <button key={a.id} onClick={() => tools.open(a, photos)}>
              <img src={path(a)} alt={desc(a, zh)} />
            </button>
          ))}
        </div>
      </section>
      <div className="between ed-heading">
        <h2>{t('相似灵感', 'More like this')}</h2>
        <button
          className="textBtn"
          onClick={() => showEdit(edits[(edits.indexOf(entry) + 1) % edits.length].slug)}
        >
          <Shuffle />
          {t('下一辑', 'Next edit')}
        </button>
      </div>
      <p className="note">
        {t(
          '选一张作为参考，看看图库里还有哪些相近的画面。',
          'Choose a reference to find other photos with a similar feel.',
        )}
      </p>
      <div className="ed-references">
        <button aria-pressed={!ref} onClick={() => choose(undefined)}>
          {t('整辑', 'All six')}
        </button>
        {photos.map((a) => (
          <button
            key={a.id}
            aria-pressed={ref === a}
            aria-label={desc(a, zh)}
            onClick={() => choose(a)}
          >
            <img alt="" src={path(a)} />
          </button>
        ))}
      </div>
      {suggested.length ? (
        <Grid items={suggested} {...tools} />
      ) : (
        <p className="note">
          {t('没有更多符合隐藏设置的作品。', 'No other works match your visibility settings.')}
        </p>
      )}
    </main>
  )
}
