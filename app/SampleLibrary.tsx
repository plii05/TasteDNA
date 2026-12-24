'use client'
import { useState, useRef } from 'react'
import { Check, X } from 'lucide-react'
import { categories, category, desc, label, path, tags } from '../lib/gallery'
import type { Art, Cat } from '../lib/engine'
import { newCategories, sampleList, toggleSample, type Collection } from '../lib/samples'
import { referenceLimit } from '../lib/visualSet'
import { Dialog } from './ui'
import './samples.css'

type Props = {
  zh: boolean
  taken: number
  used: string[]
  saved: string[]
  close: () => void
  apply: (arts: Art[]) => void
}
export default function SampleLibrary({ zh, taken, used, saved, close, apply }: Props) {
  const [scope, source] = useState<Collection>('all')
  const [cat, filter] = useState<Cat | ''>('')
  const [style, chooseStyle] = useState('')
  const [selection, choose] = useState<Art[]>([])
  const grid = useRef<HTMLDivElement>(null)
  function top() {
    if (grid.current) grid.current.scrollTop = 0
  }
  const t = (cn: string, en: string) => (zh ? cn : en)
  const available = sampleList(scope, cat, '', saved, used)
  const photos = style ? available.filter((a) => tags(a).includes(style)) : available
  const options = Array.from(new Set(available.flatMap(tags))).sort((a, b) =>
    label(a, zh).localeCompare(label(b, zh), zh ? 'zh' : 'en'),
  )
  const remaining = referenceLimit - taken
  const full = selection.length >= remaining
  const title = t('自选样图', 'Choose examples')
  const commit = taken ? t('添加到参考图', 'Add to selection') : t('开始分析', 'Analyze')
  return (
    <Dialog name="sample-library" title={title} close={close}>
      <header className="sam-top">
        <h2>{title}</h2>
        <div className="sam-filter">
          <div role="group" aria-label={t('样图来源', 'Source')}>
            {(['all', 'new', 'saved'] as const).map((s, i) => (
              <button
                key={s}
                aria-pressed={scope === s}
                onClick={() => {
                  if (s === 'new' && cat && !newCategories.has(cat)) filter('')
                  source(s)
                  chooseStyle('')
                  top()
                }}
              >
                {[t('全部', 'All'), t('本次新增', 'New'), t('我的收藏', 'Saved')][i]}
              </button>
            ))}
          </div>
          <div className="sam-selectors">
            <span className="select">
              <select
                aria-label={t('样图领域', 'Category')}
                value={cat}
                onChange={(e) => {
                  filter(e.target.value as Cat | '')
                  chooseStyle('')
                  top()
                }}
              >
                <option value="">{t('所有领域', 'All categories')}</option>
                {categories
                  .filter((c) => scope !== 'new' || newCategories.has(c))
                  .map((c) => (
                    <option key={c} value={c}>
                      {category(c, zh)}
                    </option>
                  ))}
              </select>
            </span>
            <span className="select">
              <select
                aria-label={t('样图风格', 'Style')}
                value={style}
                onChange={(e) => {
                  chooseStyle(e.target.value)
                  top()
                }}
              >
                <option value="">{t('所有风格', 'All styles')}</option>
                {options.map((tag) => (
                  <option key={tag} value={tag}>
                    {label(tag, zh)}
                  </option>
                ))}
              </select>
            </span>
          </div>
        </div>
        <p className="sam-counter" role="status">
          {zh
            ? '共 ' + photos.length + ' 张'
            : photos.length + (photos.length === 1 ? ' work' : ' works')}{' '}
          ·{' '}
          {full
            ? t('已达上限，取消一张可换选', 'Limit reached. Remove a pick to swap.')
            : zh
              ? '还可选 ' + (remaining - selection.length) + ' 张'
              : 'Choose up to ' + (remaining - selection.length) + ' more'}
        </p>
      </header>
      <div className="sam-grid" ref={grid}>
        {photos.length ? (
          photos.map((a, index) => {
            const n = selection.findIndex((b) => b.id === a.id)
            return (
              <button
                key={a.id}
                type="button"
                aria-pressed={n >= 0}
                aria-label={desc(a, zh) + ' · ' + (index + 1)}
                disabled={full && n < 0}
                onClick={() => choose((s) => toggleSample(s, a, taken))}
              >
                <img alt="" loading="lazy" src={path(a)} draggable={false} />
                {n >= 0 && (
                  <span>
                    <Check size={14} />
                    {n + 1}
                  </span>
                )}
              </button>
            )
          })
        ) : (
          <p>
            {scope === 'saved' && !saved.length
              ? t('还没有收藏。可以先从全部样图里选。', 'No saved photos yet. Try All.')
              : t('这里没有可选图片，换个筛选试试。', 'No more pictures here. Try another filter.')}
          </p>
        )}
      </div>
      <div className="sam-tray">
        <div className="sample-chosen">
          {selection.map((a, i) => (
            <button
              key={a.id}
              aria-label={t('移除第 ' + (i + 1) + ' 张', 'Remove pick ' + (i + 1))}
              onClick={() => choose((s) => toggleSample(s, a, taken))}
            >
              <img src={path(a)} alt="" />
              <X size={15} />
            </button>
          ))}
          {!selection.length && <p>{t('可跨领域多选', 'Mix and match categories')}</p>}
        </div>
        <button className="primary" disabled={!selection.length} onClick={() => apply(selection)}>
          {commit} · {selection.length}/{remaining}
        </button>
      </div>
    </Dialog>
  )
}
