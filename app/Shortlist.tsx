'use client'

import { useState } from 'react'
import {
  BookOpenText,
  ChevronDown,
  ChevronUp,
  FolderPlus,
  GripVertical,
  ImagePlus,
  GalleryHorizontalEnd,
  Library,
  Layers,
  Palette,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-react'
import { axes, byId, category, desc, label, path, tags } from '../lib/gallery'
import { cleanBoardText } from '../lib/boards'
import type { Art } from '../lib/engine'
import {
  normalizeShortlist,
  shortlistLimit,
  moveShortlist,
  shortlistPair,
  chooseShortlistSide,
  shortlistMatch,
  compareShortlist,
} from '../lib/shortlist'
import { Dialog } from './ui'
import './shortlist.css'

type Props = {
  zh: boolean
  ids: string[]
  change: (ids: string[]) => void
  save: (ids: string[], name: string) => void
  analyze: (arts: Art[]) => void
  studio: (ids: string[]) => void
  begin?: (page: 'curate' | 'walk', seeds: string[]) => void
  makeBook?: (ids: string[]) => void
  more: () => void
  target?: number[]
}
type Edit = { ids: string[]; pair: string[] }

export default function Shortlist(props: Props) {
  const { zh } = props
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [minimized, minimize] = useState(false)
  const [open, toggle] = useState(false)
  const ids = normalizeShortlist(props.ids)
  const name = t('灵感夹', 'Shortlist')
  // Stay open after clearing, until the user dismisses the undo action.
  if (open)
    return (
      <Dialog title={name} close={() => toggle(false)} name="sl-dialog">
        <ShortlistPanel {...props} ids={ids} close={() => toggle(false)} />
      </Dialog>
    )
  if (!ids.length) return null
  return (
    <div className={'sl-dock' + (minimized ? ' sl-small' : '')} role="group" aria-label={name}>
      <button
        aria-label={t('打开灵感夹', 'Open shortlist') + ' · ' + ids.length + ' / ' + shortlistLimit}
        aria-haspopup="dialog"
        onClick={() => toggle(true)}
      >
        {minimized ? (
          <>
            <Layers aria-hidden />
            <strong>{ids.length}</strong>
          </>
        ) : (
          <>
            <span className="sl-stack" aria-hidden>
              {ids.map((id) => (
                <img alt="" key={id} src={path(byId[id])} />
              ))}
            </span>
            <strong>{name}</strong>
            <span aria-live="polite">
              {ids.length} / {shortlistLimit}
            </span>
          </>
        )}
      </button>
      <button
        className="sl-fold"
        title={
          minimized ? t('展开灵感夹', 'Expand shortlist') : t('收起灵感夹', 'Collapse shortlist')
        }
        aria-expanded={!minimized}
        onClick={() => minimize(!minimized)}
      >
        {minimized ? <ChevronUp /> : <ChevronDown />}
      </button>
    </div>
  )
}

export function ShortlistPanel({
  zh,
  ids,
  change,
  save,
  analyze,
  studio,
  more,
  makeBook,
  begin,
  target,
  close,
}: Props & { close: () => void }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [selection, select] = useState<string[]>([])
  const [history, setHistory] = useState<Edit[]>([])
  const [held, hold] = useState('')
  const [drop, dropOn] = useState('')
  const [name, rename] = useState(t('灵感选集', 'Selected works'))
  const [naming, show] = useState(false)
  const [expanded, expand] = useState(false)
  const [copied, notify] = useState('')
  const title = cleanBoardText(name).trim()
  const pair = shortlistPair(ids, selection)
  const works = ids.map((id) => byId[id])
  const views = pair.map((id) => byId[id])
  const stats = pair.length === 2 ? compareShortlist(views[0], views[1]) : null
  const labels = axes(zh)
  function edit(next: string[]) {
    if (next.join() === ids.join()) return
    setHistory([...history.slice(-19), { ids: ids.slice(), pair }])
    select(shortlistPair(next, pair))
    change(next)
    notify('')
    if (!next.length) show(false)
  }
  function undo() {
    const prior = history.at(-1)
    if (!prior) return
    setHistory(history.slice(0, -1))
    select(prior.pair)
    change(prior.ids)
    notify('')
  }
  function endDrag() {
    hold('')
    dropOn('')
  }
  function visit(action: () => void) {
    close()
    action()
  }
  async function copy(hex: string) {
    try {
      await navigator.clipboard.writeText(hex)
      notify(hex)
    } catch {
      window.prompt(t('复制色值', 'Copy color'), hex)
    }
  }
  const addMore = (
    <button
      disabled={ids.length === shortlistLimit}
      className="textBtn"
      onClick={() => visit(more)}
    >
      <ImagePlus />
      {t('继续选图', 'Add photos')}
    </button>
  )
  return (
    <>
      <div className="sl-head">
        <h2>{t('灵感夹', 'Shortlist')}</h2>
        <span>
          {ids.length} / {shortlistLimit}
        </span>
        <button className="textBtn" disabled={!history.length} onClick={undo}>
          <Undo2 />
          {t('撤销', 'Undo')}
        </button>
        <button className="textBtn" disabled={!ids.length} onClick={() => edit([])}>
          {t('清空', 'Clear')}
        </button>
      </div>
      {!works.length ? (
        <div className="sl-empty">
          <Layers />
          <p>
            {t('灵感夹已清空，可撤销这次操作。', 'Shortlist cleared. You can undo this change.')}
          </p>
          {addMore}
        </div>
      ) : (
        <>
          <div
            className="sl-body"
            role="region"
            tabIndex={0}
            aria-label={t('对比与整理', 'Compare and organize')}
          >
            <div className="sl-present">
              <div className="sl-panels">
                {views.map((art, i) => {
                  const fit = shortlistMatch(art, target)
                  return (
                    <div key={i} className="sl-work">
                      <div className="sl-pick">
                        {stats && <span aria-hidden>{i ? 'B' : 'A'}</span>}
                        {stats ? (
                          <label className="select">
                            <select
                              aria-label={
                                i ? t('右图 B', 'Right photo B') : t('左图 A', 'Left photo A')
                              }
                              value={art.id}
                              onChange={(e) => {
                                select(chooseShortlistSide(ids, pair, i ? 1 : 0, e.target.value))
                                notify('')
                              }}
                            >
                              {works.map((a, j) => (
                                <option key={a.id} value={a.id}>
                                  {j + 1} · {category(a.cat, zh)}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          category(art.cat, zh)
                        )}
                      </div>
                      <div className="sl-main">
                        <img src={path(art)} alt={desc(art, zh)} />
                      </div>
                      <div className="sl-colors">
                        {art.palette.map((color, j) => {
                          const text = t('复制色值 ', 'Copy color ') + color.toUpperCase()
                          return (
                            <button
                              key={j}
                              style={{ backgroundColor: color }}
                              title={text}
                              aria-label={text}
                              onClick={() => copy(color.toUpperCase())}
                            />
                          )
                        })}
                      </div>
                      <p>
                        {tags(art).map((tag, j) => (
                          <span key={tag}>
                            {j > 0 ? ' · ' : ''}
                            {stats?.shared.includes(tag) ? <b>{label(tag, zh)}</b> : label(tag, zh)}
                          </span>
                        ))}
                      </p>
                      {fit !== null && (
                        <p className="sl-score">
                          {t('DNA 匹配', 'DNA fit')} <b>{fit}</b> / 100
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
              <div role="status" className="sl-copy">
                {copied
                  ? t('已复制 ', 'Copied ') + copied
                  : t('点色卡复制色值', 'Select a swatch to copy its color')}
              </div>
              {stats ? (
                <section className="sl-chart">
                  <div className="sl-chart-head">
                    <h3>
                      {expanded
                        ? t('八维对照', 'Visual traits')
                        : t('主要差异', 'Biggest differences')}
                    </h3>
                    <button
                      className="textBtn"
                      aria-expanded={expanded}
                      onClick={() => expand(!expanded)}
                    >
                      {expanded ? t('收起', 'Show less') : t('全部 8 项', 'All 8 traits')}
                      {expanded ? <ChevronUp /> : <ChevronDown />}
                    </button>
                  </div>
                  {stats.traits.slice(0, expanded ? 8 : 3).map(({ i, left, right }) => (
                    <div className="sl-line" key={i}>
                      <span>{labels[i][0]}</span>
                      <div className="sl-track" aria-hidden>
                        <i style={{ left: left + '%' }} />
                        <i style={{ left: right + '%' }} />
                      </div>
                      <span>{labels[i][1]}</span>
                      <b>A {left}</b>
                      <b>B {right}</b>
                    </div>
                  ))}
                  <p>
                    {t(
                      '数值越高，越接近右侧描述。',
                      'Higher scores lean toward the label on the right.',
                    )}
                  </p>
                </section>
              ) : (
                <p className="sl-hint">
                  {t(
                    '再选一张，就能并排比较两张作品。',
                    'Add another photo to compare them side by side.',
                  )}
                </p>
              )}
            </div>
            <section className="sl-sort">
              <div className="sl-sort-head">
                <h3>{t('作品顺序', 'Photo order')}</h3>
                {addMore}
              </div>
              <ol>
                {works.map((art, i) => {
                  const number = i + 1
                  const tag = pair.indexOf(art.id)
                  return (
                    <li
                      key={art.id}
                      draggable={ids.length > 1}
                      className={drop === art.id && held !== art.id ? 'sl-over' : ''}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move'
                        e.dataTransfer.setData('text/plain', art.id)
                        hold(art.id)
                      }}
                      onDragOver={(e) => {
                        if (held) {
                          e.preventDefault()
                          dropOn(art.id)
                        }
                      }}
                      onDrop={(e) => {
                        if (!held) return
                        e.preventDefault()
                        edit(moveShortlist(ids, ids.indexOf(held), i))
                        endDrag()
                      }}
                      onDragEnd={endDrag}
                    >
                      <GripVertical aria-hidden />
                      <img src={path(art)} draggable={false} alt="" />
                      <div>
                        <span>
                          {number} · {category(art.cat, zh)}{' '}
                          {stats && tag >= 0 && <b>{tag ? 'B' : 'A'}</b>}
                        </span>
                        <small title={art.credit}>{art.credit}</small>
                      </div>
                      <button
                        disabled={!i}
                        title={t('上移作品 ', 'Move photo up ') + number}
                        onClick={() => edit(moveShortlist(ids, i, i - 1))}
                      >
                        <ChevronUp />
                      </button>
                      <button
                        disabled={i === ids.length - 1}
                        title={t('下移作品 ', 'Move photo down ') + number}
                        onClick={() => edit(moveShortlist(ids, i, i + 1))}
                      >
                        <ChevronDown />
                      </button>
                      <button
                        title={t('移除作品 ', 'Remove photo ') + number}
                        onClick={() => edit(ids.filter((id) => id !== art.id))}
                      >
                        <X />
                      </button>
                    </li>
                  )
                })}
              </ol>
              <p>
                {t(
                  '灵感夹保存在本机。存为灵感板会计入偏好，存板做画册默认仅用于项目。可在灵感板切换用途。',
                  'Your shortlist stays on this device. Saving a board informs your taste. Books start as projects. Change this on the board anytime.',
                )}
              </p>
            </section>
          </div>
          {naming ? (
            <form
              className="sl-foot"
              onSubmit={(e) => {
                e.preventDefault()
                if (title) visit(() => save(ids, title))
              }}
            >
              <input
                aria-label={t('灵感板名称', 'Board name')}
                placeholder={t('灵感板名称', 'Board name')}
                value={name}
                autoFocus
                onFocus={(e) => e.target.select()}
                maxLength={40}
                onChange={(e) => rename(e.target.value)}
              />
              <button className="textBtn" type="button" onClick={() => show(false)}>
                {t('取消', 'Cancel')}
              </button>
              <button className="primary" type="submit" disabled={!title}>
                {t('保存', 'Save')}
              </button>
            </form>
          ) : (
            <div className="sl-foot">
              <button className="textBtn" onClick={() => visit(() => analyze(works))}>
                <Palette />
                {t('整组分析', 'Analyze set')}
              </button>
              <button className="textBtn" onClick={() => visit(() => studio(ids))}>
                <SlidersHorizontal />
                {t('去实验室', 'Studio')}
              </button>
              {begin && (
                <button className="textBtn" onClick={() => visit(() => begin('curate', ids))}>
                  <Library />
                  {t('灵感策展', 'Curate a show')}
                </button>
              )}
              {begin && pair.length === 2 && (
                <button className="textBtn" onClick={() => visit(() => begin('walk', pair))}>
                  <GalleryHorizontalEnd />
                  {t('两图漫游', 'Walk between these two')}
                </button>
              )}
              {makeBook && (
                <button className="textBtn" onClick={() => visit(() => makeBook(ids))}>
                  <BookOpenText />
                  {t('存板做画册', 'Save as book')}
                </button>
              )}
              <button className="primary" onClick={() => show(true)}>
                <FolderPlus />
                {t('存为灵感板', 'Save as board')}
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}
