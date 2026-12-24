'use client'

import { useRef, useState } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  CirclePlus,
  GalleryHorizontalEnd,
  GalleryHorizontal,
  GalleryVerticalEnd,
  Images,
  LayoutGrid,
  Library,
  PanelsTopLeft,
  PencilLine,
  Plus,
  Search,
  Sparkles,
  UsersRound,
  X,
} from 'lucide-react'
import type { Art, Cat, Vote } from '../lib/engine'
import { byId, category, categories, desc, path, workTitle } from '../lib/gallery'
import { boardColors } from '../lib/poster'
import { frames, templates } from '../lib/boards'
import type { Board } from './Boards'
import {
  spaceIndex,
  findWorks,
  wallLayouts,
  defaultWall,
  placeWork,
  wallLimit,
  workPair,
  type Experience,
  type SourceKey,
  type WallDraft,
} from '../lib/space'
import type { Tools } from './ui'
import './space.css'

type Props = {
  invite?: (ids: string[]) => void
  portfolio?: (ids: string[]) => void
  tools: Tools
  boards: Board[]
  votes: Vote[]
  hidden: string[]
  muted: string[]
  opened: string[]
  profile: boolean
  visit: (page: 'report' | 'friends' | 'boards' | 'history' | 'feed' | 'books') => void
  board: (id: string, book?: boolean) => void
  begin: (page: Experience, ids: string[]) => void
  save: (draft: WallDraft) => string | undefined
  makeBook: (ids: string[], title: string) => void
}
type Pair = [string, string]
const groupNames: Record<SourceKey, Pair> = {
  works: ['我的作品库', 'My collection'],
  saved: ['我的收藏', 'Saved'],
  selected: ['测试选中', 'Test picks'],
  shelf: ['灵感夹', 'Shortlist'],
  projects: ['灵感板作品', 'Board picks'],
  recent: ['本次浏览', 'Viewed this visit'],
  catalog: ['全部图库', 'All works'],
}
const pageSize = 18

export default function Space(p: Props) {
  const { tools, boards, votes, hidden, muted, opened, profile, visit, begin } = p
  const { zh: z } = tools
  const t = (cn: string, en: string) => (z ? cn : en)
  const index = spaceIndex({
    boards,
    votes,
    hidden,
    muted,
    opened,
    shortlist: tools.shortlist ?? [],
  })
  const { groups, projects, walls } = index
  const [wall, choose] = useState<string>()
  const [draft, edit] = useState<WallDraft | null>(null)
  const [source, switchSource] = useState<SourceKey>(groups.works.length ? 'works' : 'catalog')
  const [filter, setFilter] = useState<Cat | ''>('')
  const [query, search] = useState('')
  const [ink, tint] = useState('')
  const [limit, more] = useState(pageSize)
  const [maxBoards, showMore] = useState(4)
  const [onlyBooks, books] = useState(false)
  const atTop = useRef<HTMLElement>(null)
  const library = useRef<HTMLElement>(null)
  const dragging = useRef('')
  const active = defaultWall(index, z, wall)
  const model = draft ? { ...draft, ids: index.visible(draft.ids) } : active
  const { title, ids, layout } = model
  const photos = ids.map((id) => byId[id])
  const categoryCount = new Set(photos.map((a) => a.cat)).size
  const colors = photos.length ? boardColors(photos) : []
  const items = findWorks(groups[source], filter, query, ink)
  const shown = items.slice(0, limit)
  const list = onlyBooks ? projects.filter((b) => b.book) : projects
  const full = ids.length >= wallLimit
  const update = (data: Partial<WallDraft>) => edit({ title, ids, layout, ...data })
  const toTop = () => atTop.current?.scrollIntoView({ block: 'start' })
  const resetFilters = () => {
    setFilter('')
    search('')
    tint('')
    more(pageSize)
  }
  const openEditor = (clear = false) => {
    edit({ title: clear ? '' : title.slice(0, 48), ids: clear ? [] : ids, layout })
    resetFilters()
    switchSource(groups.works.length ? 'works' : 'catalog')
    toTop()
  }
  const save = () => {
    const next = p.save({ title, ids, layout })
    if (next) {
      choose(next)
      edit(null)
      switchSource('works')
      resetFilters()
      toTop()
    }
  }
  const changeColor = (color: string) => {
    tint(ink === color ? '' : color)
    more(pageSize)
    library.current?.scrollIntoView({ block: 'start' })
  }
  const move = (id: string, i: number) => update({ ids: placeWork(ids, id, i) })
  return (
    <main className="wrap sp-main">
      <div className="sp-header">
        <h1>{t('我的空间', 'My space')}</h1>
        <div className="actions">
          {profile ? (
            <>
              <button className="textBtn" onClick={() => visit('report')}>
                <BookOpen />
                {t('审美报告', 'Taste report')}
              </button>
              <button className="textBtn" onClick={() => visit('friends')}>
                <UsersRound />
                {t('好友匹配', 'Taste match')}
              </button>
            </>
          ) : (
            <button className="textBtn" onClick={() => visit('feed')}>
              <Sparkles />
              {t('选 3 张看推荐', 'Pick 3 images')}
            </button>
          )}
          {!draft && (
            <button className="outline" onClick={() => openEditor(true)}>
              <Plus />
              {t('新建展墙', 'New wall')}
            </button>
          )}
        </div>
      </div>
      <section className="sp-show" ref={atTop}>
        <div
          className="sp-mat"
          style={
            colors.length
              ? { backgroundColor: 'color-mix(in srgb, ' + colors[0] + ' 14%, var(--soft))' }
              : {}
          }
        >
          {photos.length ? (
            <div className="sp-art" aria-label={t('展墙预览', 'Wall preview')} role="group">
              {frames(photos, layout).map(({ index: i, x, y, w, h }) => {
                const a = photos[i]
                return (
                  <button
                    key={a.id}
                    style={{
                      left: x * 100 + '%',
                      top: y * 100 + '%',
                      width: w * 100 + '%',
                      height: h * 100 + '%',
                    }}
                    draggable={!!draft}
                    onDragStart={() => {
                      dragging.current = a.id
                    }}
                    onDragEnd={() => {
                      dragging.current = ''
                    }}
                    onDragOver={(e) => {
                      if (draft) e.preventDefault()
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      if (draft && dragging.current) move(dragging.current, i)
                      dragging.current = ''
                    }}
                    onClick={() => tools.open(a, photos)}
                  >
                    <img
                      src={path(a)}
                      alt={desc(a, z)}
                      draggable={false}
                      style={{ objectPosition: a.cat === 'fashion' ? '50% 17%' : '50% 50%' }}
                    />
                  </button>
                )
              })}
            </div>
          ) : (
            <button className="sp-blank" onClick={() => library.current?.scrollIntoView()}>
              <Images />
              {t('从下方选择作品', 'Choose works below')}
            </button>
          )}
        </div>
        <div className="sp-copy">
          {draft ? (
            <div className="sp-edit">
              <div className="sp-kicker">{t('布置展墙', 'Arrange your wall')}</div>
              <input
                className="sp-title"
                maxLength={48}
                value={title}
                placeholder={t('给这面墙取个名字', 'Name your wall')}
                aria-label={t('展墙名称', 'Wall title')}
                onChange={(e) => update({ title: e.target.value })}
              />
              <div className="sp-layout" role="group" aria-label={t('展墙布局', 'Wall layout')}>
                {wallLayouts.map((l, i) => {
                  const Icon = [PanelsTopLeft, LayoutGrid, GalleryHorizontalEnd][i]
                  return (
                    <button
                      key={l}
                      aria-pressed={layout === l}
                      onClick={() => update({ layout: l })}
                    >
                      <Icon />
                      {templates[l][z ? 0 : 1]}
                    </button>
                  )
                })}
              </div>
              <p>
                {t(
                  '从下方选 1 至 6 张。点缩略图移到首位，也能在展墙上拖动排序。',
                  'Choose 1–6 works below. Tap a thumbnail to make it first, or drag a print on the wall to reorder.',
                )}
              </p>
              <div className="sp-order">
                {photos.map((a, i) => (
                  <div key={a.id}>
                    <button
                      onClick={() => move(a.id, 0)}
                      aria-label={t('移到首位', 'Move to front') + ' · ' + (i + 1)}
                      disabled={!i}
                    >
                      <img src={path(a)} alt="" />
                    </button>
                    <button
                      onClick={() => update({ ids: placeWork(ids, a.id) })}
                      aria-label={t('从展墙移除', 'Remove from wall') + ' · ' + (i + 1)}
                    >
                      <X />
                    </button>
                  </div>
                ))}
                {Array.from({ length: wallLimit - ids.length }, (_, i) => (
                  <button
                    key={i}
                    onClick={() => library.current?.scrollIntoView()}
                    aria-label={
                      t('从作品库添加', 'Pick from library') + ' · ' + (i + ids.length + 1)
                    }
                  >
                    <Plus />
                  </button>
                ))}
              </div>
              <div className="actions">
                <button className="primary" onClick={save} disabled={!photos.length}>
                  <Check />
                  {t('保存新展墙', 'Save new wall')}
                </button>
                <button className="textBtn" onClick={() => edit(null)}>
                  {t('取消', 'Cancel')}
                </button>
              </div>
              <small>
                {t(
                  '保存为新的项目灵感板，保留原版，不改变推荐。',
                  'Saved as a new project board. Your other walls and recommendations stay unchanged.',
                )}
              </small>
            </div>
          ) : (
            <>
              <div className="sp-kicker">
                {active.example
                  ? t('示例展墙', 'Sample wall')
                  : active.id === 'auto'
                    ? t('从你的作品库选出', 'From your collection')
                    : t('我的展墙', 'My wall')}
                {walls.length > 0 && (
                  <span className="sp-select">
                    <select
                      aria-label={t('切换展墙', 'Select a wall')}
                      value={active.id}
                      onChange={(e) => choose(e.target.value)}
                    >
                      <option value="auto">{t('自动选图', 'Automatic')}</option>
                      {walls.map((b) => (
                        <option value={b.id} key={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown />
                  </span>
                )}
              </div>
              <h2>
                {active.example && !photos.length ? t('等待第一张作品', 'Your first print') : title}
              </h2>
              <p>
                {active.example
                  ? t(
                      '选几张喜欢的作品，换个排列，布置你的第一面展墙。',
                      'Pick a few works and arrange your first wall.',
                    )
                  : t(
                      `${photos.length} 件作品，涵盖 ${categoryCount} 个领域。点选代表色，在下方找相近的画面。`,
                      `${photos.length} ${photos.length === 1 ? 'work' : 'works'} in ${categoryCount} ${categoryCount === 1 ? 'category' : 'categories'}. Select a color to find related works below.`,
                    )}
              </p>
              <div className="sp-palette">
                {colors.map((c) => (
                  <button
                    key={c}
                    aria-pressed={ink === c}
                    onClick={() => changeColor(c)}
                    aria-label={t('按此颜色排序', 'Rank by this color') + ' ' + c.toUpperCase()}
                  >
                    <i style={{ backgroundColor: c }} />
                    {c.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="actions">
                <button className="primary" onClick={() => openEditor()}>
                  <PencilLine />
                  {t('布置展墙', 'Arrange wall')}
                </button>
                {photos.length > 0 && (
                  <button className="outline" onClick={() => p.makeBook(ids, title)}>
                    <BookOpen />
                    {t('制作画册', 'Make a book')}
                  </button>
                )}
              </div>
              {!!photos.length && (
                <div className="sp-tools">
                  {p.portfolio && (
                    <button
                      className="textBtn"
                      onClick={() => p.portfolio?.(photos.map((a) => a.id))}
                    >
                      <GalleryVerticalEnd />
                      {t('制作作品集', 'Make portfolio')}
                    </button>
                  )}
                  {photos.length === 6 && p.invite && (
                    <button className="textBtn" onClick={() => p.invite?.(photos.map((a) => a.id))}>
                      <UsersRound />
                      {t('邀好友同选', 'Pick together')}
                    </button>
                  )}
                  {tools.immerse && (
                    <button
                      className="textBtn"
                      onClick={() => tools.immerse?.(photos, photos[0], title)}
                    >
                      <GalleryHorizontal />
                      {t('沉浸看展', 'Immersive gallery')}
                    </button>
                  )}
                  <button className="textBtn" onClick={() => begin('curate', ids.slice(0, 1))}>
                    <Library />
                    {t('从首图策展', 'Curate from the first print')}
                  </button>
                  {photos.length > 1 && (
                    <button className="textBtn" onClick={() => begin('walk', workPair(photos))}>
                      <GalleryHorizontalEnd />
                      {t('从首图漫游到末图', 'Walk from first to last')}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </section>
      <section ref={library} className="sp-library">
        <div className="sp-header">
          <h2>{t('作品库', 'Collection')}</h2>
          <div className="sp-search">
            <Search />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                more(pageSize)
              }}
              placeholder={t('作品、作者、风格', 'Title, artist or style')}
              aria-label={t('搜索作品库', 'Search collection')}
            />
          </div>
        </div>
        {draft && (
          <div className="sp-picker" role="status">
            <span>
              {t('展墙', 'Wall')}　{ids.length} / {wallLimit}
            </span>
            <div>
              {photos.map((a, i) => (
                <button
                  key={a.id}
                  onClick={() => update({ ids: placeWork(ids, a.id) })}
                  aria-label={t('移出已选', 'Deselect') + ' ' + (i + 1)}
                >
                  <img src={path(a)} alt="" />
                  <X />
                </button>
              ))}
            </div>
            <button className="textBtn" onClick={toTop}>
              {t('查看排版', 'Preview')}
            </button>
          </div>
        )}
        <div className="sp-filters">
          <div className="sp-sources" role="group" aria-label={t('作品来源', 'Source')}>
            {(Object.keys(groupNames) as SourceKey[]).map((s) => (
              <button
                key={s}
                aria-pressed={source === s}
                onClick={() => {
                  switchSource(s)
                  more(pageSize)
                }}
              >
                {t(...groupNames[s])} <small>{groups[s].length}</small>
              </button>
            ))}
          </div>
          <span className="sp-select">
            <select
              aria-label={t('筛选领域', 'Category')}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as Cat | '')
                more(pageSize)
              }}
            >
              <option value="">{t('全部领域', 'All categories')}</option>
              {categories.map((c) => (
                <option value={c} key={c}>
                  {category(c, z)}
                </option>
              ))}
            </select>
            <ChevronDown />
          </span>
        </div>
        <div className="sp-context">
          {ink ? (
            <button className="textBtn" onClick={() => tint('')}>
              <i style={{ background: ink }} />
              {t('近似色优先', 'Similar colors first')} {ink.toUpperCase()}
              <X />
            </button>
          ) : (
            <span>
              {draft && full
                ? t(
                    '展墙已满，可先点选上方缩略图移除作品。',
                    'Wall full. Tap a thumbnail above to remove a work.',
                  )
                : source === 'recent'
                  ? t(
                      '只显示本次打开过的大图，刷新后清空。',
                      'Works opened during this visit. Cleared on reload.',
                    )
                  : source === 'works'
                    ? t(
                        '合并收藏、测试选图、灵感夹及灵感板，重复作品只显示一次。',
                        'Saved works, picks, shortlist and boards, with duplicates removed.',
                      )
                    : t(
                        '可点开看大图。隐藏的作品和已屏蔽风格不在这里显示。',
                        'Open any work to view it. Hidden works and muted styles are excluded.',
                      )}
            </span>
          )}
          <span>
            {t(
              '共 ' + items.length + ' 件',
              items.length === 1 ? '1 result' : items.length + ' results',
            )}
          </span>
        </div>
        <div className="sp-grid">
          {shown.map((a) => {
            const selected = ids.includes(a.id)
            return (
              <article key={a.id}>
                <button className="sp-pic" onClick={() => tools.open(a, shown)}>
                  <img loading="lazy" src={path(a)} alt={desc(a, z)} />
                </button>
                <div>
                  <span title={workTitle(a, z) + ' · ' + a.credit}>
                    {workTitle(a, z)}
                    <small>{a.credit}</small>
                  </span>
                  {draft ? (
                    <button
                      aria-pressed={selected}
                      disabled={full && !selected}
                      className="icon"
                      aria-label={
                        (selected
                          ? t('移出展墙', 'Remove from wall')
                          : t('加入展墙', 'Add to wall')) +
                        ' · ' +
                        desc(a, z)
                      }
                      onClick={() => update({ ids: placeWork(ids, a.id) })}
                    >
                      {selected ? <Check /> : <Plus />}
                    </button>
                  ) : (
                    <button
                      className="icon"
                      title={t('从这张开始策展', 'Curate from this work')}
                      aria-label={t('从这张开始策展', 'Curate from this work') + ' · ' + desc(a, z)}
                      onClick={() => begin('curate', [a.id])}
                    >
                      <CirclePlus />
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
        {!shown.length ? (
          <div className="sp-zero">
            <p>
              {query || filter
                ? t('没有符合条件的作品。', 'No matches here.')
                : t('这个来源里暂时没有可显示的作品。', 'No visible works in this source yet.')}
            </p>
            <button
              className="outline"
              onClick={() => {
                if (!groups[source].length) switchSource('catalog')
                resetFilters()
              }}
              disabled={!groups.catalog.length}
            >
              {groups[source].length
                ? t('清除筛选', 'Clear filters')
                : t('浏览全部图库', 'Browse all works')}
            </button>
          </div>
        ) : (
          items.length > limit && (
            <button className="outline sp-more" onClick={() => more(limit + pageSize)}>
              {t('查看更多', 'Show more')}
            </button>
          )
        )}
      </section>
      {!draft && projects.length > 0 && (
        <section className="sp-projects">
          <div className="sp-header">
            <h2>{t('我的项目', 'My projects')}</h2>
            <div className="switch">
              <button
                className={!onlyBooks ? 'selected' : ''}
                aria-pressed={!onlyBooks}
                onClick={() => books(false)}
              >
                {t('全部', 'All')}
              </button>
              <button
                className={onlyBooks ? 'selected' : ''}
                aria-pressed={onlyBooks}
                onClick={() => books(true)}
              >
                {t('有画册', 'With book')}
              </button>
            </div>
          </div>
          {!list.length && (
            <p>
              {t('还没有制作画册，可从展墙开始。', 'Make a book from your wall to see it here.')}
            </p>
          )}
          <div className="sp-project-row">
            {list.slice(0, maxBoards).map((b) => (
              <article key={b.id}>
                <button onClick={() => p.board(b.id)}>
                  <span>
                    {b.ids.length ? (
                      b.ids
                        .slice(0, 3)
                        .map((id) => <img alt="" src={path(byId[id])} key={id} loading="lazy" />)
                    ) : (
                      <Images />
                    )}
                  </span>
                  <strong>{b.name}</strong>
                </button>
                <div>
                  <small>
                    {b.projectOnly ? t('仅用于项目', 'Project only') : t('计入偏好', 'My taste')}
                  </small>
                  {b.book && (
                    <button className="textBtn" onClick={() => p.board(b.id, true)}>
                      <BookOpen />
                      {t('编辑画册', 'Edit book')}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
          {list.length > maxBoards && (
            <button className="outline sp-more" onClick={() => showMore(maxBoards + 8)}>
              {t('更多项目', 'More projects')}
            </button>
          )}
        </section>
      )}
    </main>
  )
}
