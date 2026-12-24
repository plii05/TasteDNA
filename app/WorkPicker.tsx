'use client'
import { useState } from 'react'
import { Check, ArrowLeft, ArrowRight, X } from 'lucide-react'
import type { Cat } from '../lib/engine'
import { byId, categories, category, desc, path, workTitle } from '../lib/gallery'
import { findWorks, placeWork } from '../lib/space'
import type { CollectionIndex } from '../lib/folio'
import { Dialog } from './ui'

export function Byline({
  zh,
  name,
  bio,
  change,
}: {
  zh: boolean
  name: string
  bio: string
  change: (patch: { name?: string; bio?: string }) => void
}) {
  return (
    <div className="pf-byline">
      <label>
        {zh ? '昵称' : 'Name'}
        <input
          maxLength={20}
          value={name}
          placeholder={zh ? '选填' : 'Optional'}
          onChange={(e) => change({ name: e.target.value })}
        />
      </label>
      <label>
        {zh ? '简介' : 'Bio'}
        <input
          maxLength={96}
          value={bio}
          placeholder={zh ? '用一句话介绍自己' : 'A line about yourself'}
          onChange={(e) => change({ bio: e.target.value })}
        />
      </label>
    </div>
  )
}

export function Sequence({
  ids,
  change,
  zh,
}: {
  ids: string[]
  change: (ids: string[]) => void
  zh: boolean
}) {
  return (
    <div className="pf-sequence">
      {ids.map((id, i) => {
        const art = byId[id],
          title = workTitle(art, zh)
        return (
          <div key={id}>
            <img src={path(art)} alt={desc(art, zh)} />
            <button
              className="pf-remove"
              onClick={() => change(ids.filter((k) => k !== id))}
              aria-label={(zh ? '移除 ' : 'Remove ') + title}
            >
              <X />
            </button>
            <div>
              <button
                disabled={i === 0}
                onClick={() => change(placeWork(ids, id, i - 1))}
                aria-label={(zh ? '前移 ' : 'Move earlier ') + title}
              >
                <ArrowLeft />
              </button>
              <button
                disabled={i === ids.length - 1}
                onClick={() => change(placeWork(ids, id, i + 1))}
                aria-label={(zh ? '后移 ' : 'Move later ') + title}
              >
                <ArrowRight />
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default function WorkPicker({
  index,
  zh,
  initial,
  blocked = [],
  apply,
  close,
  allowEmpty = false,
  single = false,
}: {
  index: CollectionIndex
  zh: boolean
  initial: string[]
  blocked?: string[]
  apply: (ids: string[]) => void
  close: () => void
  allowEmpty?: boolean
  single?: boolean
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [picked, set] = useState(initial),
    [query, search] = useState(''),
    [cat, filter] = useState<Cat | ''>('')
  const { groups } = index
  const sources: [string, string, string[]][] = [
    ['catalog', t('全部作品', 'Entire gallery'), groups.catalog],
    ['works', t('我的选图', 'My picks'), groups.works],
    ['saved', t('我的收藏', 'Saved'), groups.saved],
    ['shelf', t('灵感夹', 'Shortlist'), groups.shelf],
    ['selected', t('测试偏好', 'Test picks'), groups.selected],
    ['recent', t('最近浏览', 'Recently viewed'), groups.recent],
    ...index.projects
      .filter((b) => b.ids.length)
      .map((b): [string, string, string[]] => ['board/' + b.id, b.name, b.ids]),
  ]
  const [source, choose] = useState(
    groups.works.some((id) => !blocked.includes(id)) ? 'works' : 'catalog',
  )
  const [limit, more] = useState(36)
  const results = findWorks(
    (sources.find(([s]) => s === source)?.[2] ?? []).filter((id) => !blocked.includes(id)),
    cat,
    query,
    '',
  )
  const title = t('挑选作品', 'Choose works')
  return (
    <Dialog name="pf-modal pf-picker" title={title} close={close}>
      <h2>{title}</h2>
      <div className="pf-search">
        <select
          value={source}
          aria-label={t('选图来源', 'Source')}
          onChange={(e) => {
            choose(e.target.value)
            more(36)
          }}
        >
          {sources.map(([key, label, ids]) => (
            <option key={key} value={key}>
              {label} · {ids.filter((id) => !blocked.includes(id)).length}
            </option>
          ))}
        </select>
        <select
          value={cat}
          aria-label={t('领域', 'Category')}
          onChange={(e) => {
            filter(e.target.value as Cat | '')
            more(36)
          }}
        >
          <option value="">{t('全部领域', 'All categories')}</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {category(c, zh)}
            </option>
          ))}
        </select>
        <input
          type="search"
          placeholder={t('搜索作品、作者、风格', 'Title, artist, style')}
          aria-label={t('搜索作品', 'Search works')}
          value={query}
          onChange={(e) => {
            search(e.target.value)
            more(36)
          }}
        />
      </div>
      <div className="pf-tray">
        {picked.map((id) => (
          <button
            key={id}
            aria-label={(zh ? '取消选择 ' : 'Deselect ') + workTitle(byId[id], zh)}
            onClick={() => set(placeWork(picked, id))}
          >
            <img alt="" src={path(byId[id])} />
            <X />
          </button>
        ))}
        <button className="textBtn" disabled={!picked.length} onClick={() => set([])}>
          {t('清空所选', 'Clear')}
        </button>
      </div>
      <p className="pf-note" role="status">
        {single
          ? t('点选一张作品，再次点按可取消。', 'Pick one work. Select it again to undo.')
          : picked.length === 6
            ? t('已选满 6 张，取消一张即可替换。', 'Six selected. Deselect one to swap it.')
            : blocked.length
              ? t('已略过其他章节里的作品。', 'Works in other chapters are excluded.')
              : t('按选择顺序排列，首张作为封面。', 'Choose in order, with the cover first.')}
      </p>
      <div className="pf-pool" key={source + query + cat}>
        {results.slice(0, limit).map((a) => {
          const pos = picked.indexOf(a.id)
          return (
            <button
              key={a.id}
              aria-label={desc(a, zh)}
              aria-pressed={pos !== -1}
              disabled={!single && pos === -1 && picked.length >= 6}
              onClick={() => set(single ? (pos === -1 ? [a.id] : []) : placeWork(picked, a.id))}
            >
              <img src={path(a)} alt="" loading="lazy" />
              {pos !== -1 && <b>{pos + 1}</b>}
            </button>
          )
        })}
        {!results.length && (
          <p>
            {t(
              '没有符合条件的作品。试试其他来源或关键词。',
              'No matches. Try a different source or keyword.',
            )}
          </p>
        )}
        {limit < results.length && (
          <button className="outline" onClick={() => more(limit + 36)}>
            {t('加载更多', 'Show more')}
          </button>
        )}
      </div>
      <div className="pf-end">
        <span>
          {picked.length} / {single ? 1 : 6}
        </span>
        <button
          className="primary"
          disabled={!allowEmpty && !picked.length}
          onClick={() => apply(picked)}
        >
          <Check />
          {t('确认选图', 'Apply selection')}
        </button>
      </div>
    </Dialog>
  )
}
