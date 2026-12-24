'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Sparkles,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Copy,
  Download,
  FileDown,
  FileUp,
  GripVertical,
  Images,
  Layers,
  MoreHorizontal,
  Play,
  Plus,
  Redo2,
  Share2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import {
  bookThemes,
  bookLimit,
  bookFileLimit,
  bookPhotos,
  bookText,
  captionsFor,
  newBook,
  readBookFile,
  sequence,
  writeBookFile,
  type Book,
} from '../lib/book'
import { pageTitle, pageCount, renderPage, saveBookPDF } from '../lib/bookPages'
import { ShareSheet } from './BookShare'
import { readerHash } from '../lib/bookShare'
import { sampleBooks, sampleSlugs } from '../lib/bookSamples'
import { attribution, byId, desc, path, workTitle } from '../lib/gallery'
import { coverSizes } from '../lib/coverArt'
import type { Board } from './Boards'
import { Dialog } from './ui'
import CoverWorkshop from './CoverWorkshop'
import BookReader from './BookReader'
import './books.css'

type Props = {
  zh: boolean
  local: boolean
  id: string
  boards: Board[]
  shortlist: string[]
  select: (id?: string) => void
  showBoard: (id: string) => void
  update: (id: string, book: Book | undefined) => void
  create: (book: Book) => boolean | undefined
  automatic?: () => void
  explore: () => void
}
const translate = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const boardName = (b: Board, zh: boolean) => b.name || (zh ? '我的收藏' : 'Saved')
const titleOf = (b: Book, zh: boolean) => b.cover.title.trim() || (zh ? '未命名画册' : 'Untitled')
const amount = (b: Book, zh: boolean) => pageCount(b) + (zh ? ' 页' : ' pages')

// A page preview and its PDF are rendered by exactly the same function.
// Limit simultaneous work when the shelf contains many saved albums.
export function Print({
  book,
  zh,
  index = 0,
  small = false,
}: {
  book: Book
  zh: boolean
  index?: number
  small?: boolean
}) {
  const surface = useRef<HTMLSpanElement>(null)
  const [error, fail] = useState(false)
  const [live, wake] = useState(!small)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!error) return
    const again = () => retry((a) => a + 1)
    window.addEventListener('online', again)
    window.addEventListener('focus', again)
    return () => {
      window.removeEventListener('online', again)
      window.removeEventListener('focus', again)
    }
  }, [error])
  const [w, h] = coverSizes[book.cover.format]
  useEffect(() => {
    if (live || !surface.current) return
    if (typeof IntersectionObserver === 'undefined') {
      wake(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          wake(true)
          observer.disconnect()
        }
      },
      { rootMargin: '160px' },
    )
    observer.observe(surface.current)
    return () => observer.disconnect()
  }, [live])
  useEffect(() => {
    const node = surface.current
    if (!node || !live) return
    let dead = false
    const timer = setTimeout(
      () => {
        renderPage(book, zh, index, small ? 525 : 1260)
          .then((canvas) => {
            if (dead) {
              canvas.width = canvas.height = 0
              return
            }
            fail(false)
            node.replaceChildren(canvas)
          })
          .catch(() => {
            if (!dead) {
              node.replaceChildren()
              fail(true)
            }
          })
      },
      small ? 8 : 95,
    )
    return () => {
      dead = true
      clearTimeout(timer)
    }
  }, [book, zh, index, live, small, attempt])
  return (
    <span
      role="img"
      data-shape={book.cover.format}
      className="bk-print"
      onClick={
        error
          ? (e) => {
              e.stopPropagation()
              retry((a) => a + 1)
            }
          : undefined
      }
      aria-label={titleOf(book, zh) + ' · ' + pageTitle(book, zh, index)}
      style={{ aspectRatio: w + '/' + h, background: book.cover.paper }}
    >
      <span ref={surface} />
      {error && <b>{zh ? '预览加载失败，点此重试' : 'Preview unavailable. Tap to retry.'}</b>}
    </span>
  )
}

export default function Books(props: Props) {
  const board = props.boards.find((b) => b.id === props.id && b.ids.length)
  return board ? <Editor {...props} board={board} /> : <Shelf {...props} />
}

function Shelf({ automatic, zh, boards, id, select, create, shortlist, explore, update }: Props) {
  const t = translate(zh)
  const examples = useMemo(() => sampleBooks(zh), [zh])
  const [reader, read] = useState<Book>()
  const openSample = (i: number) => {
    window.location.hash = readerHash(sampleSlugs[i], 0, zh)
  }
  const [upload, prepare] = useState<Book>()
  const [choose, choosing] = useState(false)
  const [error, report] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const available = boards.filter((b) => b.ids.length)
  const mine = available.filter((b): b is Board & { book: Book } => !!b.book).reverse()
  const [limit, more] = useState(8)
  async function open(file: File) {
    report('')
    try {
      if (file.size > bookFileLimit) throw Error()
      prepare(readBookFile(await file.text()))
    } catch {
      report(
        t(
          '无法读取画册。请选择 TasteDNA 导出的单本画册 JSON 文件，最大 64 KB。',
          'Choose a single TasteDNA book JSON file up to 64 KB.',
        ),
      )
    }
  }
  function make(b: Board) {
    if (!b.book) {
      // The parent writes the book before routing, so re-opening starts on the same draft.
      update(b.id, newBook(boardName(b, zh), b.ids))
    }
    select(b.id)
  }
  return (
    <main className="wrap bk-shelf" lang={zh ? 'zh-CN' : 'en'}>
      <div className="bk-header">
        <div>
          <h1>
            {t('灵感画册', 'Photo books')}
            <i>.</i>
          </h1>
          <p>
            {t(
              '把一组作品排成一本书。写下序言和图注，翻阅或导出 PDF。',
              'Arrange your selections, write captions, then play the book or save a PDF.',
            )}
          </p>
        </div>
        <div className="bk-actions">
          {automatic && (
            <button className="primary" onClick={automatic}>
              <Sparkles />
              {t('自动生成画册', 'Auto-compose')}
            </button>
          )}
          <input
            hidden
            type="file"
            ref={input}
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void open(file)
            }}
          />
          <button className="outline" onClick={() => input.current?.click()}>
            <FileUp />
            {t('导入画册', 'Import book')}
          </button>
          <button className="primary" onClick={() => choosing(true)}>
            <Plus />
            {t('新建画册', 'New book')}
          </button>
        </div>
      </div>
      {id && (
        <p className="bk-notice">
          {t(
            '这本画册在本机不存在或原板已清空。可以从书架选择其他画册。',
            'This local book is unavailable or its board is empty. Select another book below.',
          )}
        </p>
      )}
      {error && (
        <p className="bk-notice" role="alert">
          {error}
        </p>
      )}
      {mine.length > 0 && (
        <section className="bk-set">
          <h2>
            {t('我的画册', 'My books')} <small>{mine.length}</small>
          </h2>
          <div className="bk-mine">
            {mine.slice(0, limit).map((b) => (
              <article key={b.id}>
                <button className="bk-jacket" onClick={() => select(b.id)}>
                  <Print small book={b.book} zh={zh} />
                </button>
                <div className="bk-card-title">
                  <button onClick={() => select(b.id)}>
                    <strong>{titleOf(b.book, zh)}</strong>
                    <small>
                      {boardName(b, zh)} · {amount(b.book, zh)}
                    </small>
                  </button>
                  <button
                    className="bk-circle"
                    title={t('放映', 'Play') + ' ' + titleOf(b.book, zh)}
                    onClick={() => read(b.book)}
                  >
                    <Play />
                  </button>
                </div>
              </article>
            ))}
          </div>
          {mine.length > limit && (
            <button className="outline" onClick={() => more(limit + 8)}>
              {t('更多画册', 'More books')}
            </button>
          )}
        </section>
      )}
      <section className="bk-set">
        <h2>{t('样册精选', 'Selected editions')}</h2>
        <div className="bk-demos">
          {examples.map((b, i) => (
            <article key={i}>
              <button
                className="bk-jacket"
                aria-label={t('翻阅', 'Read ') + titleOf(b, zh)}
                onClick={() => openSample(i)}
              >
                <Print book={b} zh={zh} small />
                <span className="bk-play">
                  <Play />
                  {t('翻阅', 'Read')}
                </span>
              </button>
              <div className="bk-card-title">
                <button onClick={() => openSample(i)}>
                  <strong>{titleOf(b, zh)}</strong>
                  <small>
                    {b.cover.subtitle} · {amount(b, zh)}
                  </small>
                </button>
                <button className="bk-chip" onClick={() => create(b)}>
                  <Copy />
                  {t('存为副本', 'Save a copy')}
                </button>
              </div>
            </article>
          ))}
        </div>
        <p className="bk-note">
          {t(
            '翻阅时可以分享指定页。保存副本会新建灵感板，默认仅用于项目，不影响个人推荐。',
            'Share any page while reading. Saving a copy creates a project-only board without changing recommendations.',
          )}
        </p>
      </section>
      {reader && <BookReader zh={zh} book={reader} close={() => read(undefined)} />}
      {choose && (
        <Dialog name="bk-dialog" title={t('新建画册', 'New book')} close={() => choosing(false)}>
          <h2>{t('选择作品来源', 'Choose works')}</h2>
          {shortlist.length > 0 && (
            <button
              className="bk-source"
              onClick={() => create(newBook(t('灵感选集', 'Selected works'), shortlist))}
            >
              <img alt="" src={path(byId[shortlist[0]])} />
              <span>
                {t('灵感夹', 'Shortlist')} · {shortlist.length}
                <small>{t('新建项目板并开始编辑', 'Edit on a new project-only board')}</small>
              </span>
              <Plus />
            </button>
          )}
          {available.map((b) => (
            <button className="bk-source" key={b.id} onClick={() => make(b)}>
              <img src={path(byId[b.ids[0]])} alt="" />
              <span>
                {boardName(b, zh)}
                <small>
                  {b.ids.length + t(' 张 · ', ' images · ')}
                  {b.book ? t('继续编辑', 'Resume') : t('从此板开始', 'Start with this board')}
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
          {!available.length && !shortlist.length && (
            <p>
              {t(
                '在图库点作品上的加号加入灵感夹，再回来制作画册。也可以从书架保存样册副本。',
                'Use the plus sign in Explore to shortlist works, or save a copy of a sample book.',
              )}
            </p>
          )}
          <p className="bk-note">
            {t(
              '每个灵感板可编辑一本画册，内页最多选 24 张。',
              'One book per board, with up to 24 interior pages.',
            )}
          </p>
          <button className="primary" onClick={explore}>
            <Images />
            {t('去图库选图', 'Explore the gallery')}
          </button>
        </Dialog>
      )}
      {upload && (
        <Dialog
          name="bk-dialog"
          title={t('导入画册', 'Import book')}
          close={() => prepare(undefined)}
        >
          <h2>{t('导入为新画册？', 'Import a new book?')}</h2>
          <div className="bk-jacket">
            <Print book={upload} small zh={zh} />
          </div>
          <h3>
            {titleOf(upload, zh)} · {amount(upload, zh)}
          </h3>
          <p>
            {t('将新建灵感板并保存 ', 'A new board will add ')}
            {bookPhotos(upload).length}
            {t(
              ' 张作品，默认仅用于项目。已有画册和个人偏好不变。',
              ' images for this project only. Your existing books and preferences stay the same.',
            )}
          </p>
          <div className="bk-actions">
            <button className="outline" onClick={() => prepare(undefined)}>
              {t('取消', 'Cancel')}
            </button>
            <button className="primary" onClick={() => create(upload)}>
              {t('确认导入', 'Import')}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}

type Cursor = { book: Book; page: string }
type EditProps = Props & { board: Board }
function Editor({ board, zh, select, update, local, showBoard, create }: EditProps) {
  const t = translate(zh)
  const title = boardName(board, zh)
  const base = useMemo(() => newBook(title, board.ids), [title, board.ids])
  const book = board.book ?? base
  const [active, turn] = useState('cover')
  const [dialog, open] = useState<'' | 'play' | 'file' | 'remove' | 'choose' | 'share'>('')
  const [panel, switchTo] = useState<'write' | 'order'>('write')
  const [past, setPast] = useState<Cursor[]>([])
  const [future, setFuture] = useState<Cursor[]>([])
  const group = useRef('')
  const [working, busy] = useState('')
  const [error, report] = useState('')
  const [drag, hold] = useState('')
  const strip = useRef<HTMLDivElement>(null)
  const photos = useMemo(() => board.ids.map((id) => byId[id]), [board.ids])
  const pages = ['cover', ...(book.intro.trim() ? ['intro'] : []), ...book.order, 'credits']
  const index = Math.max(0, pages.indexOf(active)),
    current = pages[index]
  const pagePhoto = book.order.indexOf(current)
  const art = pagePhoto >= 0 ? byId[current] : undefined
  function change(next: Book, page = active, field = '') {
    if (working) return
    if (!field || field !== group.current) setPast([...past.slice(-39), { book, page: active }])
    group.current = field
    setFuture([])
    turn(page)
    update(board.id, next)
  }
  function restore(redo: boolean) {
    const record = (redo ? future : past).at(-1)
    if (!record) return
    group.current = ''
    const now = { book, page: active }
    setFuture(redo ? future.slice(0, -1) : [...future, now])
    setPast(redo ? [...past, now] : past.slice(0, -1))
    update(board.id, record.book)
    turn(record.page)
  }
  function go(page: string) {
    group.current = ''
    turn(page)
  }
  function move(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= book.order.length) return
    const order = book.order.slice()
    const item = order.splice(from, 1)[0]
    order.splice(to, 0, item)
    change({ ...book, order }, item)
  }
  function remove(id: string) {
    const order = book.order.filter((a) => a !== id)
    if (!order.length) return
    change(
      { ...book, order, captions: captionsFor(book, order) },
      active === id ? order[Math.min(pagePhoto, order.length - 1)] : active,
    )
  }
  async function pdf() {
    busy(t('准备导出', 'Preparing'))
    report('')
    try {
      await saveBookPDF(book, zh, (a, b) => busy(a + ' / ' + b))
    } catch {
      report(
        t(
          '无法导出 PDF，请检查图片加载情况后重试。',
          'PDF export failed. Check the pictures and retry.',
        ),
      )
    } finally {
      busy('')
    }
  }
  function file() {
    const data = new Blob([writeBookFile(book)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(data)
    a.download =
      'TasteDNA-' +
      titleOf(book, zh)
        .replace(/[^\p{L}\p{N} _-]/gu, '')
        .slice(0, 50) +
      '.book.json'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  useEffect(() => {
    const container = strip.current
    const item = container?.querySelector<HTMLElement>('[aria-current=page]')
    if (container && item)
      container.scrollLeft = item.offsetLeft - (container.clientWidth - item.clientWidth) / 2
  }, [index])
  const canAdd = board.ids.length > book.order.length && book.order.length < bookLimit
  const differentCover = book.cover.ids.filter((id) => !book.order.includes(id))
  const undoLabel = t('撤销', 'Undo'),
    redoLabel = t('重做', 'Redo')
  const caption = art ? (book.captions[art.id] ?? '') : ''
  const fields = (
    <>
      <div className="bk-row">
        <span>{t('内页纸色', 'Page color')}</span>
        <div className="bk-papers">
          {bookThemes.map((theme, i) => (
            <button
              key={theme}
              aria-pressed={book.theme === theme}
              onClick={() => change({ ...book, theme })}
            >
              <i style={{ background: ['#fcfcfa', '#f2ecdf', '#181c1e'][i] }} />
              {(zh ? ['白', '米', '黑'] : ['White', 'Linen', 'Black'])[i]}
            </button>
          ))}
        </div>
      </div>
      {art ? (
        <div>
          <div className="bk-credit">
            <span>
              {pageTitle(book, zh, index)} · {workTitle(art, zh)}
              <br />
              {attribution(art)}
            </span>
            <a target="_blank" rel="noreferrer" href={art.url}>
              {t('查看原作', 'Source')}
            </a>
          </div>
          <label className="bk-field">
            {t('本页图注', 'Page caption')}
            <small>{caption.length} / 120</small>
            <textarea
              rows={4}
              maxLength={120}
              value={caption}
              placeholder={t('写下你注意到的一个细节', 'What caught your eye?')}
              onBlur={() => (group.current = '')}
              onChange={(e) => {
                const text = bookText(e.target.value, 120)
                const captions = { ...book.captions }
                if (text) captions[art.id] = text
                else delete captions[art.id]
                change({ ...book, captions }, art.id, art.id)
              }}
            />
          </label>
          <button
            className="bk-chip"
            onClick={() => {
              change(
                {
                  ...book,
                  cover: {
                    ...book.cover,
                    ids: [art.id, ...book.cover.ids.filter((i) => i !== art.id)].slice(
                      0,
                      book.cover.ids.length,
                    ),
                    focus: { x: 0.5, y: 0.5, zoom: 1 },
                  },
                },
                'cover',
              )
            }}
          >
            <Bookmark />
            {t('设为封面主图', 'Use as cover')}
          </button>
        </div>
      ) : current === 'credits' ? (
        <div className="bk-sources">
          <h3>{t('作品索引', 'Credits')}</h3>
          <p>
            {t(
              '画册末页会列出封面和内页作品的作者、来源及已知许可。点选作品查看原作。',
              'The final page lists creators, sources and available licenses for the cover and pages. Select a work to view its source.',
            )}
          </p>
          {bookPhotos(book).map((id) => (
            <a key={id} target="_blank" rel="noreferrer" href={byId[id].url}>
              <img src={path(byId[id])} alt="" />
              <span>
                {workTitle(byId[id], zh)} · {id}
                <br />
                {attribution(byId[id])}
              </span>
            </a>
          ))}
        </div>
      ) : (
        <>
          <label className="bk-field">
            {t('书名', 'Book title')}
            <input
              value={book.cover.title}
              maxLength={64}
              placeholder={title}
              onFocus={() => go('cover')}
              onBlur={() => (group.current = '')}
              onChange={(e) =>
                change(
                  { ...book, cover: { ...book.cover, title: bookText(e.target.value, 64) } },
                  'cover',
                  'title',
                )
              }
            />
          </label>
          <label className="bk-field">
            {t('副标题', 'Subtitle')}
            <input
              value={book.cover.subtitle}
              maxLength={64}
              placeholder={t('地点、日期或一句短诗', 'A place, date or verse')}
              onFocus={() => go('cover')}
              onBlur={() => (group.current = '')}
              onChange={(e) =>
                change(
                  { ...book, cover: { ...book.cover, subtitle: bookText(e.target.value, 64) } },
                  'cover',
                  'subtitle',
                )
              }
            />
          </label>
          <label className="bk-field">
            {t('序言', 'Introduction')}
            <small>{book.intro.length} / 240</small>
            <textarea
              rows={3}
              value={book.intro}
              maxLength={240}
              placeholder={t('留空时跳过序言页', 'Leave empty to skip this page')}
              onFocus={() => {
                if (book.intro.trim()) go('intro')
              }}
              onBlur={() => (group.current = '')}
              onChange={(e) => {
                const intro = bookText(e.target.value, 240)
                change({ ...book, intro }, intro.trim() ? 'intro' : 'cover', 'intro')
              }}
            />
          </label>
        </>
      )}
      <div className="bk-end">
        <CoverWorkshop
          title={title}
          label={t('调整封面', 'Design cover')}
          cover={book.cover}
          local={local}
          onCover={(cover) => change({ ...book, cover }, 'cover', 'cover')}
          arts={photos}
          zh={zh}
        />
        {current !== 'cover' && (
          <button className="textBtn" onClick={() => go('cover')}>
            {t('回到书名与序言', 'Edit book details')}
          </button>
        )}
      </div>
    </>
  )

  return (
    <main className="wrap bk-editor" lang={zh ? 'zh-CN' : 'en'}>
      <div className="bk-toolbar">
        <div className="bk-actions">
          <button className="textBtn" onClick={() => select()}>
            <ChevronLeft />
            {t('书架', 'Shelf')}
          </button>
          <span className="bk-status">
            {local ? (
              board.book ? (
                <>
                  <Check />
                  {t('已保存到本机', 'Saved locally')}
                </>
              ) : (
                t('新画册', 'New book')
              )
            ) : (
              <>
                <CloudOff />
                {t('无法保存', 'Not saved')}
              </>
            )}
          </span>
        </div>
        <div className="bk-actions">
          <button
            className="bk-circle"
            title={undoLabel}
            aria-label={undoLabel}
            disabled={!past.length || !!working}
            onClick={() => restore(false)}
          >
            <Undo2 />
          </button>
          <button
            className="bk-circle"
            title={redoLabel}
            aria-label={redoLabel}
            disabled={!future.length || !!working}
            onClick={() => restore(true)}
          >
            <Redo2 />
          </button>
          <button className="outline" onClick={() => open('play')}>
            <Play />
            {t('放映', 'Play')}
          </button>
          <button
            className="outline bk-share"
            aria-label={t('分享画册', 'Share book')}
            title={t('分享画册', 'Share book')}
            aria-haspopup="dialog"
            onClick={() => open('share')}
          >
            <Share2 />
            <span>{t('分享', 'Share')}</span>
          </button>
          <button className="primary" disabled={!!working} onClick={pdf}>
            <Download />
            {working || t('导出 PDF', 'Save PDF')}
          </button>
          <button
            className="bk-circle"
            aria-label={t('画册选项', 'Book options')}
            onClick={() => open('file')}
          >
            <MoreHorizontal />
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="bk-notice">
          {error}
        </p>
      )}
      <div className="bk-desk">
        <section className="bk-left">
          <div className="bk-stage">
            <button
              className="bk-circle"
              disabled={!index}
              aria-label={t('上一页', 'Previous page')}
              onClick={() => go(pages[index - 1])}
            >
              <ChevronLeft />
            </button>
            <button
              className={'bk-zoom bk-' + book.cover.format}
              onClick={() => open('play')}
              aria-label={t('放大当前页', 'Enlarge page')}
            >
              <Print zh={zh} book={book} index={index} />
            </button>
            <button
              className="bk-circle"
              disabled={index === pages.length - 1}
              aria-label={t('下一页', 'Next page')}
              onClick={() => go(pages[index + 1])}
            >
              <ChevronRight />
            </button>
            <div className="bk-pagination">
              {pageTitle(book, zh, index)} · {index + 1} / {pages.length}
            </div>
          </div>
          <div className="bk-strip" ref={strip}>
            {pages.map((id, i) => (
              <button
                key={id}
                aria-current={i === index ? 'page' : undefined}
                aria-label={pageTitle(book, zh, i)}
                onClick={() => go(id)}
              >
                {id === 'cover' ? (
                  <>
                    <BookOpen />
                    {t('封面', 'Cover')}
                  </>
                ) : id === 'intro' ? (
                  t('序言', 'Intro')
                ) : id === 'credits' ? (
                  t('索引', 'Index')
                ) : (
                  <img src={path(byId[id])} alt={desc(byId[id], zh)} />
                )}
              </button>
            ))}
          </div>
          <button className="bk-return" onClick={() => showBoard(board.id)}>
            <Layers />
            {t('管理灵感板', 'Manage board')} · {title} <ChevronRight />
          </button>
        </section>
        <section className="bk-controls" inert={!!working}>
          <div className="bk-tabs">
            <button aria-pressed={panel === 'write'} onClick={() => switchTo('write')}>
              {t('封面与文字', 'Design & text')}
            </button>
            <button aria-pressed={panel === 'order'} onClick={() => switchTo('order')}>
              {t('选图与排序', 'Sequence')} · {book.order.length}
            </button>
          </div>
          {panel === 'write' ? (
            fields
          ) : (
            <>
              <div className="bk-orders">
                {(['light', 'color', 'reverse'] as const).map((mode, i) => (
                  <button
                    className="bk-chip"
                    key={mode}
                    disabled={book.order.length < 2}
                    onClick={() => change({ ...book, order: sequence(book.order, mode) })}
                  >
                    {
                      (zh
                        ? ['从暗到亮', '相近色', '倒序']
                        : ['Dark to light', 'By color', 'Reverse'])[i]
                    }
                  </button>
                ))}
              </div>
              <div className="bk-row">
                <button className="bk-chip" disabled={!canAdd} onClick={() => open('choose')}>
                  <Plus />
                  {t('从板中加页', 'Add pages')}
                </button>
                <span>
                  {book.order.length} / {bookLimit}
                </span>
              </div>
              <p className="bk-note">
                {t(
                  '拖动或点按移位，顺序仅对画册生效。移除内页也会移除对应图注。',
                  'Drag or use the controls to reorder this book only. Removing a page removes its caption.',
                )}
              </p>
              {differentCover.length > 0 && (
                <p className="bk-note">
                  {t('封面另用了 ', 'The cover also uses ')}
                  {differentCover.length}
                  {t(' 张未在内页出现的作品。', ' images outside the sequence.')}
                </p>
              )}
              <ol className="bk-sequence">
                {book.order.map((id, i) => (
                  <li
                    key={id}
                    className={current === id ? 'current' : ''}
                    draggable
                    onDragStart={(e) => {
                      hold(id)
                      e.dataTransfer.setData('text/plain', id)
                    }}
                    onDragEnd={() => hold('')}
                    onDragOver={(e) => {
                      if (drag) e.preventDefault()
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      if (drag) move(book.order.indexOf(drag), i)
                      hold('')
                    }}
                  >
                    <button className="bk-entry" onClick={() => go(id)}>
                      <GripVertical />
                      <img draggable={false} src={path(byId[id])} alt="" />
                      <span>
                        {String(i + 1).padStart(2, '0')} · {book.captions[id] || byId[id].credit}
                      </span>
                    </button>
                    <button
                      className="bk-circle"
                      disabled={!i}
                      title={t('前移第 ', 'Move earlier ') + (i + 1)}
                      onClick={() => move(i, i - 1)}
                    >
                      <ChevronLeft />
                    </button>
                    <button
                      className="bk-circle"
                      disabled={i === book.order.length - 1}
                      title={t('后移第 ', 'Move later ') + (i + 1)}
                      onClick={() => move(i, i + 1)}
                    >
                      <ChevronRight />
                    </button>
                    <button
                      className="bk-circle"
                      disabled={book.order.length < 2}
                      title={t('移除内页 ', 'Remove page ') + (i + 1)}
                      onClick={() => remove(id)}
                    >
                      <X />
                    </button>
                  </li>
                ))}
              </ol>
              <button className="textBtn" onClick={() => showBoard(board.id)}>
                {t('去灵感板添加其他图片', 'Add works to board')}
              </button>
            </>
          )}
        </section>
      </div>
      {dialog === 'share' && (
        <ShareSheet book={book} zh={zh} index={index} close={() => open('')} />
      )}
      {dialog === 'play' && <BookReader {...{ zh, book }} initial={index} close={() => open('')} />}
      {dialog === 'choose' && (
        <Picker
          {...{ book, board, zh }}
          close={() => open('')}
          apply={(ids) => {
            change({ ...book, order: [...book.order, ...ids] }, ids[0])
            open('')
          }}
        />
      )}
      {dialog === 'file' && (
        <Dialog name="bk-dialog" close={() => open('')} title={t('画册选项', 'Book options')}>
          <h2>{t('画册选项', 'Book options')}</h2>
          <button
            className="bk-source"
            onClick={() => {
              file()
              open('')
            }}
          >
            <FileDown />
            <span>
              {t('导出可编辑画册', 'Export editable book')}
              <small>
                {t(
                  'JSON 仅含画册文字、版式和图库编号。可在另一台设备的 TasteDNA 书架导入。',
                  'A JSON file with text, layout and work IDs. Import it from the TasteDNA shelf on another device.',
                )}
              </small>
            </span>
          </button>
          <button
            className="bk-source"
            onClick={() =>
              create({
                ...book,
                cover: {
                  ...book.cover,
                  title: bookText(t('副本 · ', 'Copy · ') + titleOf(book, zh), 64),
                },
              })
            }
          >
            <Copy />
            <span>
              {t('保存副本', 'Duplicate book')}
              <small>
                {t(
                  '新板默认仅用于项目，不影响推荐。',
                  'Create a project-only board without changing recommendations.',
                )}
              </small>
            </span>
          </button>
          {board.book && (
            <button className="bk-source" onClick={() => open('remove')}>
              <Trash2 />
              {t('删除画册', 'Delete book')}
            </button>
          )}
        </Dialog>
      )}
      {dialog === 'remove' && (
        <Dialog name="bk-dialog" close={() => open('')} title={t('删除画册', 'Delete book')}>
          <h2>{t('删除这本画册？', 'Delete this book?')}</h2>
          <p>
            {t(
              '封面、文字和页序将被删除，原灵感板和作品仍保留。此操作无法撤销。',
              'The cover, text and page order will be removed permanently. Your board and images will remain.',
            )}
          </p>
          <div className="bk-actions">
            <button className="outline" onClick={() => open('')}>
              {t('取消', 'Cancel')}
            </button>
            <button
              className="primary"
              onClick={() => {
                update(board.id, undefined)
                select()
              }}
            >
              {t('确认删除', 'Delete book')}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}

function Picker({
  board,
  book,
  zh,
  apply,
  close,
}: {
  board: Board
  book: Book
  zh: boolean
  apply: (ids: string[]) => void
  close: () => void
}) {
  const [selected, pick] = useState<string[]>([])
  const t = translate(zh)
  const n = bookLimit - book.order.length
  return (
    <Dialog name="bk-dialog bk-picker" close={close} title={t('添加内页', 'Add pages')}>
      <h2>{t('添加内页', 'Add pages')}</h2>
      <div>
        {board.ids
          .filter((id) => !book.order.includes(id))
          .map((id) => {
            const active = selected.includes(id)
            return (
              <button
                key={id}
                disabled={!active && selected.length >= n}
                aria-pressed={active}
                onClick={() => pick(active ? selected.filter((a) => a !== id) : [...selected, id])}
              >
                <img src={path(byId[id])} loading="lazy" alt={desc(byId[id], zh)} />
                {active && <span>{selected.indexOf(id) + 1}</span>}
              </button>
            )
          })}
      </div>
      <button className="primary" disabled={!selected.length} onClick={() => apply(selected)}>
        {t('添加', 'Add')} · {selected.length} / {n}
      </button>
    </Dialog>
  )
}
