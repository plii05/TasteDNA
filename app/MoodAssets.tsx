'use client'
import { useState, useMemo } from 'react'
import { Search, Plus, Check, Replace, ChevronDown, X } from 'lucide-react'
import type { Board } from './Boards'
import { byId, category, categories, path, workTitle, desc, extension } from '../lib/studioGallery'
import { visualIntent } from '../lib/visualIntent'
import type { Art } from '../lib/engine'

export default function MoodAssets({
  zh,
  boards,
  hidden,
  muted,
  pool,
  suggestions,
  ids,
  add,
  replace,
  cancel,
}: {
  zh: boolean
  boards: Board[]
  pool: Art[]
  hidden: string[]
  muted: string[]
  suggestions: Art[]
  ids: string[]
  add: (a: Art) => void
  replace: boolean
  cancel: () => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [source, choose] = useState('smart'),
    [board, setBoard] = useState('main'),
    [cat, categoryTo] = useState(''),
    [q, write] = useState(''),
    [end, more] = useState(24)
  const input = q.trim()
  const result = useMemo(
    () => (input ? visualIntent({ query: input, zh, hidden, muted }) : undefined),
    [input, zh, hidden.join(','), muted.join(',')],
  )
  const allowed = new Set(pool.map((a) => a.id))
  const inBoard =
    boards
      .find((x) => x.id === board)
      ?.ids.filter((id) => allowed.has(id))
      .map((id) => byId[id]) ?? []
  const extra = input
    ? pool.filter(
        (a) =>
          extension(a.id) &&
          [desc(a, true), desc(a, false), a.id, a.source, a.credit]
            .join(' ')
            .toLowerCase()
            .includes(input.toLowerCase()),
      )
    : []
  const list =
    source === 'smart'
      ? suggestions
      : source === 'saved'
        ? inBoard
        : (result ? [...extra, ...result.items] : pool).filter(
            (x) => !cat || (cat === ':studio' ? !!extension(x.id) : x.cat === cat),
          )
  return (
    <div className="mw-assets">
      <div className="mw-between">
        <h3>{t('图片素材', 'Images')}</h3>
        <small>{ids.length} / 12</small>
      </div>
      <div className="mw-seg">
        {['smart', 'all', 'saved'].map((s, i) => (
          <button
            key={s}
            type="button"
            aria-pressed={source === s}
            onClick={() => {
              choose(s)
              more(24)
            }}
          >
            {(zh ? ['相似', '图库', '收藏'] : ['Related', 'Gallery', 'Saved'])[i]}
          </button>
        ))}
      </div>
      {source === 'all' && (
        <>
          <label className="mw-input">
            <Search />
            <input
              value={q}
              aria-label={t('搜索图库', 'Search gallery')}
              maxLength={120}
              autoComplete="off"
              placeholder={t('搜索画面或风格', 'Search by style')}
              onChange={(e) => {
                write(e.target.value)
                more(24)
              }}
            />
            {q && (
              <button title={t('清空搜索', 'Clear query')} onClick={() => write('')}>
                <X />
              </button>
            )}
          </label>
          <label className="mw-pick">
            <select
              aria-label={t('选择领域', 'Select category')}
              value={cat}
              onChange={(e) => {
                categoryTo(e.target.value)
                more(24)
              }}
            >
              <option value="">{t('全部领域', 'All categories')}</option>
              <option value=":studio">{t('扩展素材', 'Studio additions')}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {category(c, zh)}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
        </>
      )}
      {source === 'saved' && (
        <label className="mw-pick">
          <select
            aria-label={t('选择灵感板', 'Source board')}
            value={board}
            onChange={(e) => {
              setBoard(e.target.value)
              more(24)
            }}
          >
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name || t('我的收藏', 'Saved')}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
      )}
      {replace ? (
        <button className="mw-replacing" onClick={cancel}>
          {t('点图替换 · 取消', 'Replacing · Cancel')}
          <X />
        </button>
      ) : (
        <p className="mw-hint">
          {ids.length >= 12
            ? t('已满。选中画面可替换。', 'Full. Select an image to replace.')
            : source === 'smart' && ids.length
              ? t('根据配色与风格推荐', 'Based on palette and style')
              : t('点击图片加入画布', 'Choose an image to add')}
        </p>
      )}
      <div className="mw-scroller">
        {!list.length ? (
          <p className="mw-hint">
            {source === 'saved'
              ? t('还没有可用的收藏，试试图库。', 'No visible works. Try Gallery.')
              : t('没有匹配作品，换个条件试试。', 'No matches. Try another search.')}
          </p>
        ) : (
          <div className="mw-thumbs">
            {list.slice(0, end).map((a) => {
              const used = ids.includes(a.id),
                title = workTitle(a, zh)
              return (
                <button
                  key={a.id}
                  title={title}
                  aria-label={
                    (used
                      ? t('已使用', 'Used')
                      : replace
                        ? t('替换为', 'Replace with')
                        : t('添加图片', 'Add image')) +
                    ' · ' +
                    title
                  }
                  disabled={used || (!replace && ids.length >= 12)}
                  onClick={() => add(a)}
                >
                  <img src={path(a)} alt="" loading="lazy" />
                  <span>{used ? <Check /> : replace ? <Replace /> : <Plus />}</span>
                </button>
              )
            })}
          </div>
        )}
        {list.length > end && (
          <button className="mw-outline mw-wide" onClick={() => more(end + 24)}>
            {t('加载更多', 'More images')}
          </button>
        )}
      </div>
    </div>
  )
}
