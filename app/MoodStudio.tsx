'use client'
import { useMemo, useEffect, useState, useRef } from 'react'
import {
  FolderOpen,
  History,
  ArrowUpRight,
  Sparkles,
  Check,
  ImageDown,
  Undo2,
  Redo2,
  Maximize,
  Type,
  PanelsTopLeft,
  Pencil,
  Images,
  SlidersHorizontal,
} from 'lucide-react'
import { byId, studioPool, extension } from '../lib/studioGallery'
import { moodStyle, contrastInk } from '../lib/moodStyle'
import { useImages } from './useMoodImages'
import MoodDesigner from './MoodDesigner'
import VariantLab from './VariantLab'
import type { Art } from '../lib/engine'
import { clippedNotes } from '../lib/moodRender'
import {
  newId,
  idsOf,
  reflow,
  newPicture,
  newNote,
  strip,
  notes,
  withLayer,
  type Seed,
  type Project,
  versionLimit,
} from '../lib/moodProject'
import { size, type Mood, type Layer } from '../lib/moodTypes'
import type { Board } from './Boards'
import { useMoodShelf } from './useMoodShelf'
import MoodStage from './MoodStage'
import MoodInspector from './MoodInspector'
import MoodAssets from './MoodAssets'
import MoodExport from './MoodExport'
import MoodFiles from './MoodFiles'
import { Dialog } from './ui'
import './moodStudio.css'

export default function MoodStudio({
  zh,
  boards,
  seed,
  hidden,
  muted,
  saveSet,
  toast,
  designing,
  comparing,
  brand,
  center,
  visit,
  target,
  positive,
}: {
  designing: boolean
  brand?: (ids: string[]) => void
  center?: (key: string) => void
  comparing: boolean
  visit: (page: 'designer' | 'moodboard' | 'variants') => void
  target?: number[]
  positive: Art[]
  zh: boolean
  boards: Board[]
  seed?: Seed
  hidden: string[]
  muted: string[]
  saveSet: (ids: string[], name: string) => void
  toast: (s: string) => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [editStart, startFromCanvas] = useState(false)
  const [tryCanvas, setTryCanvas] = useState(false)
  useEffect(() => {
    if (!comparing) setTryCanvas(false)
  }, [comparing])
  const pool = useMemo(() => studioPool(hidden, muted), [hidden.join(','), muted.join(',')])
  const {
    current,
    list,
    doc,
    open,
    forget,
    saveVersion,
    adopt,
    problem,
    filtered,
    commit,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useMoodShelf(seed, pool, zh)
  const ids = idsOf(doc)
  const fingerprint = [...ids].sort().join(',')
  const { images, failed, retry } = useImages(fingerprint)
  const autoLook = useMemo(
    () =>
      moodStyle(
        ids.map((id) => byId[id]),
        pool,
        zh,
      ),
    [fingerprint, pool, zh],
  )
  const look = doc.swatches ? { ...autoLook, colors: doc.swatches } : autoLook
  const clipped = useMemo(() => {
    const ctx = images ? document.createElement('canvas').getContext('2d') : null
    return ctx ? clippedNotes(ctx, doc) : []
  }, [doc, images])
  const [selected, mark] = useState(''),
    [tab, setTab] = useState('style'),
    [panel, show] = useState('tools'),
    [replacing, replace] = useState(false),
    [modal, dialog] = useState('')
  const editPanel = useRef<HTMLDivElement>(null)
  const versionButton = useRef<HTMLButtonElement>(null)
  const item = doc.layers.find((l) => l.key === selected)
  const { w, h } = size(doc.paper)
  const locked = doc.layers.some((l) => l.locked)
  const close = () => {
    dialog('')
    if (modal === 'versions') requestAnimationFrame(() => versionButton.current?.focus())
  }
  function select(key: string) {
    mark(key)
    replace(false)
    setTab('style')
    show('tools')
  }
  function editText(key: string) {
    select(key)
    requestAnimationFrame(() => {
      const node = editPanel.current?.querySelector('textarea')
      node?.focus()
      node?.select()
    })
  }
  function travel(next: boolean) {
    if (next) redo()
    else undo()
    replace(false)
  }
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (
        designing ||
        comparing ||
        modal ||
        e.defaultPrevented ||
        document.querySelector('dialog[open]') ||
        (e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable]'))
      )
        return
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'z' || k === 'y') {
        e.preventDefault()
        travel(k === 'y' || e.shiftKey)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })
  const remove = () => {
    if (!item || item.locked) return
    commit({ ...doc, layers: doc.layers.filter((l) => l !== item) })
    select('')
  }
  function add(layer: Layer) {
    const count = doc.layers.length
    const pos = {
      x: Math.round((w - layer.w) / 2) + ((count % 5) - 2) * 18,
      y: Math.round((h - layer.h) / 2) + ((count % 5) - 2) * 18,
    }
    const placed =
      count === 0 && layer.kind === 'image'
        ? { ...layer, x: 40, y: 40, w: w - 80, h: h - 80 }
        : layer.kind === 'palette'
          ? { ...layer, x: w - layer.w - 40, y: h - layer.h - 40 }
          : { ...layer, ...pos }
    commit({ ...doc, layers: [...doc.layers, placed] })
    if (layer.kind === 'text') editText(layer.key)
    else if (layer.kind === 'image') select(layer.key)
  }
  const recompose = (next: Mood, key?: string) => {
    open(next, key)
    select('')
    close()
  }
  const noReflow = t('有锁定图层，解锁后可重排', 'Unlock all layers to reflow')
  const fit = () => {
    commit(reflow(doc))
    select('')
  }
  const finishVariant = (message: string) => {
    select('')
    startFromCanvas(false)
    setTryCanvas(false)
    visit('moodboard')
    toast(message)
  }
  if (comparing)
    return (
      <VariantLab
        {...{ zh, pool, target, positive, doc, problem, adopt }}
        startCanvas={tryCanvas}
        finish={finishVariant}
        exit={() => visit('moodboard')}
      />
    )
  if (designing)
    return (
      <MoodDesigner
        {...{ zh, pool, positive, target, doc, problem }}
        startEdit={editStart}
        adopt={adopt}
        finishVariant={finishVariant}
        exit={() => {
          startFromCanvas(false)
          visit('moodboard')
        }}
        accept={(next, copy) => {
          select('')
          if (copy) open(next)
          else commit(next)
          startFromCanvas(false)
          visit('moodboard')
          toast(
            copy
              ? t('已存为新画布', 'Saved as a new canvas')
              : t('已应用，可撤销', 'Applied. Undo is available.'),
          )
        }}
      />
    )
  return (
    <main className="mw-room">
      <div className="mw-top">
        <h1>{t('灵感工作台', 'Moodboard studio')}</h1>
        <div className="mw-title">
          <label title={t('修改项目名', 'Rename project')}>
            <Pencil />
            <input
              maxLength={52}
              aria-label={t('项目名', 'Project name')}
              value={doc.title}
              placeholder={t('未命名画布', 'Untitled')}
              onChange={(e) => commit({ ...doc, title: e.target.value }, 'title')}
            />
          </label>
          {!problem && (
            <small>
              <Check />
              {t('已存本机', 'Saved locally')}
            </small>
          )}
        </div>
        <div className="mw-head-actions">
          <button
            className="mw-icon"
            disabled={!canUndo}
            onClick={() => travel(false)}
            title={t('撤销', 'Undo')}
          >
            <Undo2 />
          </button>
          <button
            className="mw-icon"
            disabled={!canRedo}
            onClick={() => travel(true)}
            title={t('重做', 'Redo')}
          >
            <Redo2 />
          </button>
          <button
            className="mw-icon"
            ref={versionButton}
            title={t('保存版本', 'Save version')}
            aria-label={t('保存版本', 'Save version')}
            aria-haspopup="dialog"
            onClick={() => dialog('versions')}
          >
            <History />
          </button>
          <button
            className="mw-outline mw-assist"
            aria-label={t('设计助手', 'Design assistant')}
            title={t('设计助手', 'Design assistant')}
            onClick={() => {
              startFromCanvas(true)
              visit('designer')
            }}
          >
            <Sparkles />
            <span>{t('设计助手', 'Design assistant')}</span>
          </button>
          <button className="mw-outline" onClick={() => dialog('files')}>
            <FolderOpen />
            {t('我的画布', 'Projects')}
          </button>
          <button className="mw-primary" onClick={() => dialog('export')}>
            <ImageDown />
            {t('导出', 'Export')}
          </button>
        </div>
      </div>
      {problem && (
        <p role="alert" className="mw-alert">
          {problem === 'stale'
            ? t('另一标签页更新了草稿。', 'Another tab updated your drafts. ')
            : problem === 'invalid'
              ? t('本机草稿格式异常。', 'Unreadable saved projects. ')
              : t('本机存储不可用。', 'Local storage unavailable. ')}
          {t(
            '已暂停自动保存，请先导出项目文件再刷新。',
            'Saving paused. Export the project before refreshing.',
          )}
        </p>
      )}
      {filtered && (
        <p className="mw-hint">
          {t(
            '已跳过隐藏或屏蔽的图片，并作为新画布打开。',
            'Hidden or muted works excluded. Opened as a new draft.',
          )}
        </p>
      )}
      <div className="mw-desk" data-panel={panel}>
        <MoodAssets
          zh={zh}
          boards={boards}
          pool={pool}
          hidden={hidden}
          muted={muted}
          suggestions={look.suggestions}
          ids={ids}
          replace={!!(replacing && item?.kind === 'image' && !item.locked)}
          cancel={() => {
            replace(false)
            show('tools')
          }}
          add={(a) => {
            if (ids.includes(a.id)) return
            if (replacing && item?.kind === 'image' && !item.locked) {
              commit(withLayer(doc, { ...item, id: a.id, zoom: 1, fx: 0.5, fy: 0.5 }))
              select(item.key)
            } else if (ids.length < 12) add(newPicture(a.id, newId()))
          }}
        />
        <div className="mw-center">
          <div className="mw-bar">
            <div
              className="mw-seg"
              title={locked ? noReflow : t('切换画幅并重排', 'Resize and reflow')}
            >
              {(['landscape', 'square', 'portrait'] as const).map((p, i) => (
                <button
                  key={p}
                  disabled={locked}
                  aria-pressed={doc.paper === p}
                  onClick={() => {
                    commit(reflow(doc, doc.layout, p))
                    select('')
                  }}
                >
                  <i className={'mw-' + p} />
                  {['4:3', '1:1', '3:4'][i]}
                </button>
              ))}
            </div>
            <span />
            <button
              className="mw-link"
              title={locked ? noReflow : t('重排当前版式', 'Reflow layout')}
              disabled={locked || !doc.layers.length}
              onClick={fit}
            >
              <PanelsTopLeft />
              {t('重排', 'Reflow')}
            </button>
            <button
              className="mw-link"
              disabled={notes(doc).length >= 12}
              onClick={() =>
                add(newNote(t('双击编辑文字', 'Edit this text'), newId(), contrastInk(doc.bg)))
              }
            >
              <Type />
              {t('加文字', 'Text')}
            </button>
            <button
              className="mw-icon"
              title={t('预览', 'Preview')}
              onClick={() => dialog('preview')}
              disabled={!images}
            >
              <Maximize />
            </button>
          </div>
          <div
            className="mw-bed"
            onPointerDown={(e) => {
              if (e.currentTarget === e.target) select('')
            }}
          >
            {images ? (
              <div
                className="mw-sheet"
                style={{ aspectRatio: w + '/' + h, width: 'min(100cqw,' + (100 * w) / h + 'cqh)' }}
              >
                <MoodStage
                  doc={doc}
                  images={images}
                  colors={look.colors}
                  zh={zh}
                  select={select}
                  selected={selected}
                  editText={editText}
                  remove={remove}
                  commit={commit}
                />
                {!doc.layers.length && (
                  <button className="mw-start" onClick={() => show('assets')}>
                    <Images />
                    {t('从素材中添加第一张图', 'Add your first image')}
                  </button>
                )}
              </div>
            ) : failed ? (
              <button className="mw-outline" onClick={retry}>
                {t('载图失败，点击重试', 'Image unavailable. Retry')}
              </button>
            ) : (
              <span role="status">{t('正在准备画布…', 'Preparing canvas…')}</span>
            )}
          </div>
          <div className="mw-status">
            {clipped.length ? (
              <button className="mw-link mw-danger" onClick={() => select(clipped[0])}>
                {t('文字被截断，查看', 'Clipped text · Review')} ({clipped.length})
              </button>
            ) : (
              <span>{look.tags.join('  ·  ') || t('自由拼贴', 'Free layout')}</span>
            )}
            <small>
              {item?.locked
                ? t('已锁定', 'Locked')
                : item
                  ? Math.round(item.w) + ' × ' + Math.round(item.h)
                  : t('拖动排版 · 双击改字', 'Drag to arrange · Double-click text')}
            </small>
          </div>
        </div>
        <div className="mw-mobile mw-seg">
          <button aria-pressed={panel === 'assets'} onClick={() => show('assets')}>
            <Images />
            {t('图片素材', 'Images')}
          </button>
          <button aria-pressed={panel === 'tools'} onClick={() => show('tools')}>
            <SlidersHorizontal />
            {t('编辑与图层', 'Edit & layers')}
          </button>
        </div>
        <div className="mw-right" ref={editPanel}>
          <MoodInspector
            brand={brand && !ids.some((id) => extension(id)) ? () => brand(ids) : undefined}
            variations={() => {
              setTryCanvas(true)
              visit('variants')
            }}
            zh={zh}
            doc={doc}
            commit={commit}
            look={look}
            item={item}
            select={select}
            replace={() => {
              replace(true)
              show('assets')
            }}
            remove={remove}
            addStrip={() => add({ ...strip(), key: newId() })}
            tab={tab}
            setTab={setTab}
            clipped={clipped}
            toast={toast}
          />
        </div>
      </div>
      {modal === 'versions' ? (
        <VersionDialog
          {...{ zh, close, toast, saveVersion, center, problem }}
          project={list.find((p) => p.key === current)}
        />
      ) : modal === 'files' ? (
        <MoodFiles
          {...{ zh, doc, current, list, pool, forget, problem, close }}
          open={recompose}
          saveSet={(ids, name) => {
            close()
            saveSet(ids, name)
          }}
        />
      ) : (
        modal && (
          <MoodExport
            zh={zh}
            doc={doc}
            images={images}
            colors={look.colors}
            clipped={clipped.length}
            preview={modal === 'preview'}
            close={close}
          />
        )
      )}
    </main>
  )
}

function VersionDialog({
  zh,
  close,
  toast,
  project,
  problem,
  saveVersion,
  center,
}: {
  zh: boolean
  close: () => void
  toast: (message: string) => void
  project?: Project
  problem?: string
  saveVersion: (label: string) => boolean
  center?: (key: string) => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [name, setName] = useState('')
  const [failed, setFailed] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
  }, [])
  const title = t('保存版本', 'Save version')
  const blocked = !!problem || !project?.key
  const label = name.trim()
  const recent = project?.versions?.[0]
  return (
    <Dialog name="mw-versions" title={title} close={close}>
      <h2>{title}</h2>
      <div className="mw-version-meta">
        <span>{project?.doc.title.trim() || t('未命名画布', 'Untitled')}</span>
        <small>
          {project?.versions?.length ?? 0} / {versionLimit}
        </small>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (blocked || !label) return
          if (!saveVersion(label)) {
            setFailed(true)
            return
          }
          close()
          toast(t('版本已保存到本机', 'Version saved locally'))
        }}
      >
        <label htmlFor="mw-version-name">{t('版本名称', 'Version name')}</label>
        <input
          ref={input}
          id="mw-version-name"
          aria-describedby="mw-version-info"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setFailed(false)
          }}
          maxLength={80}
          autoComplete="off"
          placeholder={t('例如，调整配色前', 'Before adjusting colors')}
          disabled={blocked}
          required
        />
        <p id="mw-version-info">
          {t(
            `此浏览器保留最近 ${versionLimit} 个版本。若画布与上一版相同，保存会更新版本名称。`,
            `This browser keeps the last ${versionLimit} versions. Saving an unchanged canvas renames the latest version.`,
          )}
        </p>
        {recent && (
          <p className="mw-version-latest">
            {t('上一版 · ', 'Latest · ')}
            {recent.label}
          </p>
        )}
        {(blocked || failed) && (
          <p className="mw-alert" role="alert">
            {blocked
              ? t(
                  '无法访问当前草稿，请先导出工程文件再刷新。',
                  'Draft unavailable. Export your project before refreshing.',
                )
              : t(
                  '版本保存失败，请检查名称后重试。',
                  'Could not save. Check the version name and try again.',
                )}
          </p>
        )}
        <button className="mw-primary" disabled={blocked || !label} type="submit">
          <Check />
          {t('保存', 'Save')}
        </button>
      </form>
      {center && (
        <button
          className="mw-link"
          type="button"
          disabled={blocked}
          onClick={() => {
            if (blocked || !project) return
            close()
            center(project.key)
          }}
        >
          {t('查看版本与设计检查', 'Versions & review')} <ArrowUpRight />
        </button>
      )}
    </Dialog>
  )
}
