'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  FolderOpen,
  GalleryVerticalEnd,
  Grip,
  Heart,
  ImagePlus,
  PanelsRightBottom,
  Pencil,
  Plus,
  SlidersHorizontal,
  Tags,
  Trash2,
  WandSparkles,
  X,
} from 'lucide-react'
import type { Art } from '../lib/engine'
import { all, byId, desc, path } from '../lib/gallery'
import { boardLimit } from '../lib/archive'
import { cleanBoardText, parseBoardTags, type Template } from '../lib/boards'
import { boardColors } from '../lib/poster'
import { newBook, type Book } from '../lib/book'
import { BookOpenText } from 'lucide-react'
import { eligible, type Recipe } from '../lib/recipes'
import Preview from './BoardPreview'
import BoardCurate from './BoardCurate'
import CoverWorkshop from './CoverWorkshop'
import './boards.css'

export type Board = {
  id: string
  name: string
  ids: string[]
  projectOnly?: boolean
  note?: string
  tags?: string[]
  template?: Template
  layout?: number[][]
  recipe?: Recipe
  book?: Book
}
type Props = {
  hidden: string[]
  muted: string[]
  mood?: (ids: string[], name: string) => void
  studio: (ids: string[], recipe?: Recipe) => void
  books?: (id?: string) => void
  portfolio?: (ids: string[]) => void
  local?: boolean
  initialBoard?: string
  boards: Board[]
  change: (b: Board[]) => void
  zh: boolean
  open: (a: Art) => void
  explore: () => void
}
type Modal = 'add' | 'rename' | 'create' | 'delete' | null
const portfolioLimit = 18

function BoardPurpose({
  zh,
  projectOnly,
  choose,
}: {
  zh: boolean
  projectOnly: boolean
  choose: (project: boolean) => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  return (
    <div className="mb-purpose">
      <div role="group" aria-label={t('灵感板用途', 'Board purpose')}>
        <button type="button" aria-pressed={!projectOnly} onClick={() => choose(false)}>
          <Heart aria-hidden />
          {t('计入偏好', 'My taste')}
        </button>
        <button type="button" aria-pressed={projectOnly} onClick={() => choose(true)}>
          <FolderOpen aria-hidden />
          {t('仅用于项目', 'Project only')}
        </button>
      </div>
      <small role="status">
        {projectOnly
          ? t(
              '此板不影响推荐。喜欢某张图？单独收藏即可。',
              'This board won’t change your recommendations. Save individual favorites with the heart.',
            )
          : t(
              '这块板上的作品会影响审美画像和推荐，已隐藏的除外。',
              'These photos shape your profile and recommendations, except those you’ve hidden.',
            )}
      </small>
    </div>
  )
}

export default function Boards({
  initialBoard,
  mood,
  books,
  portfolio,
  local,
  boards,
  change,
  zh,
  open,
  explore,
  hidden,
  muted,
  studio,
}: Props) {
  const T = (cn: string, en: string) => (zh ? cn : en)
  const [current, setCurrent] = useState(
    () => initialBoard || boards.find((b) => b.ids.length)?.id || 'main',
  )
  const [tagFilter, setTagFilter] = useState('')
  const tagList = [...new Set(boards.flatMap((x) => x.tags ?? []))].sort((x, y) =>
    x.localeCompare(y),
  )
  const activeTag = tagList.includes(tagFilter) ? tagFilter : ''
  const filtered = activeTag ? boards.filter((x) => x.tags?.includes(activeTag)) : boards
  const b = filtered.find((x) => x.id === current) || filtered[0]
  const name = (x: Board) => x.name || T('我的收藏', 'Saved')
  const arts = useMemo(() => b.ids.map((id) => byId[id]).filter(Boolean), [b.ids])
  const portfolioIds = useMemo(
    () => [...new Set(eligible(arts, hidden, muted).map((a) => a.id))],
    [arts, hidden, muted],
  )
  const swatches = useMemo(() => boardColors(arts), [arts])
  const [curating, setCurating] = useState(false)
  const [modal, setModal] = useState<Modal>(null)
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [tagsInput, setTagsInput] = useState('')
  const [projectOnly, setProjectOnly] = useState(false)
  const { tags, error } = parseBoardTags(tagsInput)
  const editingMain = modal === 'rename' && b.id === 'main'
  const [selected, pick] = useState<string[]>([])
  const [order, setOrder] = useState(false)
  const [held, hold] = useState(-1)
  const dragging = useRef<number>(-1)
  const dlg = useRef<HTMLDialogElement>(null)
  const [filter, setFilter] = useState('')
  const tabs = useRef<HTMLDivElement>(null)
  const duplicate =
    boards.some(
      (other) =>
        (modal !== 'rename' || other.id !== b.id) &&
        name(other).toLowerCase() === value.trim().toLowerCase(),
    ) || ['我的收藏', 'saved'].includes(value.trim().toLowerCase())
  const invalid = !!error || (!editingMain && (!value.trim() || duplicate))
  const choices = useMemo(() => all.filter((a) => !b.ids.includes(a.id)), [b.ids])
  const categories = [
    ['', T('全部', 'All')],
    ['fashion', T('穿搭', 'Fashion')],
    ['photo', T('摄影', 'Photography')],
    ['architecture', T('建筑', 'Architecture')],
    ['space', T('室内', 'Interiors')],
  ]
  const alt = (a: Art) => desc(a, zh) + ' · ' + a.credit + ' · ' + a.id
  const update = (fields: Partial<Board>) =>
    change(boards.map((x) => (x.id === b.id ? { ...x, ...fields } : x)))
  const choose = (id: string) => {
    setCurrent(id)
    hold(-1)
    setOrder(false)
  }
  function swap(i: number, j: number) {
    if (i === j || i < 0 || j < 0 || i >= arts.length || j >= arts.length) return
    const ids = arts.map((a) => a.id)
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    update({ ids })
    hold(-1)
  }
  function show(m: Modal) {
    setValue(m === 'rename' ? b.name : '')
    setNote(m === 'rename' ? (b.note ?? '') : '')
    setProjectOnly(m === 'rename' && !!b.projectOnly)
    setTagsInput(m === 'rename' ? (b.tags?.join(', ') ?? '') : '')
    pick([])
    setFilter('')
    setModal(m)
    hold(-1)
  }
  useEffect(() => {
    const el = dlg.current
    if (!el || !modal) return
    el.showModal()
    el.querySelector<HTMLElement>('input, textarea')?.focus()
    return () => el.close()
  }, [modal])
  useEffect(() => {
    const container = tabs.current,
      active = container?.querySelector<HTMLButtonElement>('[aria-pressed=true]')
    if (container && active)
      container.scrollLeft = active.offsetLeft + active.offsetWidth / 2 - container.clientWidth / 2
  }, [current, activeTag, b.id])
  function narrow(tag: string) {
    setTagFilter(tag)
    choose(
      !tag || b.tags?.includes(tag)
        ? b.id
        : (boards.find((x) => x.tags?.includes(tag))?.id ?? 'main'),
    )
  }
  function submit() {
    if (modal === 'delete' && b.id !== 'main') {
      change(boards.filter((x) => x.id !== b.id))
      setTagFilter('')
      choose('main')
    } else if (modal === 'add' && selected.length) {
      update({ ids: [...new Set([...b.ids, ...selected])] })
    } else if ((modal === 'create' || modal === 'rename') && !invalid) {
      const fields = {
        name: editingMain ? '' : value.trim(),
        note: note.trim() || undefined,
        tags: tags.length ? tags : undefined,
        projectOnly: (!editingMain && projectOnly) || undefined,
      }
      if (!tags.includes(activeTag)) setTagFilter('')
      if (modal === 'rename') update(fields)
      else {
        const id = 'board-' + Date.now()
        change([...boards, { id, ...fields, ids: [] }])
        choose(id)
      }
    } else return
    setModal(null)
  }
  const add = (
    <button className="mb-pill mb-solid" disabled={!choices.length} onClick={() => show('add')}>
      <ImagePlus size={17} />
      {T('添加图片', 'Add photos')}
    </button>
  )
  const close = T('关闭', 'Close')
  const featured = ['architecture', 'fashion', 'photo']
    .map((cat) => all.find((a) => a.cat === cat))
    .filter((a): a is Art => !!a)
  return (
    <div className="mb-wrap" lang={zh ? 'zh-CN' : 'en'}>
      <div className="mb-heading">
        <h1>
          {T('灵感板', 'Moodboards')}
          <em>.</em>
        </h1>
        <div className="mb-actions">
          {books && (
            <button className="mb-pill" onClick={() => books()}>
              <BookOpenText />
              {T('画册书架', 'Book shelf')}
            </button>
          )}
          {tagList.length > 0 && (
            <label className="mb-select">
              <Tags />
              <select
                aria-label={T('按标签筛选灵感板', 'Filter boards by tag')}
                value={activeTag}
                onChange={(e) => narrow(e.target.value)}
              >
                <option value="">{T('全部标签', 'All tags')}</option>
                {tagList.map((tag) => (
                  <option key={tag} value={tag}>
                    #{tag}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
          )}
          <button
            className="mb-pill"
            disabled={boards.length >= boardLimit}
            onClick={() => show('create')}
          >
            <Plus size={18} />
            {T('新建灵感板', 'New board')}
          </button>
        </div>
      </div>
      <div className="mb-nav">
        <div ref={tabs} className="mb-tabs">
          {filtered.map((x) => (
            <button key={x.id} aria-pressed={x.id === b.id} onClick={() => choose(x.id)}>
              {x.projectOnly && <FolderOpen aria-label={T('仅用于项目', 'Project only')} />}
              {name(x)} <small>{x.ids.length}</small>
            </button>
          ))}
        </div>
        <div className="mb-edit">
          <button
            title={T('编辑灵感板', 'Edit board')}
            aria-label={T('编辑灵感板', 'Edit board')}
            onClick={() => show('rename')}
          >
            <Pencil size={17} />
          </button>
          {b.id !== 'main' && (
            <button
              title={T('删除灵感板', 'Delete board')}
              aria-label={T('删除灵感板', 'Delete board')}
              onClick={() => show('delete')}
            >
              <Trash2 size={17} />
            </button>
          )}
        </div>
      </div>
      {b.id !== 'main' ? (
        <BoardPurpose
          zh={zh}
          projectOnly={!!b.projectOnly}
          choose={(project) => {
            if (project !== !!b.projectOnly) update({ projectOnly: project || undefined })
          }}
        />
      ) : (
        <small className="mb-saved-purpose">
          <Heart aria-hidden />
          {T(
            '收藏会计入个人偏好。只想收集素材时，新建灵感板并选择「仅用于项目」。',
            'Saved photos shape your taste. For reference material, create a board and choose Project only.',
          )}
        </small>
      )}
      {b.note || b.tags?.length ? (
        <div className="mb-details">
          {b.note && <p>{b.note}</p>}
          {b.tags?.map((tag) => (
            <button
              key={tag}
              aria-pressed={tag === activeTag}
              onClick={() => narrow(tag === activeTag ? '' : tag)}
            >
              #{tag}
            </button>
          ))}
        </div>
      ) : null}
      {(arts.length > 0 || b.recipe) && (
        <div className="bc-launch">
          <div className="bc-strip" aria-hidden="true">
            {swatches.map((color) => (
              <span key={color} style={{ background: color }} />
            ))}
          </div>
          <div className="mb-actions">
            {!!portfolioIds.length && mood && (
              <button
                className="mb-pill mb-solid"
                onClick={() => mood(portfolioIds.slice(0, 12), name(b))}
              >
                <PanelsRightBottom />
                {T('自由排版', 'Design canvas')}
                {portfolioIds.length > 12 && T(' · 前 12 张', ' · first 12')}
              </button>
            )}
            {arts.length > 0 && (
              <button
                className="mb-pill mb-solid"
                aria-haspopup="dialog"
                onClick={() => setCurating(true)}
              >
                <WandSparkles />
                {T('整理与补图', 'Curate board')}
              </button>
            )}
            {arts.length > 0 && (
              <CoverWorkshop
                key={JSON.stringify([b.id, name(b), b.ids])}
                zh={zh}
                title={name(b)}
                arts={arts}
                local={local}
                cover={b.book?.cover}
                onCover={(cover) =>
                  update({ book: { ...(b.book ?? newBook(name(b), b.ids)), cover } })
                }
              />
            )}
            {books && arts.length > 0 && (
              <button
                className="mb-pill"
                onClick={() => {
                  if (!b.book) update({ book: newBook(name(b), b.ids) })
                  books(b.id)
                }}
              >
                <BookOpenText />
                {b.book ? T('续编画册', 'Edit book') : T('制作画册', 'Make a book')}
              </button>
            )}
            {portfolio && portfolioIds.length > 0 && (
              <button
                className="mb-pill"
                onClick={() => portfolio(portfolioIds.slice(0, portfolioLimit))}
              >
                <GalleryVerticalEnd />
                {T('制作作品集', 'Make portfolio')}
                {portfolioIds.length > portfolioLimit &&
                  T(` · 前 ${portfolioLimit} 张`, ` · first ${portfolioLimit}`)}
              </button>
            )}
            <button
              className="mb-pill"
              title={
                b.recipe ? T('回到保存时的原始方案', 'Reopen the original saved recipe') : undefined
              }
              onClick={() => studio(b.ids, b.recipe)}
            >
              <SlidersHorizontal />
              {b.recipe ? T('重开方案', 'Edit recipe') : T('风格实验室', 'Style studio')}
            </button>
          </div>
        </div>
      )}
      {curating && (
        <BoardCurate
          title={name(b)}
          projectOnly={b.projectOnly}
          photos={arts}
          zh={zh}
          hidden={hidden}
          muted={muted}
          close={() => setCurating(false)}
          apply={(ids) => {
            update({ ids })
            setOrder(false)
            hold(-1)
            setCurating(false)
          }}
        />
      )}
      {!arts.length ? (
        <div className="mb-empty">
          <div className="mb-sample" aria-hidden="true">
            {featured.map((a) => (
              <img key={a.id} alt="" src={path(a)} />
            ))}
          </div>
          <div className="mb-copy">
            <h2>{T('从一张喜欢的图开始', 'Start with an image you love')}</h2>
            <p>
              {T(
                '把喜欢的画面放在一起，提取配色，制作自己的灵感拼贴。',
                'Collect the images that catch your eye. Turn them into a palette and a collage of your own.',
              )}
            </p>
            <div className="mb-actions">
              {add}
              <button className="mb-pill" onClick={explore}>
                {T('探索风格', 'Explore styles')}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mb-content">
          <Preview key={b.id} board={b} update={update} title={name(b)} arts={arts} zh={zh} />
          <section className="mb-library">
            <div className="mb-tools">
              <h2>
                {T('精选图片', 'Collection')} <small>{arts.length}</small>
              </h2>
              <div className="mb-actions">
                {arts.length > 1 && (
                  <button
                    className="mb-pill"
                    aria-pressed={order}
                    onClick={() => {
                      setOrder(!order)
                      hold(-1)
                    }}
                  >
                    {order ? <Check size={16} /> : <Grip size={16} />}
                    {order ? T('完成', 'Done') : T('排序', 'Sort')}
                  </button>
                )}
                {add}
              </div>
            </div>
            {arts.length > 1 && (
              <p className="mb-small">
                {order
                  ? T('依次点选两张图交换位置。', 'Select two images to swap their positions.')
                  : T(
                      '拖动图片交换位置，或点击「排序」。',
                      'Drag images to swap positions, or choose Sort.',
                    )}
              </p>
            )}
            <div className="mb-gallery">
              {arts.map((a, i) => (
                <div
                  key={a.id}
                  className={'mb-tile' + (order && held === i ? ' mb-chosen' : '')}
                  draggable
                  onDragStart={(e) => {
                    dragging.current = i
                    e.dataTransfer.setData('text/plain', a.id)
                  }}
                  onDragEnd={() => {
                    dragging.current = -1
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    swap(dragging.current, i)
                    dragging.current = -1
                  }}
                >
                  <button
                    className="mb-image"
                    aria-label={alt(a)}
                    onClick={() => {
                      if (!order) open(a)
                      else if (held === -1 || held === i) hold(held === i ? -1 : i)
                      else swap(held, i)
                    }}
                  >
                    <img draggable={false} loading="lazy" src={path(a)} alt={alt(a)} />
                    {order && <span>{i + 1}</span>}
                  </button>
                  {!order && (
                    <button
                      className="mb-remove"
                      title={T('从灵感板移除', 'Remove from board')}
                      aria-label={T('移除 ', 'Remove ') + alt(a)}
                      onClick={() => {
                        update({ ids: b.ids.filter((id) => id !== a.id) })
                        if (arts.length <= 2) setOrder(false)
                      }}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
      {modal && (
        <dialog
          ref={dlg}
          aria-labelledby="mb-label"
          className={'mb-dialog' + (modal === 'add' ? ' mb-pick' : '')}
          onCancel={() => setModal(null)}
          onClick={(e) => {
            if (e.currentTarget === e.target) setModal(null)
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <div className="mb-tools">
              <h2 id="mb-label">
                {modal === 'delete'
                  ? T('删除灵感板？', 'Delete board?')
                  : modal === 'create'
                    ? T('新建灵感板', 'New board')
                    : modal === 'rename'
                      ? T('编辑灵感板', 'Edit board')
                      : T('选择图片', 'Select photos')}
              </h2>
              <button type="button" aria-label={close} onClick={() => setModal(null)}>
                <X />
              </button>
            </div>
            {modal === 'delete' ? (
              <p>
                {T(
                  '删除「' +
                    name(b) +
                    '」和其中的收藏' +
                    (b.book ? '及画册' : '') +
                    '？其他灵感板不受影响。',
                  'Delete “' +
                    name(b) +
                    '” and its saved images' +
                    (b.book ? ' and book' : '') +
                    '? Other boards will stay intact.',
                )}
              </p>
            ) : modal === 'add' ? (
              <>
                <small>
                  {b.projectOnly
                    ? T(
                        '仅用于项目，选图不影响偏好和隐藏记录。',
                        'Project only. Your taste and hidden photos won’t change.',
                      )
                    : T(
                        '选中的图片会计入偏好。如有隐藏的图片，也会恢复显示。',
                        'Added photos inform your taste. Adding a hidden photo restores it.',
                      )}
                </small>
                <div className="mb-tabs">
                  {categories.map(([id, label]) => (
                    <button
                      type="button"
                      key={id}
                      aria-pressed={filter === id}
                      onClick={() => setFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="mb-options">
                  {choices
                    .filter((a) => !filter || a.cat === filter)
                    .map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={selected.includes(a.id)}
                        onClick={() =>
                          pick(
                            selected.includes(a.id)
                              ? selected.filter((x) => x !== a.id)
                              : [...selected, a.id],
                          )
                        }
                      >
                        <img loading="lazy" src={path(a)} alt={alt(a)} />
                        {selected.includes(a.id) && (
                          <span>
                            <Check size={16} />
                          </span>
                        )}
                      </button>
                    ))}
                  {filter && !choices.some((a) => a.cat === filter) && (
                    <p>{T('此分类已全部收藏。', 'All images in this category are saved.')}</p>
                  )}
                </div>
              </>
            ) : (
              <>
                {!editingMain && (
                  <label>
                    {T('名称', 'Name')}
                    <input
                      aria-label={T('灵感板名称', 'Board name')}
                      placeholder={T('输入灵感板名称', 'Board name')}
                      value={value}
                      maxLength={64}
                      required
                      onChange={(e) => setValue(cleanBoardText(e.target.value))}
                    />
                    {duplicate && (
                      <small>{T('这个名称已经在使用中', 'That name is already in use.')}</small>
                    )}
                  </label>
                )}
                {!editingMain && (
                  <BoardPurpose zh={zh} projectOnly={projectOnly} choose={setProjectOnly} />
                )}
                <label>
                  {T('备注', 'Notes')}
                  <textarea
                    aria-label={T('备注', 'Notes')}
                    maxLength={280}
                    rows={3}
                    value={note}
                    placeholder={T('记下让你停下来的细节', 'What caught your eye?')}
                    onChange={(e) => setNote(cleanBoardText(e.target.value))}
                  />
                  <small>{note.length} / 280</small>
                </label>
                <label>
                  {T('标签', 'Tags')}
                  <input
                    aria-label={T('标签', 'Tags')}
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder={T('如 雾蓝，卧室，春天', 'e.g. Soft blue, Bedroom, Spring')}
                    aria-invalid={!!error}
                  />
                  <small className={error ? 'mb-invalid' : ''}>
                    {error === 'count'
                      ? T('最多 8 个标签。', 'Use up to 8 tags.')
                      : error === 'length'
                        ? T('每个标签最多 16 个字符。', 'Each tag can have up to 16 characters.')
                        : T(
                            '用逗号分隔，最多 8 个，每个限 16 个字符。',
                            'Separate with commas. Up to 8 tags of 16 characters each.',
                          )}
                  </small>
                </label>
                <small>
                  {T(
                    '备注和标签只用于整理，不会出现在导出的拼贴中。',
                    'Notes and tags are kept out of exported collages.',
                  )}
                </small>
              </>
            )}
            <div className="mb-actions">
              <button type="button" className="mb-pill" onClick={() => setModal(null)}>
                {T('取消', 'Cancel')}
              </button>
              <button
                type="submit"
                className="mb-pill mb-solid"
                disabled={modal === 'add' ? !selected.length : modal === 'delete' ? false : invalid}
              >
                {modal === 'add'
                  ? T('添加 ', 'Add ') + selected.length
                  : modal === 'create'
                    ? T('创建', 'Create')
                    : modal === 'rename'
                      ? T('保存', 'Save')
                      : T('删除', 'Delete')}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  )
}
