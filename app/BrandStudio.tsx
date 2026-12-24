'use client'
import { useState, useRef } from 'react'
import {
  AlignCenter,
  AlignLeft,
  BookOpen,
  Check,
  Columns2,
  Crop,
  Download,
  FileUp,
  FolderOpen,
  GalleryVerticalEnd,
  ImagePlus,
  Info,
  Layers,
  Maximize2,
  Paintbrush,
  PanelsTopLeft,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Square,
  SwatchBook,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react'
import { type Art } from '../lib/engine'
import { byId, workTitle, path } from '../lib/gallery'
import { suggestKit, contrast } from '../lib/brandEngine'
import {
  scenes,
  dimensions,
  faces,
  spaces,
  compositions,
  center,
  titleFont,
  margin,
  type Scene,
  type Kit,
  type Caption,
  type BrandColors,
} from '../lib/brandTypes'
import {
  addBrand,
  removeBrand,
  kitLimit,
  unpackBrand,
  defaultFocus,
  validColor,
  type Project,
  type Saved,
} from '../lib/brandStore'
import { primaryCount } from '../lib/brandRender'
import { newId } from '../lib/moodProject'
import { useBrands } from './useBrands'
import { useImages } from './useMoodImages'
import { BrandCanvas, OutputDialog, sceneLabel } from './BrandOutput'
import BrandPicker from './BrandPicker'
import { Dialog } from './ui'
import './brandStudio.css'

const roles = [
  ['背景色', 'Paper'],
  ['文字色', 'Ink'],
  ['主色', 'Primary'],
  ['辅助色', 'Secondary'],
  ['点缀色', 'Accent'],
]
const faceLabels = [
  ['杂志混排', 'Editorial'],
  ['现代黑体', 'Modern'],
  ['经典衬线', 'Classic'],
]
const layoutLabels = [
  ['分栏', 'Split'],
  ['画框', 'Frame'],
  ['画廊', 'Gallery'],
]
const spacings = [
  ['紧凑', 'Compact'],
  ['标准', 'Regular'],
  ['宽松', 'Airy'],
]
const tabs = [
  ['风格', 'Style'],
  ['图文', 'Content'],
  ['裁切', 'Crop'],
]
const layouts = [Columns2, Square, PanelsTopLeft]
type Meta = {
  type: 'sample' | 'personal' | 'refs' | 'saved' | 'custom' | 'imported'
  reasons?: string[]
  keywords?: string[]
}
type Version = { project: Project; meta: Meta; id?: string }
type Overlay =
  'save' | 'library' | 'guide' | 'preview' | 'export' | 'picker' | 'explain' | 'color' | ''
type Props = {
  initialId?: string
  zh: boolean
  positive: Art[]
  pool: Art[]
  target?: number[]
  reference?: string[]
  toast: (s: string) => void
  toCanvas: (p: Project) => void
}
function Chip({ kit }: { kit: Kit }) {
  return (
    <span className="bi-chip">
      {kit.colors.map((background, i) => (
        <i key={i} style={{ background }} />
      ))}
    </span>
  )
}
export default function BrandStudio({
  initialId,
  zh,
  positive,
  pool,
  target,
  reference,
  toast,
  toCanvas,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const l = zh ? 0 : 1
  const store = useBrands()
  const { shelf } = store
  const allowed = new Set(pool.map((a) => a.id))
  const accessible = (p: Project) => p.ids.every((id) => allowed.has(id))
  const [round, move] = useState(0)
  function proposed(step: number, refs?: string[], sample = false): Version {
    const res = suggestKit({
      zh,
      positive: sample ? [] : positive,
      pool,
      target: sample ? undefined : target,
      round: step,
      reference: refs,
    })
    return {
      project: {
        kit: res.kit,
        copy: {
          title: res.kit.name,
          subtitle: t('光影与日常', 'Light and daily life'),
          author: '',
        },
        ids: refs?.length ? res.ids.slice(0, refs.length) : res.ids,
        scene: 'social',
        focus: defaultFocus(),
      },
      meta: {
        type: refs?.length ? 'refs' : res.personal ? 'personal' : 'sample',
        reasons: res.reasons,
        keywords: res.keywords,
      },
    }
  }
  const [present, set] = useState<Version>(() => {
    const entry = shelf.items.find((k) => k.id === (initialId ?? shelf.active))
    if (!reference?.length && entry && accessible(entry.project))
      return { ...entry, meta: { type: 'saved' } }
    return proposed(0, reference)
  })
  const { project, meta, id } = present
  const { kit, scene, copy, focus, ids } = project
  const { images, failed, retry } = useImages(ids.join(','))
  const ready = !!images && !!ids.length
  const [past, back] = useState<Version[]>([])
  const [future, next] = useState<Version[]>([])
  const [panel, tab] = useState(0)
  const [dialog, show] = useState<Overlay>('')
  const [error, flag] = useState('')
  const [askDelete, confirmDelete] = useState('')
  const [name, write] = useState('')
  const [slot, edit] = useState(0)
  const [hex, code] = useState('')
  const upload = useRef<HTMLInputElement>(null)
  const match = shelf.items.find((it) => it.id === id)
  const same = match && JSON.stringify(match.project) === JSON.stringify(project)
  const group = useRef('')
  function push(value: Version, key = '') {
    if (!key || key !== group.current) back((h) => [...h.slice(-39), present])
    group.current = key
    next([])
    set(value)
    flag('')
  }
  function undo() {
    const item = past.at(-1)
    if (!item) return
    group.current = ''
    back(past.slice(0, -1))
    next([present, ...future])
    set(item)
    flag('')
  }
  function redo() {
    if (!future.length) return
    group.current = ''
    next(future.slice(1))
    back([...past, present])
    set(future[0])
    flag('')
  }
  function change(patch: Partial<Project>, key = '') {
    push(
      {
        ...present,
        project: { ...project, ...patch },
        meta: patch.kit || patch.ids ? { type: 'custom' } : meta,
      },
      key,
    )
  }
  function style(patch: Partial<Kit>) {
    change({ kit: { ...kit, ...patch } })
  }
  function crop(value: Partial<typeof center>, key = '') {
    change({ focus: { ...focus, [scene]: { ...focus[scene], ...value } } }, key ? scene + key : '')
  }
  function switchScene(s: Scene) {
    group.current = ''
    set({ ...present, project: { ...project, scene: s } })
  }
  function overlay(value: Overlay) {
    group.current = ''
    confirmDelete('')
    flag('')
    show(value)
    if (value === 'save') write(kit.name)
  }
  function close() {
    overlay('')
  }
  function generate(refs?: string[]) {
    const step = refs?.length ? 0 : round + 1
    const entry = proposed(step, refs)
    if (!refs?.length) move(step)
    entry.project.scene = scene
    if (copy.title !== kit.name) entry.project.copy.title = copy.title
    entry.project.copy.subtitle = copy.subtitle
    entry.project.copy.author = copy.author
    push(entry)
    close()
    tab(0)
  }
  function restore(row: Saved, styleOnly: boolean) {
    if (styleOnly) push({ project: { ...project, kit: row.project.kit }, meta: { type: 'custom' } })
    else if (accessible(row.project)) push({ ...row, meta: { type: 'saved' } })
    else return
    close()
    toast(
      styleOnly
        ? t('已为四种画幅应用风格，保留当前图文', 'Applied to all four scenes. Content kept.')
        : t('已打开原稿', 'Original opened'),
    )
  }
  const failedWrite = t(
    '保存失败。请检查浏览器存储，或先导出工程。',
    'Could not save. Check browser storage or export your project.',
  )
  function save(overwrite: boolean) {
    const nameOnly = name.trim()
    if (!nameOnly || !ids.length || store.error) return
    if (overwrite && (!match || store.conflict)) return
    if (!overwrite && shelf.items.length >= kitLimit) {
      flag(t('风格库已满，请先导出并整理。', 'The library is full. Export and organize it first.'))
      return
    }
    const nextId = overwrite && match ? match.id : newId()
    const value = { ...project, kit: { ...kit, name: nameOnly } }
    try {
      if (!store.save(addBrand(shelf, nextId, value))) throw Error()
      set({ id: nextId, project: value, meta: { type: 'saved' } })
      close()
      toast(t('已保存到本机风格库', 'Saved to this browser'))
    } catch {
      flag(failedWrite)
    }
  }
  function remove(key: string) {
    if (askDelete !== key) {
      confirmDelete(key)
      return
    }
    if (!store.save(removeBrand(shelf, key))) {
      flag(failedWrite)
      return
    }
    confirmDelete('')
    flag('')
    if (id === key) set({ project, meta: { type: 'custom' } })
  }
  async function load(file?: File) {
    if (!file) return
    try {
      if (file.size > 64000) throw Error()
      const p = unpackBrand(await file.text())
      if (!accessible(p)) {
        flag(
          t(
            '工程包含已隐藏的作品，请先调整图库设置。',
            'This project contains hidden work. Review gallery settings first.',
          ),
        )
        return
      }
      push({ project: p, meta: { type: 'imported' } })
      close()
      toast(t('工程已导入，可另存到风格库', 'Imported. Save a copy to keep it.'))
    } catch {
      flag(t('导入失败，请选择 TasteDNA 品牌工程 JSON。', 'Select a valid TasteDNA identity JSON.'))
    }
  }
  function setColor() {
    if (!validColor(hex)) return
    const colors = [...kit.colors] as BrandColors
    colors[slot] = hex.toLowerCase()
    style({ colors })
    close()
  }
  const [paper, ink, primary] = kit.colors
  const ratio = contrast(ink, paper)
  const changedColor = ratio < 4.5 || contrast(primary, paper) < 4.5
  const title = {
    sample: t('示例风格', 'Sample'),
    personal: t('来自审美画像', 'Your taste'),
    refs: t('来自选图', 'From images'),
    custom: t('自定义', 'Custom'),
    saved: same ? t('已保存', 'Saved') : t('未保存', 'Unsaved'),
    imported: t('已导入', 'Imported'),
  }[meta.type]
  const examples =
    dialog === 'library' && pool.length
      ? [
          ...new Map(
            [0, 1, 2, 3].map((i) => {
              const ex = proposed(i, undefined, true)
              return [ex.project.kit.name, ex]
            }),
          ).values(),
        ]
      : []
  const sceneName = sceneLabel(scene, zh)
  const count = Math.min(ids.length, primaryCount(scene, kit.composition))
  const txt = (k: keyof Caption, label: string, maxLength: number) => (
    <label className="bi-input">
      <span>
        {label}
        <small>
          {copy[k].length} / {maxLength}
        </small>
      </span>
      <input
        value={copy[k]}
        onBlur={() => {
          group.current = ''
        }}
        placeholder={t('可留空', 'Optional')}
        maxLength={maxLength}
        onChange={(e) => change({ copy: { ...copy, [k]: e.target.value } }, k)}
      />
    </label>
  )
  const conflict = store.conflict
    ? t(
        '其他页面更新了风格库。要更新原稿，请重新打开页面。',
        'The library changed elsewhere. Reload before replacing a design.',
      )
    : store.error
      ? t('无法读取风格库，请先导出工程。', 'Library unavailable. Export your project first.')
      : ''
  const pick = (selected: string[], derive: boolean) => {
    if (derive) {
      generate(selected)
      return
    }
    change({ ids: selected, focus: defaultFocus() })
    close()
  }
  const visuals = (
    <div className="bi-photos">
      {ids.map((id, i) => (
        <img key={id} alt={workTitle(byId[id], zh)} src={path(byId[id])} data-used={i < count} />
      ))}
    </div>
  )
  return (
    <main className="bi-studio">
      <div className="bi-head bi-row">
        <h1>{t('个人视觉品牌', 'Visual identity')}</h1>
        <div className="bi-row bi-actions">
          <button className="bi-line" onClick={() => overlay('library')}>
            <FolderOpen />
            {t('风格库', 'Library')}
            <span>{shelf.items.length}</span>
          </button>
          <button
            className="bi-line"
            onClick={() => overlay('save')}
            disabled={!ids.length || store.error}
          >
            <Save />
            {t('保存风格', 'Save style')}
          </button>
          <button className="bi-dark" onClick={() => overlay('export')}>
            <Download />
            {t('导出', 'Export')}
          </button>
        </div>
      </div>
      {conflict && (
        <p className="bi-warn" role="alert">
          {conflict}
        </p>
      )}
      <div className="bi-grid">
        <section className="bi-work">
          <div className="bi-row bi-identity">
            <button className="bi-row bi-name" onClick={() => overlay('explain')}>
              <b>{kit.name}</b>
              <span>{title}</span>
              <Info />
            </button>
            <div className="bi-history bi-row">
              <button title={t('撤销', 'Undo')} disabled={!past.length} onClick={undo}>
                <Undo2 />
              </button>
              <button title={t('重做', 'Redo')} disabled={!future.length} onClick={redo}>
                <Redo2 />
              </button>
            </div>
            <button className="bi-gen" onClick={() => generate()} disabled={!pool.length}>
              <RefreshCw />
              {t('换一套', 'New style')}
            </button>
          </div>
          <div className="bi-stage">
            {ready ? (
              <button
                className="bi-large"
                onClick={() => overlay('preview')}
                aria-label={t('放大预览', 'Enlarge preview')}
              >
                <BrandCanvas {...{ project, scene, zh, images }} limit={1760} />
                <i>
                  <Maximize2 />
                </i>
              </button>
            ) : failed ? (
              <button className="bi-line" onClick={retry}>
                {t('重新加载图片', 'Reload images')}
              </button>
            ) : (
              <span>
                {ids.length
                  ? t('正在排版…', 'Composing…')
                  : t(
                      '没有可用的作品，请调整图库设置。',
                      'No works available. Review gallery filters.',
                    )}
              </span>
            )}
          </div>
          <div className="bi-row bi-byline">
            <span>
              {sceneName} · {dimensions[scene].join(' × ')} px
            </span>
            <button onClick={() => overlay('picker')} disabled={!pool.length}>
              <ImagePlus />
              {t('更换选图', 'Change images')}
            </button>
          </div>
          <div className="bi-scenes">
            {scenes.map((s) => (
              <button key={s} onClick={() => switchScene(s)} aria-pressed={s === scene}>
                <div className="bi-thumb">
                  <BrandCanvas {...{ project, scene: s, zh, images }} limit={400} />
                  {s === scene && (
                    <i>
                      <Check />
                    </i>
                  )}
                </div>
                <span>{sceneLabel(s, zh)}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="bi-edit">
          <div className="bi-tabs">
            {tabs.map((v, i) => {
              const Icon = [SwatchBook, Type, Crop][i]
              return (
                <button key={i} aria-pressed={panel === i} onClick={() => tab(i)}>
                  <Icon />
                  {v[l]}
                </button>
              )
            })}
          </div>
          {panel === 0 && (
            <div className="bi-pane">
              <div className="bi-row bi-lineup">
                <h3>{t('品牌配色', 'Brand colors')}</h3>
                <button
                  className="bi-link"
                  disabled={!ids.length}
                  onClick={() => {
                    const r = suggestKit({
                      pool,
                      zh,
                      positive,
                      target,
                      round: 0,
                      reference: ids.slice(0, count),
                    })
                    style({ colors: r.kit.colors })
                  }}
                >
                  <Paintbrush />
                  {t('从画面提色', 'Sample colors')}
                </button>
              </div>
              <div className="bi-colors">
                {kit.colors.map((c, i) => (
                  <button
                    key={i}
                    title={roles[i][l] + ' ' + c}
                    aria-label={t('编辑', 'Edit ') + roles[i][l]}
                    onClick={() => {
                      edit(i)
                      code(c)
                      overlay('color')
                    }}
                  >
                    <i style={{ background: c }} />
                    <span>{roles[i][l]}</span>
                    <small>{c.toUpperCase()}</small>
                  </button>
                ))}
              </div>
              <div className="bi-readable" data-warn={changedColor}>
                <Check />
                {changedColor
                  ? t('已为低对比文字自动调整显示色', 'Adjusted low-contrast text for legibility')
                  : t('正文对比度 ', 'Text contrast ') + ratio.toFixed(1) + '∶1'}
              </div>
              <h3>{t('字体搭配', 'Typography')}</h3>
              <div className="bi-options bi-faces">
                {faces.map((face, i) => (
                  <button
                    key={face}
                    aria-pressed={kit.face === face}
                    onClick={() => style({ face })}
                  >
                    <span style={{ fontFamily: titleFont({ ...kit, face }) }}>
                      Aa
                      <span
                        style={{
                          fontFamily: face === 'book' ? titleFont({ ...kit, face }) : 'sans-serif',
                        }}
                      >
                        {zh ? '文' : 'Bb'}
                      </span>
                    </span>
                    {faceLabels[i][l]}
                  </button>
                ))}
              </div>
              <h3>{t('构图', 'Composition')}</h3>
              <div className="bi-options">
                {compositions.map((composition, i) => {
                  const Icon = layouts[i]
                  return (
                    <button
                      key={composition}
                      onClick={() => style({ composition })}
                      aria-pressed={composition === kit.composition}
                    >
                      <Icon />
                      {layoutLabels[i][l]}
                    </button>
                  )
                })}
              </div>
              <div className="bi-row bi-dual">
                <div>
                  <h3>{t('留白', 'Spacing')}</h3>
                  <div className="bi-options">
                    {spaces.map((space, i) => (
                      <button
                        key={space}
                        onClick={() => style({ space })}
                        aria-pressed={space === kit.space}
                      >
                        {spacings[i][l]}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <h3>{t('对齐', 'Alignment')}</h3>
                  <div className="bi-options">
                    {(['left', 'center'] as const).map((align, i) => {
                      const Icon = i ? AlignCenter : AlignLeft
                      return (
                        <button
                          key={align}
                          aria-label={i ? t('居中', 'Center') : t('左对齐', 'Left')}
                          onClick={() => style({ align })}
                          aria-pressed={align === kit.align}
                        >
                          <Icon />
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
          {panel === 1 && (
            <div className="bi-pane">
              <div className="bi-row bi-lineup">
                <h3>{t('作品选图', 'Images')}</h3>
                <button className="bi-link" onClick={() => overlay('picker')}>
                  <ImagePlus />
                  {t('更换选图', 'Change images')}
                </button>
              </div>
              {visuals}
              <p>
                {t(
                  '第一张是主图，当前构图显示前 ' + count + ' 张。',
                  'The first image leads. This layout uses ' + count + '.',
                )}
              </p>
              {txt('title', t('标题', 'Title'), 48)}
              {txt('subtitle', t('副标题', 'Subtitle'), 80)}
              {txt('author', t('署名', 'Byline'), 32)}
              <p>
                {t(
                  '图文同步应用到四种画幅。清空所有文字，可制作纯图片版。',
                  'All four sizes share this content. Clear all fields for an image-only design.',
                )}
              </p>
            </div>
          )}
          {panel === 2 && (
            <div className="bi-pane">
              <div className="bi-row bi-lineup">
                <h3>{sceneName}</h3>
                <button className="bi-link" onClick={() => crop(center)}>
                  <RotateCcw />
                  {t('重置裁切', 'Reset crop')}
                </button>
              </div>
              {ids.length > 0 && (
                <div className="bi-row bi-origin">
                  <img src={path(byId[ids[0]])} alt="" />
                  <div>
                    <strong>{workTitle(byId[ids[0]], zh)}</strong>
                    <small>{t('当前主图', 'Main image')}</small>
                  </div>
                </div>
              )}
              {(['zoom', 'x', 'y'] as const).map((k, i) => (
                <label key={k} className="bi-slider">
                  <span>
                    {
                      [
                        t('主图缩放', 'Zoom'),
                        t('水平焦点', 'Horizontal focus'),
                        t('垂直焦点', 'Vertical focus'),
                      ][i]
                    }
                    <b>{Math.round(focus[scene][k] * (i === 0 ? 100 : 1))}%</b>
                  </span>
                  <input
                    type="range"
                    min={i === 0 ? 1 : 0}
                    max={i === 0 ? 2.5 : 100}
                    step={i === 0 ? 0.01 : 1}
                    value={focus[scene][k]}
                    onChange={(e) => crop({ [k]: +e.target.value }, k)}
                    onPointerUp={() => {
                      group.current = ''
                    }}
                  />
                </label>
              ))}
              <p>
                {t(
                  '每种画幅单独保存主图裁切。左右或上下没有多余画面时，可先放大再移动焦点。',
                  'Each size has its own crop. Zoom in to reveal more room to move the focal point.',
                )}
              </p>
              <button
                className="bi-line bi-wide"
                onClick={() =>
                  change({
                    focus: Object.fromEntries(
                      scenes.map((k) => [k, { ...focus[scene] }]),
                    ) as Project['focus'],
                  })
                }
              >
                <Layers />
                {t('复制裁切到全部画幅', 'Copy crop to all sizes')}
              </button>
            </div>
          )}
          <div className="bi-end">
            <button className="bi-dark bi-wide" onClick={() => overlay('guide')} disabled={!ready}>
              <BookOpen />
              {t('查看视觉风格指南', 'View style guide')}
            </button>
            <button className="bi-link" onClick={() => toCanvas(project)} disabled={!ready}>
              <PanelsTopLeft />
              {t('在灵感工作台新建画布', 'Create a studio canvas')}
            </button>
          </div>
        </section>
      </div>
      {(dialog === 'export' || dialog === 'preview' || dialog === 'guide') && (
        <OutputDialog mode={dialog} {...{ zh, images, project, close }} />
      )}
      {dialog === 'picker' && <BrandPicker {...{ zh, pool, ids, close }} apply={pick} />}
      {dialog === 'explain' && (
        <Dialog name="bi-modal bi-about" title={t('品牌风格', 'Identity')} close={close}>
          <h2>{kit.name}</h2>
          <Chip kit={kit} />
          {meta.reasons ? (
            <>
              {meta.keywords && <b>{meta.keywords.join(' · ')}</b>}
              {meta.reasons.map((r, i) => (
                <p key={i}>{r}</p>
              ))}
            </>
          ) : (
            <p>
              {faceLabels[faces.indexOf(kit.face)][l]} ·{' '}
              {layoutLabels[compositions.indexOf(kit.composition)][l]} · {t('留白 ', 'Spacing ')}
              {margin(kit)}%
            </p>
          )}
          <p>
            {t(
              '调整一次配色、字体或构图，四个场景同步更新。每个场景都可以单独裁切。',
              'Changes to colors, fonts and composition update all four designs. Crop each size independently.',
            )}
          </p>
          <button className="bi-dark bi-wide" disabled={!ready} onClick={() => overlay('guide')}>
            {t('查看视觉风格指南', 'View style guide')}
          </button>
        </Dialog>
      )}
      {dialog === 'color' && (
        <Dialog name="bi-modal bi-color" title={roles[slot][l]} close={close}>
          <h2>{roles[slot][l]}</h2>
          <div className="bi-row">
            <input
              aria-label={t('选择颜色', 'Choose color')}
              type="color"
              value={validColor(hex) ? hex : kit.colors[slot]}
              onChange={(e) => code(e.target.value)}
            />
            <input
              className="bi-hex"
              aria-label="HEX"
              maxLength={7}
              value={hex}
              onChange={(e) => code(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setColor()
              }}
            />
          </div>
          <p>
            {validColor(hex)
              ? t('新色值会同步应用到四种画幅。', 'Updates all four designs.')
              : t('请输入 # 开头的六位色值。', 'Enter a six-digit hex color starting with #.')}
          </p>
          <button className="bi-dark bi-wide" disabled={!validColor(hex)} onClick={setColor}>
            {t('应用颜色', 'Apply color')}
          </button>
        </Dialog>
      )}
      {dialog === 'save' && (
        <Dialog name="bi-modal bi-save" title={t('保存风格', 'Save style')} close={close}>
          <h2>{t('保存风格', 'Save style')}</h2>
          <Chip kit={kit} />
          <label className="bi-input">
            <span>{t('风格名称', 'Style name')}</span>
            <input maxLength={40} value={name} onChange={(e) => write(e.target.value)} />
          </label>
          <p>
            {t(
              '在当前浏览器保留配色、排版、选图、文字与四种裁切。可导出 JSON 备份，也能只套用风格。',
              'Stores style, text, images and crops in this browser. Export JSON for a backup or apply the style separately.',
            )}
          </p>
          {(error || conflict) && <p role="alert">{error || conflict}</p>}
          <div className="bi-row">
            {match && (
              <button
                className="bi-line"
                disabled={!!conflict || !name.trim() || (same && name.trim() === kit.name)}
                onClick={() => save(true)}
              >
                {t('更新原稿', 'Update original')}
              </button>
            )}
            <button
              className="bi-dark"
              disabled={!name.trim() || store.error}
              onClick={() => save(false)}
            >
              {match ? t('另存为新风格', 'Save a copy') : t('保存到风格库', 'Save to library')}
            </button>
          </div>
        </Dialog>
      )}
      {dialog === 'library' && (
        <Dialog name="bi-modal bi-library" title={t('我的风格库', 'Style library')} close={close}>
          <h2>
            {t('我的风格库', 'Style library')} · {shelf.items.length} / {kitLimit}
          </h2>
          <div className="bi-row bi-lib-intro">
            <p>
              {t(
                '仅保存在此浏览器。应用风格会保留当前图文。',
                'Stored in this browser. Apply style keeps the current content.',
              )}
            </p>
            <input
              ref={upload}
              type="file"
              hidden
              accept=".json,application/json"
              onChange={(e) => {
                load(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <button className="bi-line" onClick={() => upload.current?.click()}>
              <FileUp />
              {t('导入工程', 'Import JSON')}
            </button>
          </div>
          {(error || conflict) && <p role="alert">{error || conflict}</p>}
          {examples.length > 0 && (
            <div className="bi-samples">
              <div className="bi-row bi-lineup">
                <strong>{t('精选示例', 'Sample styles')}</strong>
                {!!target && (
                  <button
                    className="bi-link"
                    onClick={() => {
                      push(proposed(0))
                      close()
                      tab(0)
                    }}
                  >
                    <RefreshCw />
                    {t('根据画像生成', 'Use my taste')}
                  </button>
                )}
              </div>
              <div>
                {examples.map((ex, i) => (
                  <button
                    key={ex.project.kit.name}
                    onClick={() => {
                      push(ex)
                      move(i)
                      tab(0)
                      close()
                    }}
                  >
                    <img src={path(byId[ex.project.ids[0]])} alt="" />
                    <Chip kit={ex.project.kit} />
                    {ex.project.kit.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!shelf.items.length && (
            <div className="bi-empty">
              <GalleryVerticalEnd />
              <p>
                {t(
                  '还没有保存的风格。可以保存当前设计，或导入之前导出的品牌工程。',
                  'Save this design or import an existing brand project.',
                )}
              </p>
              <button
                className="bi-dark"
                disabled={!ids.length || store.error}
                onClick={() => overlay('save')}
              >
                {t('保存当前风格', 'Save this style')}
              </button>
            </div>
          )}
          {shelf.items.map((row) => (
            <article key={row.id} className="bi-lib-item">
              <div className="bi-row">
                <Chip kit={row.project.kit} />
                <strong>{row.project.kit.name}</strong>
                <button
                  className="bi-icon"
                  onClick={() => remove(row.id)}
                  aria-label={t('删除 ', 'Delete ') + row.project.kit.name}
                >
                  <Trash2 />
                </button>
              </div>
              {askDelete === row.id ? (
                <div className="bi-row">
                  <p>{t('删除后无法恢复。', 'This cannot be undone.')}</p>
                  <button className="bi-line" onClick={() => confirmDelete('')}>
                    {t('取消', 'Cancel')}
                  </button>
                  <button className="bi-dark" onClick={() => remove(row.id)}>
                    {t('确认删除', 'Confirm delete')}
                  </button>
                </div>
              ) : (
                <div className="bi-row">
                  <small>
                    {accessible(row.project)
                      ? faceLabels[faces.indexOf(row.project.kit.face)][l] +
                        ' · ' +
                        layoutLabels[compositions.indexOf(row.project.kit.composition)][l]
                      : t('含隐藏作品', 'Contains hidden work')}
                  </small>
                  <button
                    className="bi-line"
                    disabled={!accessible(row.project)}
                    onClick={() => restore(row, false)}
                  >
                    {t('打开原稿', 'Open original')}
                  </button>
                  <button className="bi-dark" onClick={() => restore(row, true)}>
                    {t('应用风格', 'Apply style')}
                  </button>
                </div>
              )}
            </article>
          ))}
        </Dialog>
      )}
    </main>
  )
}
