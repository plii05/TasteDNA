'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  Eye,
  ImagePlus,
  LockKeyhole,
  Maximize,
  Pencil,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Star,
  Trash2,
} from 'lucide-react'
import { type CollectionIndex, type Folio, type Frame, folioIds } from '../lib/folio'
import { type LocalShow, type PersonalPhoto } from '../lib/photoTypes'
import { photoName } from '../lib/photoShelf'
import { type Mode } from '../lib/reference'
import { type Art } from '../lib/engine'
import { byId, category, categories, desc, workTitle } from '../lib/gallery'
import { findWorks } from '../lib/space'
import { frameOf, frameStyle } from '../lib/composition'
import { folioArt, folioPaper, folioPath, folioRatios, type PrivatePlates } from '../lib/folioPrint'
import {
  catalogueIds,
  composeMix,
  filteredMix,
  isLocal,
  mix,
  moveMixed,
  privatePlates,
  recommendations,
  validatedMix,
} from '../lib/mixed'
import { Dialog } from './ui'
import FolioView from './FolioView'
import './mixedStudio.css'

type Props = {
  zh: boolean
  photos: PersonalPhoto[]
  seeds: string[]
  existing?: LocalShow
  guest?: boolean
  index: CollectionIndex
  close: () => void
  save: (value: Folio) => Promise<boolean>
}
type Stage = { value: Folio; mode: Mode }
type Choice = { swap?: string; personal: boolean }
const words = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)

function Picker({
  zh,
  photos,
  plates,
  ids,
  pool,
  mode,
  choice,
  guest,
  select,
  close,
}: {
  zh: boolean
  photos: PersonalPhoto[]
  plates: PrivatePlates
  ids: string[]
  pool: string[]
  mode: Mode
  choice: Choice
  guest: boolean
  select: (id: string) => void
  close: () => void
}) {
  const t = words(zh)
  const [personal, show] = useState(choice.personal),
    [query, search] = useState(''),
    [field, filter] = useState<Art['cat'] | ''>(''),
    [count, limit] = useState(30)
  const current = ids.filter(isLocal)
  const onlyMine = !!choice.swap && isLocal(choice.swap) && current.length === 1
  const heading = choice.swap ? t('替换作品', 'Replace work') : t('添加作品', 'Add a work')
  const order = useMemo(
    () =>
      recommendations(
        photos.filter((p) => current.includes(p.id)),
        pool,
        mode,
      ),
    [photos, current.join(), pool.join(), mode],
  )
  const options = personal
    ? photos
        .filter(
          (p) =>
            plates.has(p.id) &&
            [photoName(p, zh), p.album]
              .join(' ')
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        )
        .map((p) => p.id)
    : findWorks(order, field, query, '').map((a) => a.id)
  const available = options.filter((id) => !ids.includes(id))
  const mine = guest ? t('示例选图', 'Examples') : t('个人图库', 'My photos')
  return (
    <Dialog name="mx-dialog mx-picker" title={heading} close={close}>
      <h2>{heading}</h2>
      <div className="mx-switch">
        <button
          aria-pressed={personal}
          onClick={() => {
            show(true)
            search('')
            limit(30)
          }}
        >
          {mine}
        </button>
        <button
          disabled={onlyMine}
          aria-pressed={!personal}
          onClick={() => {
            show(false)
            search('')
            limit(30)
          }}
        >
          {t('馆藏作品', 'Gallery')}
        </button>
      </div>
      <p className="mx-muted">
        {onlyMine
          ? t('至少保留一张起始照片。', 'Keep at least one starting photo.')
          : personal
            ? t('已在使用的图片不会重复出现。', 'Photos already in this collection are omitted.')
            : t('按与当前选图的相似程度排序。', 'Ordered by visual similarity to your photos.')}
      </p>
      <div className="mx-find">
        <input
          aria-label={t('搜索图片', 'Search works')}
          value={query}
          placeholder={
            personal
              ? t('搜索名称或相册', 'Title or album')
              : t('搜索作品、作者或风格', 'Title, artist or style')
          }
          maxLength={60}
          onChange={(e) => {
            search(e.target.value)
            limit(30)
          }}
        />
        {!personal && (
          <select
            aria-label={t('领域', 'Category')}
            value={field}
            onChange={(e) => {
              filter(e.target.value as Art['cat'] | '')
              limit(30)
            }}
          >
            <option value="">{t('所有领域', 'All fields')}</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {category(c, zh)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="mx-picks">
        {available.slice(0, count).map((id) => {
          const art = folioArt(id, plates)
          const label = personal
            ? photoName(
                photos.find((p) => p.id === id)!,
                zh,
              )
            : desc(art, zh)
          return (
            <button key={id} onClick={() => select(id)}>
              <img src={folioPath(art)} loading="lazy" alt="" />
              <span>{label}</span>
            </button>
          )
        })}
      </div>
      {!available.length && (
        <p className="mx-muted">{t('没有其他匹配的作品了。', 'No more matching works.')}</p>
      )}
      {available.length > count && (
        <button className="textBtn" onClick={() => limit(count + 30)}>
          {t('查看更多', 'Show more')}
        </button>
      )}
    </Dialog>
  )
}

function Viewer({
  zh,
  ids,
  plates,
  start,
  close,
}: {
  zh: boolean
  ids: string[]
  plates: PrivatePlates
  start: string
  close: () => void
}) {
  const [pos, pick] = useState(Math.max(0, ids.indexOf(start)))
  const art = folioArt(ids[pos] ?? ids[0], plates)
  const t = words(zh)
  const step = (n: number) => pick((i) => (i + n + ids.length) % ids.length)
  const title = plates.has(art.id) ? art.title! : workTitle(art, zh)
  return (
    <Dialog name="mx-dialog mx-view" title={title} close={close}>
      <div
        tabIndex={0}
        autoFocus
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') step(1)
          if (e.key === 'ArrowLeft') step(-1)
        }}
      >
        <img src={folioPath(art)} alt={title} />
        <div className="mx-row">
          <button
            className="round"
            disabled={ids.length < 2}
            onClick={() => step(-1)}
            aria-label={t('上一张', 'Previous work')}
          >
            <ArrowLeft />
          </button>
          <span>
            {pos + 1} / {ids.length} · {title} · {art.credit}
          </span>
          <button
            className="round"
            disabled={ids.length < 2}
            onClick={() => step(1)}
            aria-label={t('下一张', 'Next work')}
          >
            <ArrowRight />
          </button>
        </div>
      </div>
    </Dialog>
  )
}

function FrameEditor({
  value,
  id,
  plates,
  zh,
  apply,
  close,
}: {
  value: Folio
  id: string
  plates: PrivatePlates
  zh: boolean
  apply: (frame: Frame, asCover: boolean) => void
  close: () => void
}) {
  const t = words(zh)
  const [frame, set] = useState(() => frameOf(value, id)),
    [cover, pin] = useState(value.cover === id)
  const [useCover, view] = useState(value.cover === id)
  const ratio = folioRatios({ ...value, frames: { ...value.frames, [id]: frame } }, id)
  const shape = cover && useCover ? ratio.cover : ratio.chapter
  const name = t('调整取景', 'Adjust framing')
  return (
    <Dialog name="mx-dialog mx-frame" title={name} close={close}>
      <h2>{name}</h2>
      <div className="mx-frame-grid">
        <div>
          <div className="mx-stage">
            <div style={{ aspectRatio: shape, width: 'min(100%, ' + shape * 40 + 'dvh)' }}>
              <img src={folioPath(folioArt(id, plates))} style={frameStyle(frame)} alt="" />
            </div>
          </div>
          {cover && (
            <div className="mx-switch">
              <button aria-pressed={!useCover} onClick={() => view(false)}>
                {t('内页', 'Chapter')}
              </button>
              <button aria-pressed={useCover} onClick={() => view(true)}>
                {t('封面', 'Cover')}
              </button>
            </div>
          )}
        </div>
        <div className="mx-controls">
          {(
            [
              ['zoom', t('缩放', 'Zoom')],
              ['x', t('水平焦点', 'Horizontal focus')],
              ['y', t('垂直焦点', 'Vertical focus')],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              <span className="mx-row">
                {label}
                <output>{frame[key]}%</output>
              </span>
              <input
                aria-label={label}
                type="range"
                min={key === 'zoom' ? 100 : 0}
                max={key === 'zoom' ? 250 : 100}
                value={frame[key]}
                onChange={(e) => set({ ...frame, [key]: +e.target.value })}
              />
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              checked={frame.span === 2}
              onChange={(e) => {
                view(false)
                set({ ...frame, span: e.target.checked ? 2 : 1 })
              }}
            />
            {t('本图独占一行', 'Full row')}
          </label>
          <label>
            <input
              type="checkbox"
              checked={cover}
              disabled={id === value.cover}
              onChange={(e) => {
                view(e.target.checked)
                pin(e.target.checked)
              }}
            />
            {t('设为封面', 'Use as cover')}
          </label>
          <div className="mx-row">
            <button
              className="textBtn"
              onClick={() => set(frameOf({ ...value, frames: undefined }, id))}
            >
              <RotateCcw />
              {t('重置', 'Reset')}
            </button>
            <button className="primary" onClick={() => apply(frame, cover)}>
              {t('应用', 'Apply')}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}

export default function MixedStudio({
  zh,
  photos,
  seeds,
  index,
  existing,
  guest = false,
  close,
  save,
}: Props) {
  const t = words(zh)
  const plates = useMemo(() => privatePlates(photos, zh, guest, index), [zh, photos, guest, index])
  const mine = new Set(plates.keys())
  const pool = catalogueIds(index, [...mine])
  const mineFor = (ids: string[]) =>
    ids
      .map((id) => photos.find((p) => p.id === id))
      .filter((p): p is PersonalPhoto => !!p && mine.has(p.id))
  const [steps, record] = useState<Stage[]>(() => {
    const picked = mineFor([...new Set(seeds)]).slice(0, 12)
    return [
      { value: existing?.value ?? composeMix(mix(picked, pool, 'balanced'), zh), mode: 'balanced' },
    ]
  })
  const [saved, remember] = useState(() => JSON.stringify(existing?.value)),
    [notice, say] = useState(''),
    [busy, wait] = useState(false)
  const [choice, pick] = useState<Choice>(),
    [preview, show] = useState(false),
    [inspecting, inspect] = useState(''),
    [leaving, ask] = useState(false)
  const [focused, focus] = useState(''),
    [cropping, crop] = useState('')
  const sequence = useRef<HTMLHeadingElement>(null)
  const { value: original, mode } = steps[steps.length - 1]
  const value = filteredMix(original, mine, pool)
  const ids = folioIds(value)
  const privateKeys = ids.filter(isLocal)
  const visible = new Set(ids)
  const selected = visible.has(focused) ? focused : ids[0]
  const valid = validatedMix(value, mine, pool)
  const dirty = saved !== JSON.stringify(value)
  const gallery = ids.filter((id) => !mine.has(id))
  const filtered = folioIds(original).length !== ids.length
  const canRemix = privateKeys.length > 0 && privateKeys.length < 18 && pool.length > 0
  const active = ids.indexOf(selected)
  const resolve = (id: string) => folioArt(id, plates)
  const caption = (id: string) =>
    mine.has(id)
      ? photoName(
          photos.find((p) => p.id === id)!,
          zh,
        )
      : workTitle(byId[id], zh)
  const status =
    notice ||
    (!valid
      ? t(
          '请填写标题和章节名，并保留一张个人照片。',
          'Name the edition and its chapters. Keep at least one personal photo.',
        )
      : guest
        ? t('示例模式 · 可导出长图', 'Example · PNG export available')
        : dirty
          ? t('尚未保存', 'Unsaved')
          : t('已保存在本机', 'Saved on this device'))
  useEffect(() => {
    if (!dirty || guest) return
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty, guest])
  function commit(patch: Partial<Folio>, nextMode = mode) {
    record((history) => [...history.slice(-19), { value: { ...value, ...patch }, mode: nextMode }])
    say('')
  }
  function setOrder(list: string[], keepLengths = true) {
    commit(composeMix(list, zh, value, keepLengths))
  }
  function reorder(from: number, to: number) {
    if (from === to || !ids[from] || !ids[to]) return
    focus(ids[from])
    setOrder(moveMixed(ids, from, to))
  }
  function regenerate(next: Mode) {
    const output = mix(mineFor(privateKeys), pool, next, next === mode ? gallery : [])
    commit(composeMix(output, zh, value), next)
  }
  async function persist() {
    if (!valid || busy || guest) return
    wait(true)
    try {
      if (await save(valid)) {
        remember(JSON.stringify(valid))
        record((history) => [...history.slice(0, -1), { value: valid, mode }])
        say(t('已保存到个人图库', 'Saved to your photo library'))
      } else
        say(
          t(
            '未能保存。请检查图库容量后重试。',
            'Could not save. Check your library capacity and try again.',
          ),
        )
    } catch {
      say(t('保存失败，请检查浏览器的存储权限。', 'Could not save. Check browser storage access.'))
    } finally {
      wait(false)
    }
  }
  const goBack = () => {
    if (!guest && dirty) ask(true)
    else close()
  }
  const undo = () => {
    record((old) => old.slice(0, -1))
    say('')
  }
  const startPreview = (on: boolean) => {
    show(on)
    window.scrollTo({ top: 0 })
  }
  const canRemove = ids.length > 1 && (!isLocal(selected) || privateKeys.length > 1)
  const tools = { zh, open: (art: Art) => inspect(art.id), immerse: () => inspect(ids[0]) }
  const header = (
    <div className="mx-head">
      <div>
        <button className="textBtn" disabled={busy} onClick={goBack}>
          <ChevronLeft />
          {t('返回个人图库', 'Back to library')}
        </button>
        <h1>{preview ? t('作品集预览', 'Preview') : t('混合策展', 'Mixed curation')}</h1>
      </div>
      <div className="mx-end">
        <div className="actions">
          {!guest && (
            <button className="outline" disabled={!valid || !dirty || busy} onClick={persist}>
              <Check />
              {busy ? t('正在保存…', 'Saving…') : t('保存到本机', 'Save locally')}
            </button>
          )}
          <button
            className="primary"
            disabled={(!preview && !valid) || busy}
            onClick={() => startPreview(!preview)}
          >
            {preview ? (
              <>
                <Pencil />
                {t('返回编辑', 'Edit')}
              </>
            ) : (
              <>
                <Eye />
                {t('预览与导出', 'Preview & export')}
              </>
            )}
          </button>
        </div>
        <p className="mx-muted" role="status">
          {status}
        </p>
      </div>
    </div>
  )
  if (!privateKeys.length)
    return (
      <main className="wrap mx">
        <h1>{t('混合策展', 'Mixed curation')}</h1>
        <p>
          {t(
            '没有可用的起始照片，请返回个人图库重新选择。',
            'No source photos are available. Choose new ones in your library.',
          )}
        </p>
        <button className="outline" onClick={close}>
          {t('返回个人图库', 'Back to library')}
        </button>
      </main>
    )
  return (
    <main className="wrap mx" data-unsaved={(!guest && dirty) || undefined}>
      {header}
      <div className="mx-private">
        <LockKeyhole />
        <span>
          {guest
            ? t(
                '示例使用公开馆藏，导入个人照片后可在本机保存作品集。',
                'This example uses public gallery works. Import photos to save your own editions.',
              )
            : t(
                '混合策展仅在本机保存，不生成公开链接。导出的长图会包含所选照片。',
                'Saved on this device only. No public link is created. PNG exports include the selected photos.',
              )}
        </span>
      </div>
      {filtered && (
        <p role="status" className="mx-warn">
          {t(
            '已略过被过滤的作品。保存时也会移除这些作品。',
            'Filtered works are omitted and will be removed when saving.',
          )}
        </p>
      )}
      {preview && valid ? (
        <FolioView folio={valid} tools={tools} privateArt={plates} />
      ) : (
        <div className="mx-desk" inert={busy}>
          <button
            className="textBtn mx-jump"
            onClick={() => {
              sequence.current?.focus({ preventScroll: true })
              sequence.current?.scrollIntoView({ block: 'start' })
            }}
          >
            <ArrowDown />
            {t('跳到编排选图', 'Jump to sequence')} · {ids.length}
          </button>
          <aside className="mx-settings">
            <label>
              {t('作品集标题', 'Collection title')}
              <input
                value={value.title}
                maxLength={36}
                onChange={(e) => commit({ title: e.target.value })}
              />
            </label>
            <div
              className="mx-paper"
              style={{
                background: folioPaper[value.paper].paper,
                color: folioPaper[value.paper].ink,
              }}
              data-style={value.coverStyle ?? 'inset'}
            >
              <strong>{value.title}</strong>
              <button
                aria-label={t('调整封面取景', 'Frame cover')}
                onClick={() => {
                  focus(value.cover!)
                  crop(value.cover!)
                }}
              >
                <img
                  alt=""
                  src={folioPath(resolve(value.cover!))}
                  style={frameStyle(frameOf(value, value.cover!))}
                />
              </button>
            </div>
            <fieldset>
              <legend>{t('搭配方式', 'Match by')}</legend>
              <div className="mx-switch">
                {(
                  [
                    ['balanced', t('综合', 'Blend')],
                    ['color', t('配色', 'Color')],
                    ['layout', t('构图', 'Form')],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    disabled={!canRemix}
                    aria-pressed={key === mode}
                    onClick={() => {
                      if (mode !== key) regenerate(key)
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mx-muted">
                {!canRemix
                  ? t(
                      '保留个人选图，当前没有可添加的馆藏位置或作品。',
                      'No gallery works or open slots are available.',
                    )
                  : t(
                      '切换搭配方式会保留起始照片，重新挑选并编排馆藏作品。',
                      'Switching modes keeps your photos and rematches the gallery works.',
                    )}
              </p>
              <div className="mx-row">
                <button className="textBtn" disabled={!canRemix} onClick={() => regenerate(mode)}>
                  <Shuffle />
                  {t('重选馆藏', 'Remix gallery')}
                </button>
                <button className="textBtn" disabled={steps.length < 2} onClick={undo}>
                  <RotateCcw />
                  {t('撤销', 'Undo')}
                </button>
              </div>
            </fieldset>
            <fieldset>
              <legend>{t('页面版式', 'Layout')}</legend>
              <div className="mx-options">
                {(
                  [
                    ['mosaic', t('拼贴', 'Mosaic')],
                    ['cover', t('海报', 'Poster')],
                    ['spread', t('对页', 'Spread')],
                    ['story', t('叙事', 'Story')],
                    ['grid', t('方格', 'Grid')],
                    ['film', t('胶片', 'Film')],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    aria-pressed={value.layout === key}
                    onClick={() => commit({ layout: key })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>{t('封面与纸色', 'Cover & paper')}</legend>
              <div className="mx-switch">
                {(
                  [
                    ['inset', t('留白', 'Inset')],
                    ['bleed', t('满版', 'Bleed')],
                    ['type', t('大标题', 'Type')],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    aria-pressed={(value.coverStyle ?? 'inset') === key}
                    onClick={() => commit({ coverStyle: key })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="mx-options">
                {(
                  [
                    ['white', t('白纸', 'White')],
                    ['sand', t('暖沙', 'Sand')],
                    ['ink', t('墨黑', 'Ink')],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    aria-pressed={value.paper === key}
                    onClick={() => commit({ paper: key })}
                  >
                    <i style={{ background: folioPaper[key].paper }} />
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
          </aside>
          <div className="mx-sequence">
            <div className="mx-row">
              <h2 ref={sequence} tabIndex={-1}>
                {t('编排选图', 'Sequence')}
              </h2>
              <span className="mx-muted">
                {privateKeys.length} {guest ? t('张示例', 'sample') : t('张个人照片', 'personal')} ·{' '}
                {gallery.length} {t('张馆藏', 'gallery')} · {ids.length}/18
              </span>
            </div>
            <p className="mx-muted">
              {t(
                '点图选中，使用箭头调整顺序。也可以用鼠标跨章拖动。',
                'Select a work, then use arrows or drag it across chapters.',
              )}
            </p>
            <div className="mx-tools">
              <button
                className="round"
                disabled={active === 0}
                title={t('前移', 'Move earlier')}
                aria-label={t('前移', 'Move earlier')}
                onClick={() => reorder(active, active - 1)}
              >
                <ArrowLeft />
              </button>
              <button
                className="round"
                disabled={active === ids.length - 1}
                title={t('后移', 'Move later')}
                aria-label={t('后移', 'Move later')}
                onClick={() => reorder(active, active + 1)}
              >
                <ArrowRight />
              </button>
              <button
                className="textBtn"
                onClick={() => pick({ swap: selected, personal: isLocal(selected) })}
              >
                <RefreshCw />
                {t('替换', 'Replace')}
              </button>
              <button className="textBtn" onClick={() => crop(selected)}>
                <Maximize />
                {t('取景', 'Frame')}
              </button>
              <button
                className="textBtn"
                disabled={selected === value.cover}
                onClick={() => commit({ cover: selected })}
              >
                <Star />
                {t('设为封面', 'Set cover')}
              </button>
              <button
                className="round"
                title={t('移除', 'Remove')}
                aria-label={t('移除', 'Remove')}
                disabled={!canRemove}
                onClick={() =>
                  setOrder(
                    ids.filter((id) => id !== selected),
                    false,
                  )
                }
              >
                <Trash2 />
              </button>
              <button
                className="textBtn"
                disabled={
                  ids.length >= 18 ||
                  !(plates.size > privateKeys.length || pool.length > gallery.length)
                }
                onClick={() => pick({ personal: gallery.length === pool.length })}
              >
                <ImagePlus />
                {t('添加', 'Add')}
              </button>
            </div>
            {value.sections.map((section, i) => (
              <section key={i}>
                <input
                  className="mx-name"
                  aria-label={zh ? '第 ' + (i + 1) + ' 章标题' : 'Chapter ' + (i + 1) + ' title'}
                  value={section.title}
                  onChange={(e) =>
                    commit({
                      sections: value.sections.map((s, n) =>
                        n === i ? { ...s, title: e.target.value } : s,
                      ),
                    })
                  }
                  maxLength={24}
                />
                <div className="mx-photos">
                  {section.ids.map((id) => {
                    const a = resolve(id)
                    return (
                      <button
                        key={id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'application/x-taste-slot',
                            String(ids.indexOf(id)),
                          )
                          e.dataTransfer.effectAllowed = 'move'
                        }}
                        onDragOver={(e) => {
                          if (e.dataTransfer.types.includes('application/x-taste-slot'))
                            e.preventDefault()
                        }}
                        onDrop={(e) => {
                          e.preventDefault()
                          const slot = e.dataTransfer.getData('application/x-taste-slot')
                          if (/^\d+$/.test(slot)) reorder(+slot, ids.indexOf(id))
                        }}
                        aria-pressed={id === selected}
                        aria-label={ids.indexOf(id) + 1 + ' · ' + caption(id)}
                        onClick={() => focus(id)}
                      >
                        <span className="mx-art">
                          <img
                            draggable={false}
                            loading="lazy"
                            src={folioPath(a)}
                            style={frameStyle(frameOf(value, id))}
                            alt=""
                          />
                          {id === value.cover && <span>{t('封面', 'Cover')}</span>}
                          {id === selected && <Check />}
                        </span>
                        <span className="mx-caption">
                          {isLocal(id) ? (
                            <b>{guest ? t('示例', 'Sample') : t('我的', 'Mine')}</b>
                          ) : (
                            <i style={{ background: a.palette[0] }} />
                          )}
                          <span>{caption(id)}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            ))}
            <div className="mx-foot">
              <button className="textBtn" disabled={steps.length < 2} onClick={undo}>
                <RotateCcw />
                {t('撤销', 'Undo')}
              </button>
              <button className="outline" disabled={!valid} onClick={() => startPreview(true)}>
                {t('预览作品集', 'Preview collection')}
              </button>
            </div>
          </div>
        </div>
      )}
      {choice && (
        <Picker
          {...{ zh, photos, plates, ids, pool, mode, choice, guest }}
          close={() => pick(undefined)}
          select={(key) => {
            const list = choice.swap ? ids.map((i) => (i === choice.swap ? key : i)) : [...ids, key]
            const next = composeMix(list, zh, value, !!choice.swap)
            commit({
              ...next,
              cover: choice.swap === value.cover ? key : next.cover,
              frames: next.frames,
            })
            focus(key)
            pick(undefined)
          }}
        />
      )}
      {cropping && visible.has(cropping) && (
        <FrameEditor
          {...{ value, id: cropping, plates, zh }}
          close={() => crop('')}
          apply={(frame, cover) => {
            commit({
              frames: { ...value.frames, [cropping]: frame },
              cover: cover ? cropping : value.cover,
            })
            crop('')
          }}
        />
      )}
      {inspecting && visible.has(inspecting) && (
        <Viewer {...{ zh, ids, plates }} start={inspecting} close={() => inspect('')} />
      )}
      {leaving && (
        <Dialog
          title={t('离开编辑器', 'Leave editor')}
          name="mx-dialog mx-confirm"
          close={() => ask(false)}
        >
          <h2>{t('放弃未保存的修改？', 'Discard unsaved changes?')}</h2>
          <p>{t('已保存的作品集不会受到影响。', 'Previously saved editions will stay intact.')}</p>
          <div className="actions">
            <button className="outline" onClick={() => ask(false)}>
              {t('继续编辑', 'Keep editing')}
            </button>
            <button className="primary" onClick={close}>
              {t('放弃并返回', 'Discard & leave')}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
