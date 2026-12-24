'use client'
import { useEffect, useState, type CSSProperties } from 'react'
import {
  BookmarkPlus,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Frame,
  GalleryHorizontal,
  Heart,
  LayoutGrid,
  RefreshCw,
  UsersRound,
} from 'lucide-react'
import type { Board } from './Boards'
import type { Tools } from './ui'
import { category, byId, desc, path, workTitle, details } from '../lib/gallery'
import {
  closestInk,
  coverFirst,
  issue,
  issues,
  weekInfo,
  weekKey,
  type Draft,
  type WeeklyInput,
} from '../lib/weekly'
import { weeklyPNG } from '../lib/weeklyPrint'
import { eligible } from '../lib/recipes'
import './weekly.css'

type Props = Omit<WeeklyInput, 'key'> & {
  now: number
  tools: Tools
  previous?: Draft
  remember: (draft: Draft) => void
  archive: (key: string, ids: string[]) => string | undefined
  board: (id: string) => void
  book: (ids: string[], title: string, intro: string) => void
  invite: (ids: string[]) => void
  explore: () => void
}
export default function Weekly(p: Props) {
  const key = weekKey(p.now)
  return <Issue key={JSON.stringify([key, p.hidden, p.muted])} {...p} edition={key} />
}
export function validDraft(row: Draft | undefined, input: WeeklyInput) {
  const hasLikes = eligible(input.positive, input.hidden, input.muted).length > 0
  return row?.key === input.key &&
    row.ids.length > 0 &&
    row.personal === hasLikes &&
    eligible(
      row.ids.filter((id) => Object.hasOwn(byId, id)).map((id) => byId[id]),
      input.hidden,
      input.muted,
    ).length === row.ids.length
    ? row
    : undefined
}
function Issue(p: Props & { edition: string }) {
  const { tools, archive, book, invite, boards, edition } = p
  const zh = tools.zh
  const t = (cn: string, en: string) => (zh ? cn : en)
  const input = { ...p, key: edition }
  const [draft, setDraft] = useState(() => validDraft(p.previous, input) ?? issue(input))
  const [current, select] = useState('')
  const [pick, feature] = useState('')
  const [multi, grid] = useState(false)
  const [retry, refresh] = useState(0)
  const [png, setPng] = useState<{ key: string; url: string }>()
  const saved = issues(boards, edition, p.hidden, p.muted)
  const row = saved.find((s) => s.id === current)
  const week = row?.key ?? edition
  const info = weekInfo(week, zh)
  const ids = row?.ids ?? draft.ids
  const ordered = coverFirst(ids, pick)
  const works = ordered.map((id) => byId[id])
  const hero = works[0]
  const spread = multi && works.length === 6
  const selected = spread ? works : works.slice(0, 1)
  const renderKey = [week, zh, ...selected.map((a) => a.id), retry].join(':')
  const matching = saved.find((s) => s.key === week && s.ids.join() === ordered.join())
  const title = info.start + ' · ' + info.title
  const available = png?.key === renderKey
  const url = available ? png.url : ''
  const same = hero && closestInk(hero, info.ink).swatch
  const [last, undo] = useState<Draft>()
  const full = ids.length === 6
  useEffect(() => {
    if (!row) p.remember(pick ? { ...draft, ids: coverFirst(draft.ids, pick) } : draft)
  }, [draft, pick, !!row])
  useEffect(() => {
    if (!selected.length) return
    let stopped = false
    let src = ''
    weeklyPNG(selected, week, zh)
      .then((blob) => {
        if (stopped) return
        src = URL.createObjectURL(blob)
        setPng({ key: renderKey, url: src })
      })
      .catch(() => {
        if (!stopped) setPng({ key: renderKey, url: '' })
      })
    return () => {
      stopped = true
      if (src) URL.revokeObjectURL(src)
    }
  }, [renderKey])
  function switchEdition(id: string) {
    select(id)
    feature('')
    grid(false)
  }
  const name = t('灵感周刊', 'Taste Weekly')
  return (
    <main className="wrap wk" style={{ '--wk-ink': info.ink } as CSSProperties}>
      <div className="wk-head">
        <h1>{name}</h1>
        <div className="wk-archive">
          <span>
            {saved.length
              ? t('已存 ' + saved.length + ' 期', 'Saved editions · ' + saved.length)
              : t('每周一更新', 'New every Monday')}
          </span>
          <label>
            <select
              aria-label={t('查看已存周刊', 'Browse saved issues')}
              value={row?.id ?? ''}
              onChange={(e) => switchEdition(e.target.value)}
            >
              <option value="">{t('本周选刊', 'This week')}</option>
              {saved.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
        </div>
      </div>
      {hero ? (
        <section className="wk-layout">
          <div className="wk-artboard">
            <div className="wk-cover">
              {url ? (
                <img
                  src={url}
                  alt={
                    name + ' · ' + title + ' · ' + selected.map((a) => workTitle(a, zh)).join(' / ')
                  }
                  width={1440}
                  height={1920}
                />
              ) : available ? (
                <button onClick={() => refresh((n) => n + 1)}>
                  {t('重新生成封面', 'Retry cover')}
                </button>
              ) : (
                <div className="wk-placeholder" role="status">
                  <img src={path(hero)} alt={desc(hero, zh)} />
                  <span>{t('封面排版中…', 'Preparing cover…')}</span>
                </div>
              )}
            </div>
            <div className="wk-print">
              <div role="group" aria-label={t('封面版式', 'Cover layout')}>
                <button aria-pressed={!spread} onClick={() => grid(false)}>
                  <Frame />
                  {t('单幅', 'Single')}
                </button>
                {full && (
                  <button aria-pressed={spread} onClick={() => grid(true)}>
                    <LayoutGrid />
                    {t('六联', 'Six prints')}
                  </button>
                )}
              </div>
              {url ? (
                <a
                  href={url}
                  download={'TasteDNA-Weekly-' + week + (spread ? '-grid' : '-' + hero.id) + '.png'}
                  className="textBtn"
                >
                  <Download />
                  {t('保存封面 PNG', 'Save cover PNG')}
                </a>
              ) : (
                <span>1440 × 1920</span>
              )}
            </div>
          </div>
          <div className="wk-copy">
            <div className="wk-date">
              <i />
              {row
                ? t('馆藏周刊', 'Saved issue')
                : draft.personal
                  ? t('为你选刊', 'For you')
                  : t('编辑精选', 'Editors’ selection')}
              <span>{info.stamp}</span>
            </div>
            <h2>{info.title}</h2>
            <p>{info.intro}</p>
            <div className="wk-selection">
              <div className="wk-directions">
                <strong>{t('选一张做封面', 'Choose the cover')}</strong>
                {!row && (
                  <div>
                    {last && (
                      <button
                        onClick={() => {
                          setDraft(last)
                          undo(undefined)
                          feature('')
                        }}
                      >
                        {t('撤销', 'Undo')}
                      </button>
                    )}
                    <button
                      onClick={() => {
                        const updated = issue(input, draft)
                        undo(draft)
                        setDraft(updated)
                        feature('')
                      }}
                    >
                      <RefreshCw />
                      {t('换一组', 'New set')}
                    </button>
                  </div>
                )}
              </div>
              <div className="wk-prints">
                {ids.map((id) => {
                  const art = byId[id]
                  return (
                    <button
                      key={id}
                      aria-label={t('设为封面', 'Set cover') + ' · ' + desc(art, zh)}
                      title={workTitle(art, zh)}
                      aria-pressed={hero.id === id}
                      onClick={() => {
                        feature(id)
                        grid(false)
                      }}
                    >
                      <img src={path(art)} alt="" />
                      <i style={{ background: closestInk(art, info.ink).swatch }} />
                    </button>
                  )
                })}
              </div>
              <div className="wk-meta">
                <button
                  className="wk-work"
                  onClick={() => tools.open(hero, works)}
                  aria-label={t('查看原作', 'View work') + ' · ' + desc(hero, zh)}
                >
                  <b>{workTitle(hero, zh)}</b>
                  <span>
                    {[
                      (zh && details[hero.id]?.author) || hero.credit,
                      hero.title && category(hero.cat, zh),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
                <button
                  className="wk-like"
                  aria-label={
                    tools.saved.includes(hero.id)
                      ? t('取消收藏', 'Unsave')
                      : t('收藏封面作品', 'Save featured work')
                  }
                  aria-pressed={tools.saved.includes(hero.id)}
                  onClick={() => tools.toggle(hero)}
                >
                  <Heart />
                </button>
              </div>
            </div>
            <div className="wk-pair">
              {[
                [t('本周主题色', 'Color prompt'), info.ink],
                [t('封面近似色', 'Closest swatch'), same],
              ].map(([label, c]) => (
                <button
                  key={label}
                  onClick={() => tools.colors?.(c)}
                  title={t('用这个颜色漫游', 'Explore this color')}
                >
                  <i style={{ background: c }} />
                  <span>
                    {label}
                    <b>{c.toUpperCase()}</b>
                  </span>
                </button>
              ))}
            </div>
            <div className="wk-actions">
              {matching ? (
                <button className="primary" onClick={() => p.board(matching.id)}>
                  <Check />
                  {t('查看已存灵感板', 'Open saved board')}
                </button>
              ) : (
                <button
                  className="primary"
                  onClick={() => {
                    const id = archive(week, ordered)
                    if (id) select(id)
                  }}
                >
                  <BookmarkPlus />
                  {t('保存这一期', 'Save issue')}
                </button>
              )}
              <button className="outline" onClick={() => tools.immerse?.(works, hero, title)}>
                <GalleryHorizontal />
                {t('沉浸看展', 'View prints')}
              </button>
              <button className="textBtn" onClick={() => book(ordered, title, info.intro)}>
                <BookOpen />
                {t('制作画册', 'Make a book')}
              </button>
              {full && (
                <button className="textBtn" onClick={() => invite(ordered)}>
                  <UsersRound />
                  {t('邀好友同选', 'Pick together')}
                </button>
              )}
            </div>
            <p className="wk-help">
              {row
                ? t(
                    '这里展示已存灵感板中可见的前六件作品。更换封面后可另存一份。',
                    'Showing up to six visible works from the saved board. Choose another cover to save a copy.',
                  )
                : t(
                    '每周一换一种颜色。保存后可在上方重看，默认仅用于项目。',
                    'A new color every Monday. Revisit saved issues above. They start as project-only boards.',
                  )}
            </p>
          </div>
        </section>
      ) : (
        <div className="wk-empty">
          <p>{t('这一期暂时没有可见作品。', 'No visible works in this edition.')}</p>
          <button className="outline" onClick={() => (row ? switchEdition('') : p.explore())}>
            {row ? t('回到本周', 'This week') : t('浏览图库', 'Browse gallery')}
          </button>
        </div>
      )}
    </main>
  )
}
