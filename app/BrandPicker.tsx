'use client'

import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ImagePlus, Search, Sparkles, X } from 'lucide-react'
import { all, byId, categories, category, desc, details, path, workTitle } from '../lib/gallery'
import type { Art } from '../lib/engine'
import { visualIntent } from '../lib/visualIntent'
import { Dialog } from './ui'
import './brandPicker.css'

const limit = 4
const pageSize = 24
const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/[-·,，、\s]+/gu, ' ')

type Props = {
  simple?: boolean
  zh: boolean
  pool: Art[]
  ids: string[]
  apply: (ids: string[], derive: boolean) => void
  close: () => void
}

export default function BrandPicker({ zh, pool, ids, apply, close, simple }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const title = t('选择参考图', 'Choose reference images')
  const [chosen, choose] = useState(() => [...new Set(ids)])
  const [query, write] = useState('')
  const [kind, filter] = useState('')
  const [count, more] = useState(pageSize)
  const field = useRef<HTMLInputElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const search = useDeferredValue(normalize(query))
  const { allowed, entries, hidden } = useMemo(() => {
    const allowed = new Set(pool.map((a) => a.id).filter((id) => Object.hasOwn(byId, id)))
    const entries = Array.from(allowed, (id) => {
      const a = byId[id]
      const titles = normalize([workTitle(a, true), workTitle(a, false)].join(' '))
      const words = normalize(
        [
          category(a.cat, true),
          category(a.cat, false),
          desc(a, true),
          desc(a, false),
          details[id]?.author,
          a.credit,
        ].join(' '),
      )
      return { a, titles, words }
    })
    const hidden = all.filter((a) => !allowed.has(a.id)).map((a) => a.id)
    return { allowed, entries, hidden }
  }, [pool])
  // Recheck the source pool even if it changes while the modal is open.
  const selected = chosen.filter((id) => allowed.has(id)).slice(0, limit)
  const full = selected.length === limit
  const results = useMemo(() => {
    if (!search) return entries.map((x) => x.a)
    const words = search.split(' ')
    const direct = entries.filter((e) => words.every((term) => e.words.includes(term)))
    if (direct.length)
      return direct
        .sort((a, b) => Number(b.titles.includes(search)) - Number(a.titles.includes(search)))
        .map((x) => x.a)
    // Combined subjects and synonyms use the same local search vocabulary as the gallery.
    const match = visualIntent({ query: search, zh, hidden, muted: [] })
    if (!match.chips.length || match.unknown.length) return []
    return match.items.filter((a) => allowed.has(a.id))
  }, [search, zh, entries, allowed, hidden])
  const list = kind ? results.filter((a) => a.cat === kind) : results
  const reset = () => {
    more(pageSize)
    if (scroll.current) scroll.current.scrollTop = 0
  }
  function update(id: string) {
    if (!allowed.has(id)) return
    if (selected.includes(id)) choose(selected.filter((x) => x !== id))
    else if (!full) choose([...selected, id])
  }
  const hint = full
    ? t(
        '已选满，移除后可换图。点缩略图设为主图。',
        'Remove a selection to add more. Tap a thumbnail to make it the lead.',
      )
    : t(
        '选 1–4 张，点击已选缩略图设为主图。',
        'Pick 1–4 images. Tap a selected thumbnail to make it the lead.',
      )
  return (
    <Dialog name="bip-picker" title={title} close={close}>
      <div className="bip-heading">
        <h2>{title}</h2>
        <span aria-live="polite">
          {selected.length} / {limit}
        </span>
      </div>
      <div className="bip-tray">
        <div className="bip-selected">
          {Array.from({ length: limit }, (_, i) => {
            const id = selected[i]
            if (!id)
              return (
                <div className="bip-space" key={'blank-' + i} aria-hidden="true">
                  <ImagePlus />
                </div>
              )
            const art = byId[id]
            const name = workTitle(art, zh)
            const role =
              (i ? t('设为主图', 'Set as lead') : t('当前主图', 'Current lead')) + ' · ' + name
            return (
              <div className="bip-slot" key={id}>
                <button
                  type="button"
                  className="bip-lead"
                  title={role}
                  aria-label={role}
                  aria-pressed={!i}
                  onClick={() => choose([id, ...selected.filter((x) => x !== id)])}
                >
                  <img src={path(art)} alt="" />
                  {!i && <span>{t('主图', 'Lead')}</span>}
                </button>
                <button
                  className="bip-remove"
                  type="button"
                  aria-label={t('移除', 'Remove') + ' · ' + name}
                  onClick={() => update(id)}
                >
                  <X />
                </button>
              </div>
            )
          })}
        </div>
        <div className="bip-message">
          <p>{hint}</p>
          <button type="button" disabled={!selected.length} onClick={() => choose([])}>
            {t('清空重选', 'Clear all')}
          </button>
        </div>
      </div>
      <div className="bip-filters">
        <div className="bip-search">
          <Search />
          <input
            ref={field}
            value={query}
            autoComplete="off"
            maxLength={100}
            aria-label={t('搜索参考图', 'Search reference images')}
            placeholder={t('题材、作品名或风格', 'Subject, title or style')}
            onChange={(e) => {
              write(e.target.value)
              reset()
            }}
          />
          {query && (
            <button
              type="button"
              aria-label={t('清空搜索', 'Clear search')}
              onClick={() => {
                write('')
                reset()
                field.current?.focus()
              }}
            >
              <X />
            </button>
          )}
        </div>
        <div className="bip-filter">
          <select
            value={kind}
            aria-label={t('参考图类别', 'Reference category')}
            onChange={(e) => {
              filter(e.target.value)
              reset()
            }}
          >
            <option value="">{t('全部类别', 'All categories')}</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {category(c, zh)}
              </option>
            ))}
          </select>
          <ChevronDown />
        </div>
      </div>
      <div className="bip-meta" role="status">
        {zh
          ? '共 ' + list.length + ' 件作品'
          : list.length + (list.length === 1 ? ' work' : ' works')}
      </div>
      <div className="bip-scroll" ref={scroll} aria-busy={search !== normalize(query)}>
        <div className="bip-grid">
          {list.slice(0, count).map((a) => {
            const picked = selected.includes(a.id)
            const name = workTitle(a, zh)
            return (
              <button
                type="button"
                key={a.id}
                className="bip-art"
                title={name}
                aria-pressed={picked}
                aria-label={
                  (picked ? t('取消选择', 'Deselect') : t('选择', 'Select')) + ' · ' + name
                }
                disabled={!picked && full}
                onClick={() => update(a.id)}
              >
                <span className="bip-frame">
                  <img src={path(a)} alt="" loading="lazy" decoding="async" />
                  {picked && (
                    <span className="bip-mark">
                      <Check />
                    </span>
                  )}
                </span>
                <span className="bip-title">{name}</span>
              </button>
            )
          })}
        </div>
        {count < list.length && (
          <button className="bip-more" type="button" onClick={() => more(count + pageSize)}>
            {t('加载更多', 'Load more')}
            <ChevronDown />
          </button>
        )}
        {!list.length && (
          <div className="bip-empty">
            <p>
              {entries.length
                ? t(
                    '没有匹配的参考图，请调整关键词或类别。',
                    'No matches. Try another keyword or category.',
                  )
                : t('暂无可用的参考图。', 'No reference images are available.')}
            </p>
            {(kind || query) && (
              <button
                type="button"
                onClick={() => {
                  filter('')
                  write('')
                  reset()
                }}
              >
                {t('重置筛选', 'Reset filters')}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="bip-actions">
        <button type="button" disabled={!selected.length} onClick={() => apply(selected, false)}>
          {simple ? t('使用选图', 'Use images') : t('仅更换图片', 'Replace images')}
        </button>
        {!simple && (
          <button type="button" disabled={!selected.length} onClick={() => apply(selected, true)}>
            <Sparkles />
            {t('从选图生成风格', 'Create style')}
          </button>
        )}
      </div>
    </Dialog>
  )
}
