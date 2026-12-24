'use client'
import { useMemo, useState } from 'react'
import { BookOpen, Check, ChevronDown, Download, Images, LibraryBig, RefreshCw } from 'lucide-react'
import type { AppState } from '../lib/archive'
import type { Art } from '../lib/engine'
import { bookLimit, bookText, type Book } from '../lib/book'
import { pageCount, saveBookPDF } from '../lib/bookPages'
import { makeEdition, visibleWorks, type EditionOptions } from '../lib/editionMaker'
import { edits } from '../lib/edits'
import { byId, desc, path, workTitle } from '../lib/gallery'
import { Print } from './Books'
import BookReader from './BookReader'
import './autoBook.css'

type Props = {
  state: AppState
  handoff?: { ids: string[]; title: string }
  focus: Art[]
  results: Art[]
  find: () => void
  create: (book: Book) => void
}
type Source = { key: string; label: string; ids: string[]; title?: string }
function sourceList(p: Props) {
  const { zh, boards, hidden, muted, shortlist } = p.state
  const t = (a: string, b: string) => (zh ? a : b)
  const list: Source[] = []
  const add = (source: Source) => {
    const ids = visibleWorks(source.ids, hidden, muted ?? []).map((a) => a.id)
    if (ids.length) list.push({ ...source, ids })
  }
  if (p.handoff)
    add({ key: 'from', label: t('刚刚送入的作品', 'From the assistant'), ...p.handoff })
  add({ key: 'picks', label: t('本次选图', 'Your picks'), ids: p.focus.map((a) => a.id) })
  add({ key: 'query', label: t('本次搜索', 'Search results'), ids: p.results.map((a) => a.id) })
  add({ key: 'shelf', label: t('灵感夹', 'Shortlist'), ids: shortlist ?? [] })
  for (const board of boards)
    add({
      key: 'board-' + board.id,
      label: board.id === 'main' ? t('我的收藏', 'Saved') : board.name,
      ids: board.ids,
    })
  for (const edit of edits.slice(0, 4))
    add({
      key: 'sample-' + edit.slug,
      label: t('示例 · ', 'Sample · ') + t(edit.zh, edit.en),
      ids: edit.ids,
      title: t(edit.zh, edit.en),
    })
  return list
}

export default function AutoBook(p: Props) {
  const { zh } = p.state
  const t = (a: string, b: string) => (zh ? a : b)
  const sources = useMemo(() => sourceList(p), [p.state, p.focus, p.results, p.handoff])
  const [source, choose] = useState('')
  const current = sources.find((s) => s.key === source) ?? sources[0]
  return (
    <>
      <div className="ab-source">
        <label>
          <span>{t('作品来源', 'Use works from')}</span>
          <span>
            <select
              aria-label={t('作品来源', 'Use works from')}
              value={current?.key ?? ''}
              disabled={!current}
              onChange={(e) => choose(e.target.value)}
            >
              {sources.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label} · {s.ids.length}
                </option>
              ))}
            </select>
            <ChevronDown />
          </span>
        </label>
        <button className="textBtn" onClick={p.find}>
          <Images />
          {t('重新选图', 'Pick other works')}
        </button>
      </div>
      {current ? (
        <LayoutSheet
          key={current.key + '|' + current.ids.slice(0, bookLimit).join(',')}
          source={current}
          create={p.create}
          zh={zh}
        />
      ) : (
        <p>{t('没有可见作品，请先选图。', 'No works available. Choose your images first.')}</p>
      )}
    </>
  )
}

function LayoutSheet({
  source,
  zh,
  create,
}: {
  source: Source
  zh: boolean
  create: Props['create']
}) {
  const t = (a: string, b: string) => (zh ? a : b)
  const [thread, sort] = useState<EditionOptions['thread']>(
    source.key === 'from' ? 'original' : 'color',
  )
  const [layout, bind] = useState<EditionOptions['layout']>('album')
  const [paper, pickPaper] = useState<EditionOptions['paper']>('auto')
  const [ownTitle, rename] = useState<string | undefined>()
  const [fromSource, setFromSource] = useState(true)
  const [hero, feature] = useState('')
  const [reading, read] = useState<number | null>(null)
  const [prog, progress] = useState(''),
    [fail, retry] = useState(false)
  const [n, length] = useState(Math.min(source.ids.length, bookLimit))
  const list = source.ids.slice(0, n)
  const book = useMemo(
    () =>
      makeEdition(
        list.map((id) => byId[id]),
        {
          zh,
          hero,
          thread,
          layout,
          paper,
          title: ownTitle ?? (fromSource ? source.title : undefined),
        },
      )!,
    [zh, hero, thread, layout, paper, ownTitle, fromSource, source.title, list.join()],
  )
  const total = pageCount(book)
  async function pdf() {
    if (prog) return
    retry(false)
    progress('0 / ' + total)
    try {
      await saveBookPDF(book, zh, (at, max) => progress(at + ' / ' + max))
    } catch {
      retry(true)
    } finally {
      progress('')
    }
  }
  const automaticTitle = ownTitle === undefined || !ownTitle.trim()
  return (
    <section className="ab-layout" aria-label={t('画册草稿', 'Book draft')}>
      <div className="ab-stage" data-theme-paper={book.theme}>
        <button
          className="ab-cover"
          aria-label={t('翻阅全书', 'Read book')}
          onClick={() => read(0)}
        >
          <Print book={book} zh={zh} />
        </button>
        <div>
          <button onClick={() => read(0)}>
            <BookOpen /> {t('翻阅预览', 'Preview')} · {total}
            {t(' 页', ' pages')}
          </button>
        </div>
      </div>
      <div className="ab-config">
        <div className="ab-lead">
          <strong>{t('封面与内页', 'Cover and pages')}</strong>
          <span>
            {n}
            {t(' 件作品', ' works')}
          </span>
        </div>
        <fieldset disabled={!!prog}>
          <div className="ab-title">
            <input
              aria-label={t('画册标题', 'Book title')}
              maxLength={64}
              value={ownTitle ?? book.cover.title}
              onChange={(e) => rename(bookText(e.target.value, 64))}
              placeholder={book.cover.title}
              onBlur={() => {
                if (ownTitle !== undefined && !ownTitle.trim()) {
                  setFromSource(false)
                  rename(undefined)
                }
              }}
            />
            <button
              title={t('按色板自动命名', 'Name using the palette')}
              aria-label={t('按色板自动命名', 'Name using the palette')}
              onClick={() => {
                setFromSource(false)
                rename(undefined)
              }}
              disabled={automaticTitle && !(source.title && fromSource)}
            >
              <RefreshCw />
            </button>
          </div>
          <p className="ab-intro">{book.intro}</p>
          {source.ids.length > 1 && (
            <div className="ab-row">
              <label htmlFor="ab-limit">{t('选用前', 'Use first')}</label>
              <input
                type="range"
                id="ab-limit"
                min="1"
                max={Math.min(bookLimit, source.ids.length)}
                value={n}
                onChange={(e) => {
                  length(+e.target.value)
                  if (!source.ids.slice(0, +e.target.value).includes(hero)) feature('')
                }}
              />
              <output>
                {n} / {Math.min(bookLimit, source.ids.length)}
              </output>
            </div>
          )}
          {source.ids.length > bookLimit && (
            <p className="ab-note">
              {t('单册最多收录前 24 件作品。', 'A book can use up to the first 24 works.')}
            </p>
          )}
          <div className="ab-choice">
            {n > 1 && (
              <div className="ab-row">
                <span>{t('顺序', 'Order')}</span>
                <div role="group" aria-label={t('编排顺序', 'Sequence')}>
                  {(
                    [
                      ['color', '色彩相连', 'Color'],
                      ['light', '由暗入明', 'Light'],
                      ['original', '保持原序', 'As picked'],
                    ] as const
                  ).map(([key, cn, en]) => (
                    <button key={key} aria-pressed={thread === key} onClick={() => sort(key)}>
                      {t(cn, en)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="ab-row">
              <span>{t('封面', 'Cover')}</span>
              <div role="group" aria-label={t('封面排版', 'Cover layout')}>
                {(
                  [
                    ['album', '画集', 'Album'],
                    ['poster', '海报', 'Poster'],
                    ['spread', '跨页', 'Spread'],
                  ] as const
                ).map(([key, cn, en]) => (
                  <button key={key} aria-pressed={layout === key} onClick={() => bind(key)}>
                    {t(cn, en)}
                  </button>
                ))}
              </div>
            </div>
            <div className="ab-row">
              <span>{t('纸色', 'Paper')}</span>
              <div role="group" aria-label={t('纸张颜色', 'Paper tone')}>
                {(
                  [
                    ['auto', '自动', 'Auto'],
                    ['paper', '净白', 'White'],
                    ['linen', '亚麻', 'Linen'],
                    ['night', '夜色', 'Night'],
                  ] as const
                ).map(([key, cn, en]) => (
                  <button key={key} aria-pressed={paper === key} onClick={() => pickPaper(key)}>
                    {t(cn, en)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="ab-strip" aria-label={t('点选封面主图', 'Select the cover image')}>
            {book.order.map((id, i) => (
              <button
                key={id}
                title={workTitle(byId[id], zh)}
                aria-label={
                  t('用作封面', 'Use as cover') + ' · ' + (i + 1) + ' · ' + desc(byId[id], zh)
                }
                aria-pressed={book.cover.ids[0] === id}
                onClick={() => feature(id)}
              >
                <img src={path(byId[id])} alt="" />
                {id === book.cover.ids[0] && (
                  <i>
                    <Check />
                  </i>
                )}
              </button>
            ))}
          </div>
          <p className="ab-note">
            {t(
              '点选缩略图更换封面主图。序言与图注按作品色板和画面特征生成，保存后可逐页编辑。',
              'Pick a thumbnail for the cover. The introduction and captions use palette and visual estimates. Save to edit each page.',
            )}
          </p>
          <div className="ab-actions">
            <button className="primary" onClick={() => create(book)}>
              <LibraryBig />
              {t('保存并编辑', 'Save and edit')}
            </button>
            <button className="outline" onClick={pdf}>
              <Download />
              {prog || t('导出 PDF', 'Export PDF')}
            </button>
          </div>
          {fail && (
            <p role="alert">
              {t('导出未完成，请减少作品数量或重试。', 'Export failed. Try fewer works or retry.')}
            </p>
          )}
        </fieldset>
      </div>
      <div className="ab-captions">
        <h2>{t('翻看图注', 'Caption index')}</h2>
        <div>
          {book.order.map((id, i) => (
            <button key={id} onClick={() => read(i + 2)}>
              <img src={path(byId[id])} alt="" />
              <span>
                {book.captions[id]}
                <small>{byId[id].credit}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
      {reading !== null && (
        <BookReader zh={zh} initial={reading} book={book} close={() => read(null)} />
      )}
    </section>
  )
}
