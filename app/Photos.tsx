'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ScanEye,
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  ChartNoAxesColumn,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Heart,
  ImagePlus,
  Images,
  Layers,
  LockKeyhole,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { type CollectionIndex, folioIds, type Folio } from '../lib/folio'
import type { PersonalPhoto, LocalShow, ShelfData } from '../lib/photoTypes'
import { photoLimit, showLimit } from '../lib/photoVault'
import { similarGroups, tagKeys, tagLabel } from '../lib/photoStyle'
import {
  affectedShows,
  bulkEdit,
  defaults,
  flagRest,
  matchingPhotos,
  photoName,
  removePhotos,
  samplePhotos,
  saveShow,
  toggleOne,
  type Filters,
  type Order,
} from '../lib/photoShelf'
import { sharedPalette } from '../lib/visualSet'
import { byId, path } from '../lib/gallery'
import { Dialog, type Tools } from './ui'
import PhotoBackup from './PhotoBackup'
import PhotoStudy from './PhotoStudy'
import MixedStudio from './MixedStudio'
import { usePhotoVault } from './usePhotoVault'
import './photos.css'
import PhotoInsights from './PhotoInsights'

type Props = {
  zh: boolean
  index: CollectionIndex
  color: (hex: string) => void
  advisor?: (id?: string) => void
  report?: boolean
  tools?: Tools
  stylebook?: boolean
  evolution?: boolean
  visit?: (p: 'photos' | 'insights' | 'test' | 'stylebook' | 'evolution') => void
}
type Page = 'all' | 'favorites' | 'similar' | 'shows'
type Mark = { kind: 'album' | 'remove'; ids: string[] } | { kind: 'show'; show: LocalShow }
const translate = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const blank: ShelfData = { photos: [], shows: [] }
function Strips({ palette }: { palette: string[] }) {
  return (
    <span className="pg-swatches" aria-hidden>
      {palette.map((c, i) => (
        <span key={i} style={{ background: c }} />
      ))}
    </span>
  )
}
function Intro({
  photos,
  zh,
  open,
  upload,
  available,
  insights,
}: {
  insights: () => void
  photos: PersonalPhoto[]
  zh: boolean
  open: (id?: string, mix?: boolean) => void
  upload: () => void
  available: boolean
}) {
  const t = translate(zh)
  const [slide, shift] = useState(0)
  const scenes = [
    [0, 1, 2],
    [2, 4, 9],
    [3, 6, 7],
  ]
  const triptych = scenes[slide].map((i) => photos[i]).filter(Boolean)
  const group = triptych.length === 3 ? triptych : photos.slice(0, 3)
  return (
    <>
      <div className={'pg-intro' + (photos.length ? '' : ' pg-no-samples')}>
        <section>
          <div className="pg-stamp">
            <LockKeyhole />
            {t('仅保存在此浏览器', 'Only in this browser')}
          </div>
          <h1>{t('个人图库', 'My photos')}</h1>
          <p>
            {t(
              '把喜欢的照片放在一起，看看哪些颜色经常出现。也可以从馆藏里选几张，和自己的照片合办一场展览。',
              'See which colors recur in your photos. Pair your favorites with works from the collection and build a show of your own.',
            )}
          </p>
          <div className="pg-buttons">
            <button className="primary" disabled={!available} onClick={upload}>
              <ImagePlus />
              {t('导入照片', 'Import photos')}
            </button>
            {!!photos.length && (
              <button className="outline" onClick={() => open()}>
                <Images />
                {t('用样片体验', 'Try samples')}
              </button>
            )}
          </div>
          {!!photos.length && (
            <button className="textBtn pg-insight-link" onClick={insights}>
              <ChartNoAxesColumn />
              {t('查看样片的审美洞察', 'Explore sample insights')}
            </button>
          )}
          <small>
            {t(
              '可拖入多张 JPG、PNG 或 WebP，每张不超过 15 MB。',
              'Drop JPG, PNG or WebP files here, up to 15 MB each.',
            )}
          </small>
          <small>
            {t(
              '保留长边不超过 1440 像素的副本，不上传原图。',
              'Copies up to 1,440 px on the long side. No photo uploads.',
            )}
          </small>
        </section>
        {!!photos.length && (
          <div className="pg-stage">
            <div className="pg-panes" data-size={group.length}>
              {group.map((p, i) => (
                <button
                  key={p.id}
                  aria-label={
                    t('分析样片 ', 'Analyze sample ') + (i + 1) + ' · ' + photoName(p, zh)
                  }
                  onClick={() => open(p.id)}
                >
                  <img src={p.src} alt={photoName(p, zh)} />
                  {i === 0 && <span>{t('图库样片', 'Sample works')}</span>}
                </button>
              ))}
            </div>
            <div className="pg-post">
              <Strips palette={sharedPalette(group.map((p) => p.visual))} />
              {photos.length >= 10 && (
                <div className="pg-buttons">
                  <button
                    className="round"
                    aria-label={t('上一组样片', 'Previous samples')}
                    onClick={() => shift((slide + 2) % 3)}
                  >
                    <ChevronLeft />
                  </button>
                  <button
                    className="round"
                    aria-label={t('下一组样片', 'Next samples')}
                    onClick={() => shift((slide + 1) % 3)}
                  >
                    <ChevronRight />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {photos.length > 0 && (
        <section className="pg-tour">
          <div className="pg-between">
            <h2>{t('从一张样片开始', 'Explore a sample')}</h2>
            <button className="textBtn" onClick={() => open(undefined, true)}>
              <Layers />
              {t('试试混合策展', 'Try a mixed show')}
            </button>
          </div>
          <div className="pg-teasers">
            {[...photos.slice(3), ...photos.slice(0, 3)].slice(0, 4).map((p) => (
              <button key={p.id} onClick={() => open(p.id)}>
                <img src={p.src} alt={photoName(p, zh)} />
                <Strips palette={p.visual.palette.map((c) => c.hex)} />
                <span>
                  {tagKeys(p)
                    .slice(0, 2)
                    .map((k) => tagLabel(k, zh))
                    .join(' · ')}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

export default function Photos({
  zh: z,
  index,
  color,
  tools,
  stylebook,
  evolution,
  advisor,
  report = false,
  visit = () => {},
}: Props) {
  const t = translate(z),
    vault = usePhotoVault(z)
  const [sample, simulate] = useState<ShelfData>()
  const [panel, show] = useState<Page>('all')
  const [filters, filter] = useState<Filters>(defaults)
  const [chosen, pick] = useState<string[]>([])
  const [review, changeReview] = useState<'strict' | 'balanced' | 'loose'>('balanced')
  const [current, view] = useState('')
  const [album, writeAlbum] = useState('')
  const [modal, ask] = useState<Mark>()
  const [backup, manage] = useState(false)
  const [drag, over] = useState(false)
  const [studio, curate] = useState<{ seeds: string[]; key: string; id?: string }>()
  const [feedback, explain] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const demos = useMemo(() => samplePhotos(index.visible), [index.groups.catalog.join()])
  const autoDemo =
    report &&
    !sample &&
    !(evolution && vault.data?.styles?.length) &&
    !vault.data?.photos.length &&
    !!demos.length &&
    !!(vault.data || vault.problem)
  const guest = !!sample || autoDemo
  const data = sample ?? (autoDemo ? { photos: demos, shows: [] } : vault.data) ?? blank
  const { photos, shows } = data
  const selected = photos.find((p) => p.id === current)
  const active = chosen
    .map((id) => photos.find((p) => p.id === id))
    .filter((p): p is PersonalPhoto => !!p)
  const favorite = active.every((p) => p.favorite)
  const groups = useMemo(() => similarGroups(photos, review), [photos, review])
  const albums = useMemo(
    () => Array.from(new Set(photos.map((p) => p.album).filter(Boolean))).sort(),
    [photos],
  )
  const tags = useMemo(() => Array.from(new Set(photos.flatMap(tagKeys))).sort(), [photos])
  const list = useMemo(
    () => matchingPhotos(photos, { ...filters, favorite: panel === 'favorites' }, z),
    [photos, filters, panel, z],
  )
  const protectedIds = new Set(shows.flatMap((s) => folioIds(s.value)))
  const mix = shows.find((s) => s.id === studio?.id)
  const remove = modal?.kind === 'remove' ? affectedShows(data, modal.ids) : []
  const waiting = !vault.data && !vault.problem
  const editable = !!vault.data && !vault.busy && vault.problem !== 'conflict'

  useEffect(() => {
    if (report) curate(undefined)
    view('')
    ask(undefined)
    manage(false)
    over(false)
  }, [report, stylebook, evolution])

  function startOver() {
    pick([])
    filter(defaults)
    show('all')
    curate(undefined)
    ask(undefined)
    view('')
    explain('')
    manage(false)
    vault.preview(undefined)
    over(false)
  }
  function useSamples(id = '', compose = false) {
    startOver()
    simulate({ photos: demos, shows: [] })
    window.scrollTo(0, 0)
    if (compose) begin(demos.slice(0, 3).map((p) => p.id))
    else view(id)
  }
  function changePage(next: Page) {
    show(next)
    filter(defaults)
    pick([])
    explain('')
    vault.dismiss()
  }
  function begin(ids: string[], id?: string) {
    if (!ids.length && !id) return
    if (report) {
      if (autoDemo) simulate(data)
      visit('photos')
    }
    view('')
    explain('')
    vault.dismiss()
    curate({ seeds: ids.slice(0, 12), key: id ?? ids.join(','), id })
    window.scrollTo(0, 0)
  }
  async function put(next: ShelfData) {
    if (guest) {
      simulate(next)
      return true
    }
    const ok = await vault.persist(next)
    if (ok) explain('')
    return ok
  }
  async function edit(
    ids: string[],
    patch: Partial<Pick<PersonalPhoto, 'album' | 'favorite' | 'label'>>,
  ) {
    const next = bulkEdit(data, ids, patch)
    if (!(await put(next))) return false
    if (!next.photos.some((p) => p.album === filters.album))
      filter((old) => ({ ...old, album: '' }))
    return true
  }
  async function save(value: Folio) {
    if (guest || !studio) return false
    if (!studio.id && shows.length >= showLimit) {
      explain(t('已保存 24 份展览，请先移除一份。', '24 shows saved. Remove one before saving.'))
      return false
    }
    const id =
      studio.id ??
      'mix-' + Date.now() + '-' + crypto.getRandomValues(new Uint32Array(1))[0].toString(36)
    const ok = await put(saveShow(data, value, id, Date.now()))
    if (ok) curate({ ...studio, id })
    return ok
  }
  const message = vault.failure || feedback || vault.message
  const status = message && (
    <div className="pg-message" role={vault.failure ? 'alert' : 'status'}>
      <span>{message}</span>
      {vault.problem === 'conflict' || !vault.data ? (
        <button
          className="textBtn"
          onClick={() => {
            startOver()
            simulate(undefined)
            vault.retry()
          }}
        >
          {t('重新载入', 'Reload')}
        </button>
      ) : (
        <button
          className="round"
          aria-label={t('关闭提示', 'Dismiss')}
          onClick={() => {
            vault.dismiss()
            explain('')
          }}
        >
          <X />
        </button>
      )}
    </div>
  )
  if (studio && !report)
    return (
      <>
        {status && <div className="wrap">{status}</div>}
        <MixedStudio
          key={studio.key}
          zh={z}
          index={index}
          photos={photos}
          seeds={studio.seeds}
          existing={mix}
          guest={guest}
          save={save}
          close={() => {
            curate(undefined)
            if (mix) {
              changePage('shows')
            }
            window.scrollTo(0, 0)
          }}
        />
      </>
    )
  const upload = () => input.current?.click()
  async function add(files: File[]) {
    if (!editable || !files.length) return
    explain('')
    if (await vault.add(files)) {
      startOver()
      simulate(undefined)
      window.scrollTo(0, 0)
    }
  }
  function card(p: PersonalPhoto) {
    const chosenNow = chosen.includes(p.id)
    const name = photoName(p, z)
    return (
      <article className="pg-card" key={p.id} data-picked={chosenNow}>
        <div className="pg-image">
          <button onClick={() => view(p.id)} aria-label={t('分析 ', 'Study ') + name}>
            <img alt={name} loading="lazy" src={p.src} />
          </button>
          <button
            className="pg-choose"
            aria-label={t('选择 ', 'Select ') + name}
            aria-pressed={chosenNow}
            onClick={() => pick(toggleOne(chosen, p.id))}
          >
            {chosenNow ? <Check /> : null}
          </button>
          <button
            className="pg-like"
            disabled={vault.busy}
            aria-label={t('喜欢 ', 'Like ') + name}
            aria-pressed={p.favorite}
            onClick={() => void edit([p.id], { favorite: !p.favorite })}
          >
            <Heart fill={p.favorite ? 'currentColor' : 'none'} />
          </button>
        </div>
        <Strips palette={p.visual.palette.map((c) => c.hex)} />
        <button className="pg-caption" onClick={() => view(p.id)}>
          <strong>{name}</strong>
          <small>
            {[
              p.album,
              ...tagKeys(p)
                .slice(0, 2)
                .map((k) => tagLabel(k, z)),
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </button>
      </article>
    )
  }
  const remaining = panel === 'similar' ? groups.flat() : list
  const togglePage = remaining.length > 0 && remaining.every((p) => chosen.includes(p.id))
  const albumsAction = t('移到相册', 'Move to album')
  const removeAction = t('删除照片', 'Delete photos')
  const showAction = t('删除展览', 'Delete show')
  const modalName =
    modal?.kind === 'album' ? albumsAction : modal?.kind === 'remove' ? removeAction : showAction
  async function confirm() {
    if (!modal) return
    if (modal.kind === 'album') {
      if (!(await edit(modal.ids, { album: album.trim() }))) return
      explain(
        album.trim()
          ? t('已移至「' + album.trim() + '」', 'Moved to ' + album.trim())
          : t('已移出相册', 'Removed from album'),
      )
    } else if (modal.kind === 'show') {
      if (!(await put({ ...data, shows: shows.filter((s) => s.id !== modal.show.id) }))) return
    } else {
      if (!(await put(removePhotos(data, modal.ids)))) return
      filter(defaults)
      if (modal.ids.length === photos.length) {
        show('all')
        simulate(undefined)
      }
    }
    ask(undefined)
    pick([])
  }
  const tabs = [
    ['all', t('全部照片', 'All photos'), photos.length],
    ['favorites', t('喜欢', 'Favorites'), photos.filter((p) => p.favorite).length],
    ['similar', t('相似分组', 'Similar'), groups.length],
    ['shows', t('混合展览', 'Mixed shows'), shows.length],
  ] as const
  const importing = vault.task === 'import'
  const selectAll = (
    <button
      className="textBtn"
      disabled={!remaining.length}
      onClick={() =>
        pick(
          togglePage
            ? chosen.filter((id) => !remaining.some((p) => p.id === id))
            : [...new Set([...chosen, ...remaining.map((p) => p.id)])],
        )
      }
    >
      <CheckCheck />
      {togglePage ? t('取消全选', 'Deselect all') : t('全选', 'Select all')}
    </button>
  )
  return (
    <main
      className={report ? 'wrap pi-page' : 'wrap pg-page'}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          if (editable && !modal && !selected && !backup) over(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) over(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        over(false)
        if (!modal && !backup && !selected) void add(Array.from(e.dataTransfer.files))
      }}
    >
      <input
        ref={input}
        type="file"
        hidden
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/webp,image/png"
        aria-label={t('选择本机照片', 'Choose local photos')}
        multiple
        onChange={(e) => {
          const batch = Array.from(e.currentTarget.files ?? [])
          e.currentTarget.value = ''
          void add(batch)
        }}
      />
      {drag && (
        <div className="pg-drop">
          <ImagePlus />
          {t('松手导入到个人图库', 'Drop to import into My photos')}
        </div>
      )}
      {guest && !report && (
        <div className="pg-demo">
          <button
            className="textBtn"
            onClick={() => {
              startOver()
              simulate(undefined)
              vault.dismiss()
              window.scrollTo(0, 0)
            }}
          >
            <ArrowLeft />
            {t('退出样片', 'Exit samples')}
          </button>
          <span>
            {t(
              '正在体验公开样片。所有修改仅在本次体验中生效。',
              'Sample collection. Your edits are temporary.',
            )}
          </span>
        </div>
      )}
      {status}
      {importing && (
        <div className="pg-loading" role="status">
          <progress value={vault.progress[0]} max={vault.progress[1] || 1} />
          <span>
            {t('本机处理', 'Processing locally')} {vault.progress.join(' / ')}
          </span>
          <button className="outline" disabled={!vault.canCancel} onClick={vault.cancel}>
            {t('取消', 'Cancel')}
          </button>
        </div>
      )}
      {waiting && !guest ? (
        <p role="status">{t('正在读取本机图库…', 'Opening local library…')}</p>
      ) : !photos.length && !evolution ? (
        <Intro
          photos={demos}
          zh={z}
          available={editable}
          upload={upload}
          open={useSamples}
          insights={() => visit('insights')}
        />
      ) : report ? (
        <PhotoInsights
          key={guest ? 'sample' : 'personal'}
          zh={z}
          photos={photos}
          selected={chosen}
          tools={tools}
          stylebook={stylebook}
          evolution={evolution}
          journal={{
            records: guest ? [] : (data.styles ?? []),
            busy: vault.busy,
            blocked: !vault.data || vault.problem === 'conflict',
            commit: async (records) => {
              if (guest || !editable) return false
              const { styles: _previous, ...library } = data
              return vault.persist(records.length ? { ...library, styles: records } : library)
            },
            evolve: () => visit('evolution'),
            backup: () => {
              vault.dismiss()
              manage(true)
            },
          }}
          switchView={() => visit(stylebook ? 'insights' : 'stylebook')}
          index={index}
          guest={guest}
          test={() => visit('test')}
          library={() => {
            if (guest) {
              simulate(undefined)
              startOver()
            }
            visit('photos')
          }}
          upload={upload}
          editable={editable}
          hasOwn={!!vault.data?.photos.length}
          study={view}
          color={color}
          mix={begin}
        />
      ) : (
        <>
          <div className="pg-head">
            <div>
              <h1>{guest ? t('图库样片', 'Sample collection') : t('个人图库', 'My photos')}</h1>
              <p>
                <LockKeyhole />
                {guest
                  ? t('来自公开馆藏', 'From the public collection')
                  : t('仅此浏览器可见', 'This browser only')}{' '}
                · {photos.length}
                {guest ? '' : ' / ' + photoLimit} {t('张', 'photos')} · {albums.length}{' '}
                {t('个相册', 'albums')}
              </p>
            </div>
            <div className="pg-buttons pg-tools">
              {advisor && (
                <button
                  className="outline"
                  disabled={vault.busy}
                  onClick={() => advisor((active[0] ?? remaining[0] ?? photos[0])?.id)}
                >
                  <ScanEye />
                  {t('点评照片', 'Photo critique')}
                </button>
              )}
              <button className="outline" disabled={vault.busy} onClick={() => visit('insights')}>
                <ChartNoAxesColumn />
                {t('查看洞察', 'Insights')}
              </button>
              {!guest && (
                <button
                  className="outline"
                  disabled={vault.busy}
                  onClick={() => {
                    manage(true)
                    vault.dismiss()
                  }}
                >
                  <Archive />
                  {t('图库备份', 'Photo backup')}
                </button>
              )}
              <button className="primary" disabled={!editable} onClick={upload}>
                <ImagePlus />
                {t('导入照片', 'Import photos')}
              </button>
            </div>
          </div>
          <div className="pg-tabs" role="navigation" aria-label={t('图库视图', 'Gallery views')}>
            {tabs.map(([key, name, n]) => (
              <button
                key={key}
                aria-current={key === panel ? 'page' : undefined}
                onClick={() => changePage(key)}
              >
                {name}
                <small>{n}</small>
              </button>
            ))}
          </div>
          {panel === 'shows' ? (
            <div className="pg-shows">
              {shows.map((s) => {
                const ids = folioIds(s.value),
                  works = ids.filter((id) => !id.startsWith('local-')),
                  allowed = index.visible(works),
                  blocked = allowed.length !== works.length
                const id = s.value.cover ?? ids[0],
                  pic = photos.find((p) => p.id === id) ?? photos.find((p) => ids.includes(p.id))!
                const src = allowed.includes(id) ? path(byId[id]) : pic.src
                return (
                  <article key={s.id}>
                    <button onClick={() => begin([], s.id)} disabled={blocked}>
                      <img src={src} alt="" />
                      <h3>{s.value.title}</h3>
                      <small>
                        {blocked
                          ? t(
                              '含已隐藏的馆藏，请先调整过滤设置。',
                              'Includes filtered works. Review your filters first.',
                            )
                          : t(
                              ids.length -
                                works.length +
                                ' 张个人照片 · ' +
                                works.length +
                                ' 张馆藏',
                              ids.length -
                                works.length +
                                ' personal · ' +
                                works.length +
                                ' gallery',
                            )}
                      </small>
                    </button>
                    <div className="pg-between">
                      <button
                        className="textBtn"
                        disabled={blocked}
                        onClick={() => begin([], s.id)}
                      >
                        {t('继续编辑', 'Edit show')}
                        <ArrowRight />
                      </button>
                      <button
                        className="round"
                        aria-label={showAction + ' ' + s.value.title}
                        onClick={() => ask({ kind: 'show', show: s })}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </article>
                )
              })}
              {!shows.length && (
                <div className="pg-none">
                  <Layers />
                  <h2>{t('把你的照片和馆藏放在一起', 'Your photos alongside the collection')}</h2>
                  <p>
                    {t(
                      '选 1–12 张照片，按配色或构图寻找馆藏，用三章编成展览。',
                      'Choose 1–12 photos, match by color or composition and arrange a show.',
                    )}
                  </p>
                  <button className="primary" onClick={() => changePage('all')}>
                    {t('去选照片', 'Choose photos')}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {panel === 'similar' ? (
                <>
                  <div className="pg-review">
                    <div>
                      <h2>{t('相似照片', 'Similar photos')}</h2>
                      <p>
                        {t(
                          '按配色、明暗分布和画幅分组。选中其余时会跳过喜欢的照片和已入展照片，删除前可逐张确认。',
                          'Grouped by color, tonal pattern and shape. Select others skips favorites and photos used in shows. Review before deleting.',
                        )}
                      </p>
                    </div>
                    <div className="pg-level">
                      {(['strict', 'balanced', 'loose'] as const).map((level, i) => (
                        <button
                          key={level}
                          aria-pressed={review === level}
                          onClick={() => {
                            changeReview(level)
                            pick([])
                          }}
                        >
                          {[t('严格', 'Strict'), t('均衡', 'Balanced'), t('宽松', 'Loose')][i]}
                        </button>
                      ))}
                    </div>
                  </div>
                  {!groups.length && (
                    <div className="pg-none">
                      <Images />
                      <p>
                        {t(
                          '当前没有成组的相似照片。可放宽条件或导入更多照片。',
                          'No similar groups found. Try Loose or add more photos.',
                        )}
                      </p>
                    </div>
                  )}
                  {groups.map((group, i) => (
                    <section className="pg-group" key={group[0].id}>
                      <h3>
                        {t('第 ' + (i + 1) + ' 组', 'Group ' + (i + 1))} · {group.length}
                        {t(' 张', ' photos')}
                      </h3>
                      <div className="pg-grid">
                        {group.map((p) => {
                          const rest = flagRest(group, p.id, protectedIds)
                          return (
                            <div key={p.id}>
                              {card(p)}
                              <button
                                className="textBtn"
                                disabled={!rest.length}
                                onClick={() =>
                                  pick([
                                    ...chosen.filter((id) => !group.some((q) => q.id === id)),
                                    ...rest,
                                  ])
                                }
                              >
                                {t('保留这张，选中其余', 'Keep this, select others')}
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    </section>
                  ))}
                </>
              ) : (
                <>
                  <div className="pg-filter">
                    <label>
                      <Search />
                      <input
                        type="search"
                        aria-label={t('搜索照片', 'Search photos')}
                        placeholder={t('名称、相册、风格或色值', 'Name, album, style or hex')}
                        value={filters.query}
                        maxLength={60}
                        onChange={(e) => filter({ ...filters, query: e.target.value })}
                      />
                    </label>
                    <select
                      aria-label={t('按相册筛选', 'Filter by album')}
                      value={filters.album}
                      onChange={(e) => filter({ ...filters, album: e.target.value })}
                    >
                      <option value="">{t('所有相册', 'All albums')}</option>
                      {albums.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={t('自动分类', 'Smart categories')}
                      value={filters.tag}
                      onChange={(e) => filter({ ...filters, tag: e.target.value })}
                    >
                      <option value="">{t('所有风格', 'All styles')}</option>
                      {tags.map((k) => (
                        <option key={k} value={k}>
                          {tagLabel(k, z)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={t('排序方式', 'Sort by')}
                      value={filters.order}
                      onChange={(e) => filter({ ...filters, order: e.target.value as Order })}
                    >
                      <option value="new">{t('最近导入', 'Newest')}</option>
                      <option value="early">{t('最早导入', 'Oldest')}</option>
                      <option value="light">{t('从明到暗', 'Bright first')}</option>
                      <option value="warm">{t('从暖到冷', 'Warm first')}</option>
                    </select>
                    {selectAll}
                  </div>
                  {list.length > 0 ? (
                    <div className="pg-grid">{list.map(card)}</div>
                  ) : (
                    <div className="pg-none">
                      <p>
                        {panel === 'favorites' && !photos.some((p) => p.favorite)
                          ? t(
                              '点击照片上的心形图标，把它加入喜欢。',
                              'Use the heart on a photo to mark it as a favorite.',
                            )
                          : t('没有匹配的照片。', 'No matching photos.')}
                      </p>
                      <button className="outline" onClick={() => changePage('all')}>
                        {t('查看全部', 'View all')}
                      </button>
                    </div>
                  )}
                </>
              )}
              <div className="pg-tray">
                {active.length ? (
                  <>
                    <div className="pg-buttons">
                      <button
                        className="round"
                        aria-label={t('清空选择', 'Clear selection')}
                        onClick={() => pick([])}
                      >
                        <X />
                      </button>
                      <b>{t('已选 ' + active.length + ' 张', active.length + ' selected')}</b>
                      <button
                        className="textBtn"
                        disabled={vault.busy}
                        onClick={() => void edit(chosen, { favorite: !favorite })}
                      >
                        <Heart fill={favorite ? 'currentColor' : 'none'} />
                        {favorite ? t('取消喜欢', 'Unfavorite') : t('喜欢', 'Like')}
                      </button>
                      <button
                        className="textBtn"
                        onClick={() => {
                          writeAlbum('')
                          ask({ kind: 'album', ids: chosen })
                        }}
                      >
                        <FolderPlus />
                        {t('移到相册', 'Move to album')}
                      </button>
                      <button
                        className="round"
                        disabled={vault.busy}
                        aria-label={removeAction}
                        onClick={() => ask({ kind: 'remove', ids: chosen })}
                      >
                        <Trash2 />
                      </button>
                    </div>
                    <button
                      className="primary"
                      disabled={active.length > 12 || vault.busy}
                      onClick={() => begin(chosen)}
                    >
                      <Layers />
                      {active.length > 12
                        ? t('策展最多 12 张', 'Up to 12 per show')
                        : t('混合策展', 'Mix a show')}
                    </button>
                  </>
                ) : (
                  <>
                    <span>
                      {t(
                        '点照片看配色和风格，勾选左上角可批量整理。',
                        'Open a photo to study its palette. Select its corner to organize a group.',
                      )}
                    </span>
                    <button
                      className="outline"
                      disabled={!remaining.length || vault.busy}
                      onClick={() =>
                        pick(remaining.slice(0, Math.min(3, remaining.length)).map((p) => p.id))
                      }
                    >
                      <Layers />
                      {t('选一组策展', 'Pick a set')}
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </>
      )}
      {!report && !guest && !!photos.length && !!demos.length && (
        <div className="pg-again">
          <button className="textBtn" disabled={vault.busy} onClick={() => useSamples()}>
            <Images />
            {t('用样片体验', 'Try samples')}
          </button>
        </div>
      )}
      {!guest && !photos.length && vault.data && (
        <div className="pg-restore">
          <button
            className="textBtn"
            onClick={() => {
              vault.dismiss()
              manage(true)
            }}
          >
            <Archive />
            {data.styles?.length
              ? t('图库备份与恢复', 'Back up or restore')
              : t('已有图库备份？从文件恢复', 'Restore a photo library backup')}
          </button>
        </div>
      )}
      {selected && (
        <PhotoStudy
          key={selected.id}
          advisor={advisor && (() => advisor(selected.id))}
          photo={selected}
          photos={photos}
          zh={z}
          index={index}
          chosen={chosen.includes(selected.id)}
          choose={() => pick(toggleOne(chosen, selected.id))}
          close={() => view('')}
          view={view}
          save={(patch) => edit([selected.id], patch)}
          mix={() => begin([selected.id])}
          color={color}
          guest={guest}
        />
      )}
      {backup && (
        <PhotoBackup
          zh={z}
          vault={vault}
          close={() => {
            manage(false)
            vault.preview(undefined)
          }}
          restored={() => {
            startOver()
            simulate(undefined)
            vault.say(t('图库已恢复', 'Library restored'))
          }}
        />
      )}
      {modal && (
        <Dialog name="pg-modal" title={modalName} close={() => ask(undefined)}>
          <h2>{modalName}</h2>
          {modal.kind === 'album' ? (
            <>
              <label>
                {t('相册名', 'Album name')}
                <input
                  value={album}
                  maxLength={20}
                  onChange={(e) => writeAlbum(e.target.value)}
                  placeholder={t('输入新名称或选择已有相册', 'Create or choose an album')}
                />
              </label>
              <div className="pg-albums">
                {albums.map((a) => (
                  <button
                    key={a}
                    className="outline"
                    aria-pressed={a === album}
                    onClick={() => writeAlbum(a)}
                  >
                    {a}
                  </button>
                ))}
              </div>
              <p>
                {t(
                  '每张照片可归入一个相册。留空会移出原相册。',
                  'Each photo belongs to one album. Leave blank to remove it from its album.',
                )}
              </p>
            </>
          ) : modal.kind === 'show' ? (
            <p>
              {t(
                '将删除「' + modal.show.value.title + '」。照片仍会保留。',
                'Remove “' + modal.show.value.title + '”? The photos will be kept.',
              )}
            </p>
          ) : (
            <>
              <p>
                {t(
                  '将从此图库移除 ' + modal.ids.length + ' 张照片。设备中的原文件不受影响。',
                  'Remove ' +
                    modal.ids.length +
                    ' photos from this library? Original files on your device will stay intact.',
                )}
              </p>
              <div className="pg-backpics">
                {photos
                  .filter((p) => modal.ids.includes(p.id))
                  .map((p) => (
                    <img key={p.id} alt={photoName(p, z)} src={p.src} />
                  ))}
              </div>
              {!!data.styles?.length && (
                <p>
                  {t(
                    '已保存的风格档案和探索计划只保留统计信息和进度，删除照片后仍可单独管理。',
                    'Saved style summaries and practice progress stay available after removing photos.',
                  )}
                </p>
              )}
              {remove.length > 0 && (
                <p role="alert">
                  {t(
                    '以下 ' + remove.length + ' 份展览使用了这些照片，也会永久删除。',
                    'These ' +
                      remove.length +
                      ' shows use your selection and will also be permanently deleted.',
                  )}{' '}
                  {remove.map((s) => s.value.title).join(' · ')}
                </p>
              )}
            </>
          )}
          {vault.failure && <p role="alert">{vault.failure}</p>}
          <div className="actions">
            <button className="outline" disabled={vault.busy} onClick={() => ask(undefined)}>
              {t('取消', 'Cancel')}
            </button>
            <button disabled={vault.busy} className="primary" onClick={() => void confirm()}>
              {modal.kind === 'album'
                ? t('应用', 'Apply')
                : remove.length
                  ? t('同时删除照片和展览', 'Delete photos and shows')
                  : t('确认删除', 'Delete')}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
