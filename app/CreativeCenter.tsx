'use client'
import { useRef, useState } from 'react'
import {
  Info,
  Check,
  Heart,
  PanelsRightBottom,
  Pencil,
  Plus,
  Search,
  Upload,
  History,
  CheckCheck,
  SwatchBook,
} from 'lucide-react'
import AssetDesk, { AssetInfo } from './AssetDesk'
import { byId, category, desc, path, workTitle, extension, categories } from '../lib/studioGallery'
import type { Art } from '../lib/engine'
import type { Mood } from '../lib/moodTypes'
import { suggestKit } from '../lib/brandEngine'
import { put, type Project } from '../lib/moodProject'
import { addSeries, readSeries, visibleDoc } from '../lib/creativeSeries'
import { makeDesign, templates, type Template } from '../lib/creativeTemplates'
import type { Board } from './Boards'
import { useCreativeShelf } from './useCreativeShelf'
import { useBrands } from './useBrands'
import CreativeBatch, { type Recipe } from './CreativeBatch'
import CreativeDetails from './CreativeDetails'
import { CreativeCanvas, kinds, ratio, ZipButton } from './CreativeShared'
import CreativePilot, { type CreativeContext } from './CreativePilot'
import StudioSync from './StudioSync'
import './creative.css'

type Props = CreativeContext & {
  server?: boolean
  name?: string
  zh: boolean
  pool: Art[]
  boards: Board[]
  saved: string[]
  toggle: (a: Art) => void
  toast: (s: string) => void
  initial?: string
  visit: (route: 'moodboard' | 'brand') => void
  brand: (id: string) => void
}
const starter = templates.slice(0, 3)
const examples = ['p11870', 'p1978', 'p1986', 'p24625']
const nothing: Template[] = []
function match(query: string, ...fields: string[]) {
  const source = fields.join(' ').normalize('NFKC').toLowerCase()
  return query
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((word) => source.includes(word))
}

export default function CreativeCenter({
  zh,
  server,
  name,
  profile,
  provider,
  owner,
  login,
  use,
  pool,
  boards,
  saved,
  toggle,
  toast,
  initial,
  visit,
  brand,
}: Props) {
  const t = (a: string, b: string) => (zh ? a : b),
    l = zh ? 0 : 1
  const { shelf, save, message, reload } = useCreativeShelf(zh),
    identity = useBrands()
  const [tab, switchTo] = useState(initial ? 1 : 0),
    [filter, show] = useState(''),
    [query, search] = useState(''),
    [limit, more] = useState(24)
  const [chosen, pick] = useState(nothing),
    [images, collect] = useState<string[]>([])
  const [batch, prepare] = useState<Recipe>(),
    [key, inspect] = useState(initial)
  const [info, inspectAsset] = useState<Art>()
  const [syncing, sync] = useState(false)
  const [pilot, assist] = useState(!!profile)
  const [problem, warn] = useState('')
  const importer = useRef<HTMLInputElement>(null)
  const allowed = new Set(pool.map((a) => a.id))
  const available = (ids: string[]) => [...new Set(ids)].filter((k) => allowed.has(k)).slice(0, 4)
  const works = shelf.list.filter((p) => visibleDoc(p.doc, allowed))
  const project = works.find((p) => p.key === key)
  const groups = new Map(
    works.flatMap((p) =>
      p.group ? [[p.group, p.groupName || t('未命名系列', 'Untitled series')] as const] : [],
    ),
  )
  const group = filter ? works.filter((w) => w.group === filter) : works
  const designs = group.filter((w) => match(query, w.doc.title, w.groupName || ''))
  const brands = identity.shelf.items.filter(({ project: p }) =>
    p.ids.every((id) => allowed.has(id)),
  )
  const kits = brands.map((b) => b.project.kit)
  const tabs = [
    [t('模板库', 'Templates'), templates.length],
    [t('我的作品', 'My designs'), works.length],
    [t('素材库', 'Images'), pool.length],
    [t('品牌风格', 'Brand styles'), brands.length],
  ]
  const options = [
    ['', t('全部模板', 'All templates')],
    ...Object.entries(kinds).map(([k, n]) => [k, n[l]]),
  ]
  const base = pool.filter((a) => !extension(a.id))
  const sources =
    filter === ':studio'
      ? pool.filter((a) => extension(a.id)).map((a) => a.id)
      : filter === ':base'
        ? base.map((a) => a.id)
        : filter.startsWith(':cat/')
          ? pool.filter((a) => a.cat === filter.slice(5)).map((a) => a.id)
          : filter
            ? (boards.find((b) => b.id === filter)?.ids ?? [])
            : null
  const selectedSource = sources ? new Set(sources) : null
  const assets =
    tab !== 2
      ? []
      : pool.filter(
          (a) =>
            (!selectedSource || selectedSource.has(a.id)) &&
            (!query ||
              match(
                query,
                workTitle(a, zh),
                desc(a, true),
                desc(a, false),
                category(a.cat, zh),
                a.credit,
                a.id,
                a.source ?? 'Burst',
                a.license ?? '',
              )),
        )
  const looks =
    tab !== 3
      ? []
      : [
          ...brands.map(({ id, project: { kit, ids, copy } }) => ({
            id,
            kit,
            ids,
            caption: copy.title,
          })),
          ...Array.from({ length: base.length ? 4 : 0 }, (_, round) => {
            const { kit, ids } = suggestKit({ pool: base, positive: [], zh, round })
            return { id: '', kit, ids, caption: kit.name }
          }),
        ]
  function change(n: number) {
    switchTo(n)
    show('')
    search('')
    warn('')
    more(24)
  }
  function start(selected: Template[] = chosen.length ? chosen : starter, ids?: string[]) {
    if (!pool.length) return
    let refs = available(
      ids?.length
        ? ids
        : selected[0].id === 'ridge' && selected.length > 1
          ? examples
          : selected[0].ids,
    )
    if (!refs.length) refs = [pool[0].id]
    prepare({ selected, ids: refs })
  }
  function store(name: string, docs: Mood[], originals?: Mood[]) {
    const next = addSeries(shelf, name, docs, allowed)
    originals?.forEach((doc, i) => {
      if (JSON.stringify(doc) !== JSON.stringify(docs[i]))
        next.list[i].versions = [
          { doc, label: t('生成原稿', 'Generated draft'), at: next.list[i].at },
        ]
    })
    if (!save(next)) return
    assist(false)
    change(1)
    show(next.list[0].group || '')
    inspect(undefined)
    prepare(undefined)
    pick([])
    collect([])
    toast(zh ? '已在本机保存 ' + docs.length + ' 件作品' : docs.length + ' saved locally')
    window.scrollTo(0, 0)
  }
  function edit(p: Project) {
    if (save({ ...shelf, active: p.key })) visit('moodboard')
  }
  async function load(file: File) {
    try {
      if (file.size > 1048576) throw Error('size')
      const { name, docs } = readSeries(await file.text(), allowed)
      store(name, docs)
    } catch (e) {
      warn(
        e instanceof Error && e.message === 'hidden'
          ? t('工程包含已隐藏的素材，无法导入。', 'This design uses hidden images.')
          : t(
              '请选择有效的 series.json 或单件 .tastedna.json，最大 1 MB。',
              'Choose a valid series.json or .tastedna.json up to 1 MB.',
            ),
      )
    }
  }
  const searchField = (
    <label className="cc-search">
      <Search />
      <input
        type="search"
        maxLength={100}
        value={query}
        onChange={(e) => {
          search(e.target.value)
          more(24)
        }}
        placeholder={
          tab === 1
            ? t('搜索作品或系列', 'Search designs or series')
            : t('搜索题材、名称或风格', 'Search images or styles')
        }
        aria-label={tab === 1 ? t('搜索作品', 'Search designs') : t('搜索素材', 'Search images')}
      />
    </label>
  )
  const added = tab === 2 ? images.length : chosen.length
  const moreButton = (
    <button className="cc-button cc-more" onClick={() => more(limit + 24)}>
      {t('加载更多', 'Show more')}
    </button>
  )
  return (
    <main className="wrap cc-main">
      {info && <AssetInfo zh={zh} art={info} close={() => inspectAsset(undefined)} />}
      {syncing && (
        <StudioSync
          key={owner ?? 'guest'}
          {...{ zh, owner, name, server, login, shelf, save }}
          close={() => sync(false)}
        />
      )}
      <div className="cc-head">
        <h1>{t('创作中心', 'Creative studio')}</h1>
        <div className="cc-actions">
          <button className="cc-button" disabled={!!message} onClick={() => sync(true)}>
            {t('作品同步与备份', 'Design sync & backup')}
          </button>
          <button className="cc-button" disabled={!pool.length} onClick={() => assist(true)}>
            {t('AI 辅助创作', 'AI design assistant')}
          </button>
          <button className="cc-button" onClick={() => visit('moodboard')}>
            <PanelsRightBottom />
            {t('灵感工作台', 'Moodboard')}
          </button>
          <button
            className="cc-primary"
            disabled={!pool.length}
            onClick={() => start(undefined, tab === 2 ? images : undefined)}
          >
            <Plus />
            {t('创建系列', 'Create series')}
            {added ? ' · ' + added : ''}
          </button>
        </div>
      </div>
      <div className="cc-tabs">
        {tabs.map(([name, n], i) => (
          <button key={name} aria-pressed={tab === i} onClick={() => change(i)}>
            {name}
            <small>{n}</small>
          </button>
        ))}
      </div>
      {message && (
        <p role="alert" className="cc-warning">
          {message} <button onClick={reload}>{t('重新载入', 'Reload')}</button>
        </p>
      )}
      {problem && (
        <p role="alert" className="cc-warning">
          {problem}
        </p>
      )}
      {!pool.length && (
        <p className="cc-warning">
          {t(
            '暂无可用素材，请先在设置中恢复图片。',
            'Restore images in Settings to use templates.',
          )}
        </p>
      )}
      {tab === 0 ? (
        <>
          <div className="cc-tools">
            <div className="cc-kinds">
              {options.map(([value, label]) => (
                <button key={value} aria-pressed={filter === value} onClick={() => show(value)}>
                  {label}
                </button>
              ))}
            </div>
            {chosen.length ? (
              <div className="cc-selected">
                <button onClick={() => pick([])}>{t('清空', 'Clear')}</button>
                <button onClick={() => start()}>
                  {t('用所选模板创建', 'Create from selection')} · {chosen.length}
                </button>
              </div>
            ) : (
              <small>
                {t(
                  '点选模板右上角，可组合成系列',
                  'Select multiple templates using the corner controls',
                )}
              </small>
            )}
          </div>
          <div className="cc-grid">
            {!!pool.length &&
              templates
                .filter((item) => !filter || filter === item.kind)
                .map((item) => {
                  const refs = available(item.ids)
                  const doc = makeDesign(item, { ids: refs.length ? refs : [pool[0].id], zh })
                  const selected = chosen.includes(item)
                  return (
                    <article
                      key={item.id}
                      className="cc-card"
                      data-chosen={selected}
                      data-kind={item.kind}
                    >
                      <div className="cc-preview">
                        <CreativeCanvas doc={doc} zh={zh} />
                        <button
                          className="cc-cover"
                          aria-label={t('使用模板', 'Use template') + ' · ' + item.name[l]}
                          onClick={() => start([item])}
                        />
                        <button
                          className="cc-mark"
                          title={t('加入系列', 'Select for series')}
                          aria-label={t('加入系列', 'Select for series') + ' · ' + item.name[l]}
                          aria-pressed={selected}
                          onClick={() =>
                            pick(selected ? chosen.filter((s) => s !== item) : [...chosen, item])
                          }
                        >
                          {selected ? <Check /> : <Plus />}
                        </button>
                      </div>
                      <div className="cc-metadata">
                        <div>
                          <h3>{item.name[l]}</h3>
                          <span>
                            {kinds[item.kind][l]} · {ratio(item.kind)} ·{' '}
                            {zh
                              ? item.ids.length + ' 图'
                              : item.ids.length + ' photo' + (item.ids.length === 1 ? '' : 's')}
                          </span>
                        </div>
                        <button className="cc-link" onClick={() => start([item])}>
                          {t('使用模板', 'Use template')}
                        </button>
                      </div>
                    </article>
                  )
                })}
          </div>
        </>
      ) : tab === 1 ? (
        <>
          <div className="cc-tools">
            <div className="cc-actions">
              {searchField}
              <select
                aria-label={t('筛选系列', 'Filter series')}
                value={filter}
                onChange={(e) => {
                  search('')
                  show(e.target.value)
                  more(24)
                }}
              >
                <option value="">{t('全部作品', 'All designs')}</option>
                {[...groups].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name} · {works.filter((p) => p.group === id).length}
                  </option>
                ))}
              </select>
            </div>
            <div className="cc-actions">
              <input
                hidden
                ref={importer}
                type="file"
                accept="application/json,.json"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void load(file)
                }}
              />
              <button
                className="cc-button"
                disabled={!!message}
                onClick={() => importer.current?.click()}
              >
                <Upload />
                {t('导入工程', 'Import JSON')}
              </button>
              {filter && group.length > 0 && (
                <ZipButton
                  docs={group.map((g) => g.doc)}
                  name={groups.get(filter)!}
                  allowed={allowed}
                  zh={zh}
                />
              )}
            </div>
          </div>
          <div className="cc-grid">
            {designs.slice(0, limit).map((p) => {
              const count = p.versions?.filter((v) => visibleDoc(v.doc, allowed)).length ?? 0
              return (
                <article className="cc-card" key={p.key}>
                  <div className="cc-preview">
                    <CreativeCanvas zh={zh} doc={p.doc} />
                    <button
                      className="cc-cover"
                      aria-label={t('查看', 'Review') + ' · ' + p.doc.title}
                      onClick={() => inspect(p.key)}
                    />
                  </div>
                  <div className="cc-metadata">
                    <div>
                      <h3>{p.doc.title || t('未命名画布', 'Untitled')}</h3>
                      <span>
                        {new Date(p.at).toLocaleDateString(zh ? 'zh-CN' : 'en-US')} ·{' '}
                        {zh ? count + ' 个版本' : count + ' versions'}
                      </span>
                    </div>
                    <button className="cc-button" disabled={!!message} onClick={() => edit(p)}>
                      <Pencil />
                      {t('编辑', 'Edit')}
                    </button>
                  </div>
                  <div className="cc-line">
                    <button className="cc-link" onClick={() => inspect(p.key)}>
                      <History />
                      {t('检查与版本', 'Review & versions')}
                    </button>
                    {p.group && (
                      <button
                        className="cc-link"
                        onClick={() => {
                          search('')
                          show(p.group!)
                        }}
                      >
                        {t('查看系列', 'View series')}
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
          {designs.length > limit && moreButton}
          {!designs.length && (
            <div className="cc-empty">
              <p>
                {works.length
                  ? t('没有匹配的作品', 'No matching designs')
                  : t(
                      '保存到本机的作品会出现在这里。',
                      'Designs saved in this browser appear here.',
                    )}
              </p>
              <button className="cc-button" onClick={() => change(works.length ? 1 : 0)}>
                {works.length ? t('清空筛选', 'Clear filters') : t('挑选模板', 'Explore templates')}
              </button>
            </div>
          )}
          {works.length !== shelf.list.length && (
            <p className="cc-help">
              {t('已略过含隐藏素材的画布。', 'Designs with hidden images are omitted.')}
            </p>
          )}
        </>
      ) : tab === 2 ? (
        <>
          <div className="cc-tools">
            <div className="cc-actions">
              {searchField}
              <select
                value={filter}
                aria-label={t('素材来源', 'Image source')}
                onChange={(e) => {
                  show(e.target.value)
                  more(24)
                }}
              >
                <option value="">{t('全部素材', 'All images')}</option>
                <option value=":studio">
                  {t('扩展素材', 'Studio additions')} · {pool.length - base.length}
                </option>
                <option value=":base">
                  {t('基础图库', 'Core gallery')} · {base.length}
                </option>
                {categories.map((c) => (
                  <option value={':cat/' + c} key={c}>
                    {category(c, zh)}
                  </option>
                ))}
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.id === 'main' ? t('我的收藏', 'Favorites') : b.name} ·{' '}
                    {b.ids.filter((id) => allowed.has(id)).length}
                  </option>
                ))}
              </select>
            </div>
            <div className="cc-selected">
              {images.length > 0 && (
                <button onClick={() => collect([])}>{t('清空', 'Clear')}</button>
              )}
              <button
                className="cc-button"
                disabled={!images.length}
                onClick={() => start(undefined, images)}
              >
                <CheckCheck />
                {t('用选图创建', 'Design with selection')} · {images.length}/4
              </button>
            </div>
          </div>
          <AssetDesk
            pool={assets}
            zh={zh}
            select={(c) => {
              show(':cat/' + c)
              more(24)
            }}
          />
          <div className="cc-assets">
            {assets.slice(0, limit).map((a) => {
              const on = images.includes(a.id),
                fav = saved.includes(a.id)
              return (
                <article key={a.id}>
                  <button
                    className="cc-art"
                    aria-pressed={on}
                    disabled={!on && images.length === 4}
                    onClick={() =>
                      collect(on ? images.filter((id) => id !== a.id) : [...images, a.id])
                    }
                  >
                    <img alt={workTitle(a, zh)} loading="lazy" src={path(a, true)} />
                    {on && <b>{images.indexOf(a.id) + 1}</b>}
                  </button>
                  <button
                    className="cc-mark cc-information"
                    aria-label={t('素材详情', 'Asset info') + ' · ' + workTitle(a, zh)}
                    onClick={() => inspectAsset(a)}
                  >
                    <Info />
                  </button>
                  {!extension(a.id) && (
                    <button
                      className="cc-mark"
                      aria-pressed={fav}
                      aria-label={t('收藏', 'Favorite') + ' · ' + workTitle(a, zh)}
                      onClick={() => toggle(a)}
                    >
                      <Heart fill={fav ? 'currentColor' : 'none'} />
                    </button>
                  )}
                </article>
              )
            })}
          </div>
          {assets.length > limit && moreButton}
          {!assets.length && (
            <div className="cc-empty">
              {t('没有符合条件的素材。', 'No images found.')}
              <button className="cc-button" onClick={() => change(2)}>
                {t('全部素材', 'All images')}
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="cc-tools">
            <small>
              {t('使用本机品牌，或从示例风格开始', 'Use a saved identity or try a sample')}
            </small>
            <button className="cc-button" onClick={() => visit('brand')}>
              <SwatchBook />
              {t('个人视觉品牌', 'Visual identity')}
            </button>
          </div>
          {identity.error && (
            <p className="cc-warning" role="alert">
              {t('无法读取本机品牌。', 'Saved brands unavailable.')}
            </p>
          )}
          <div className="cc-grid">
            {looks.map(({ id, kit, ids, caption }, i) => (
              <article className="cc-card" key={id || i}>
                {ids[0] && (
                  <img
                    className="cc-brand-img"
                    alt={workTitle(byId[ids[0]], zh)}
                    src={path(byId[ids[0]])}
                  />
                )}
                <div className="cc-strip">
                  {kit.colors.map((color, n) => (
                    <i key={n} style={{ background: color }} title={color} />
                  ))}
                </div>
                <div className="cc-metadata">
                  <div>
                    <h3>{kit.name}</h3>
                    <span>{id ? t('已保存', 'Saved') : t('示例风格', 'Sample style')}</span>
                  </div>
                  {id && (
                    <button className="cc-link" onClick={() => brand(id)}>
                      {t('编辑', 'Edit')}
                    </button>
                  )}
                  <button
                    className="cc-button"
                    disabled={!ids.length}
                    onClick={() =>
                      prepare({ selected: chosen.length ? chosen : starter, ids, kit, caption })
                    }
                  >
                    {t('应用风格', 'Use style')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {pilot && (
        <CreativePilot
          key={JSON.stringify([owner, provider, zh])}
          {...{ zh, pool, images, allowed, profile, provider, owner, login, use, message, store }}
          close={() => assist(false)}
        />
      )}
      {batch && (
        <CreativeBatch
          {...{ zh, pool, allowed, kits, message }}
          recipe={batch}
          save={store}
          close={() => prepare(undefined)}
        />
      )}
      {project && (
        <CreativeDetails
          {...{ zh, project, kits, allowed, message }}
          peers={
            project.group
              ? works.filter((p) => p.group === project.group && p.key !== project.key)
              : []
          }
          save={(p) => save(put(shelf, p))}
          edit={() => edit(project)}
          close={() => inspect(undefined)}
        />
      )}
    </main>
  )
}
