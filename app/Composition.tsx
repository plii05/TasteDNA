'use client'
import { useRef, useState, useEffect, type PointerEvent as ReactPointer } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Crop,
  GripVertical,
  Image as ImageIcon,
  RotateCcw,
  Rows2,
  X,
} from 'lucide-react'
import { Dialog } from './ui'
import { byId, path, desc, workTitle } from '../lib/gallery'
import {
  folioIds,
  layoutKeys,
  type Folio,
  type SavedFolio,
  type CollectionIndex,
} from '../lib/folio'
import {
  frameOf,
  frameStyle,
  changeFocus,
  revisionDraft,
  moveChapter,
  placePhoto,
  type Slot,
} from '../lib/composition'
import { folioPaper, folioRatios } from '../lib/folioPrint'
import './composition.css'

type Text = (cn: string, en: string) => string
const words =
  (zh: boolean): Text =>
  (cn, en) =>
    zh ? cn : en
type Props = { zh: boolean; value: Folio; update: (next: Partial<Folio>) => void }
export function Cover({ zh, value: v, update, edit }: { edit: (id: string) => void } & Props) {
  const t = words(zh),
    ids = folioIds(v),
    lead = v.cover ?? ids[0],
    paper = folioPaper[v.paper],
    style = v.coverStyle ?? 'inset'
  const [picking, pick] = useState(false)
  if (!lead) return null
  return (
    <div className="cmp-cover">
      <div className="cmp-header">
        <b>{t('封面设计', 'Cover')}</b>
        <button className="textBtn" onClick={() => pick(true)}>
          <ImageIcon />
          {t('更换封面', 'Change cover')}
        </button>
      </div>
      <button
        className={'cmp-mini cmp-' + style}
        onClick={() => edit(lead)}
        aria-label={t('调整封面裁切', 'Adjust cover crop')}
        style={{ background: paper.paper, color: paper.ink }}
      >
        <span className="cmp-picture">
          <img
            style={frameStyle(frameOf(v, lead))}
            alt={desc(byId[lead], zh)}
            src={path(byId[lead])}
          />
        </span>
        <span className="cmp-lines">
          <strong>{v.title.trim() || t('无题', 'Untitled')}</strong>
          {v.name && <small>{v.name}</small>}
        </span>
        <span className="cmp-hint">
          <Crop />
          {t('裁切', 'Crop')}
        </span>
      </button>
      <div className="cmp-modes">
        {(
          [
            ['inset', t('留白', 'Inset')],
            ['bleed', t('满版', 'Full bleed')],
            ['type', t('大标题', 'Headline')],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={style === key}
            onClick={() => update({ coverStyle: key })}
          >
            {label}
          </button>
        ))}
      </div>
      {picking && (
        <Dialog
          name="cmp-dialog cmp-choose"
          title={t('更换封面', 'Change cover')}
          close={() => pick(false)}
        >
          <h2>{t('更换封面', 'Change cover')}</h2>
          <p className="pf-note">
            {t(
              '从已选作品中挑选，章节顺序会保持不变。',
              'Pick any work without changing chapter order.',
            )}
          </p>
          <div className="cmp-picker">
            {ids.map((id, i) => (
              <button
                key={id}
                aria-pressed={lead === id}
                aria-label={i + 1 + ' · ' + desc(byId[id], zh)}
                onClick={() => {
                  update({ cover: id })
                  pick(false)
                }}
              >
                <img src={path(byId[id])} style={frameStyle(frameOf(v, id))} alt="" />
                {lead === id && <Check />}
              </button>
            ))}
          </div>
          <button
            className="outline"
            onClick={() => {
              update({ cover: undefined })
              pick(false)
            }}
          >
            {t('自动使用首张', 'Follow first work')}
          </button>
        </Dialog>
      )}
    </div>
  )
}

export function CropDialog({
  zh,
  value: v,
  update,
  id,
  close,
  startCover,
}: { id: string; close: () => void; startCover: boolean } & Props) {
  const t = words(zh),
    art = byId[id],
    ids = folioIds(v)
  const [frame, set] = useState(() => frameOf(v, id))
  const [cover, pin] = useState((v.cover ?? ids[0]) === id)
  const [view, select] = useState(startCover ? 'cover' : 'chapter')
  const active = cover && (view === 'cover' || ids.length === 1)
  const ratios = folioRatios({ ...v, frames: { ...v.frames, [id]: frame } }, id)
  const ratio = active ? ratios.cover : ratios.chapter
  const drag = useRef<
    { x: number; y: number; frame: typeof frame; ox: number; oy: number } | undefined
  >(undefined)
  function hold(e: ReactPointer<HTMLDivElement>) {
    const el = e.currentTarget,
      img = el.querySelector('img')!
    if (e.button !== 0 || !img.naturalWidth || !e.isPrimary) return
    el.setPointerCapture(e.pointerId)
    const factor =
      (Math.max(el.clientWidth / img.naturalWidth, el.clientHeight / img.naturalHeight) *
        frame.zoom) /
      100
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      frame,
      ox: img.naturalWidth * factor - el.clientWidth,
      oy: img.naturalHeight * factor - el.clientHeight,
    }
  }
  const heading = t('裁切与排版', 'Crop & layout')
  function apply() {
    const frames = { ...v.frames, [id]: frame }
    const original = frameOf({ ...v, frames: undefined }, id)
    if (JSON.stringify(original) === JSON.stringify(frame)) delete frames[id]
    const current = v.cover ?? ids[0]
    update({
      frames,
      cover: cover
        ? current === id
          ? v.cover
          : id
        : current === id
          ? ids.find((key) => key !== id)
          : v.cover,
    })
    close()
  }
  return (
    <Dialog name="cmp-dialog cmp-focus" title={heading} close={close}>
      <h2>{heading}</h2>
      <div className="cmp-split">
        <div>
          <div className="cmp-board">
            <div
              className="cmp-focus-img"
              style={{ aspectRatio: ratio, width: 'min(100%, ' + ratio * 43 + 'dvh)' }}
              onPointerDown={hold}
              onPointerMove={(e) => {
                const d = drag.current
                if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return
                set(changeFocus(d.frame, e.clientX - d.x, e.clientY - d.y, d.ox, d.oy))
              }}
              onLostPointerCapture={() => {
                drag.current = undefined
              }}
            >
              <img
                src={path(art)}
                style={frameStyle(frame)}
                draggable={false}
                alt={desc(art, zh)}
              />
            </div>
          </div>
          {cover && ids.length > 1 && (
            <div className="cmp-modes">
              <button aria-pressed={!active} onClick={() => select('chapter')}>
                {t('章节取景', 'Chapter crop')}
              </button>
              <button aria-pressed={active} onClick={() => select('cover')}>
                {t('封面取景', 'Cover crop')}
              </button>
            </div>
          )}
          <p className="pf-note">
            {t(
              '拖动图片调整构图。封面与内页共用焦点和缩放。',
              'Drag to reframe. Cover and chapter share focus and zoom.',
            )}
          </p>
        </div>
        <div className="cmp-bars">
          {(
            [
              ['zoom', t('缩放', 'Zoom')],
              ['x', t('水平焦点', 'Horizontal focus')],
              ['y', t('垂直焦点', 'Vertical focus')],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              <span>
                {label}
                <output>{frame[key]}%</output>
              </span>
              <input
                type="range"
                aria-label={label}
                min={key === 'zoom' ? 100 : 0}
                max={key === 'zoom' ? 250 : 100}
                value={frame[key]}
                onChange={(e) => set({ ...frame, [key]: +e.target.value })}
              />
            </label>
          ))}
          {ids.length > 1 && (
            <>
              <label className="cmp-tick">
                <input
                  type="checkbox"
                  checked={frame.span === 2}
                  onChange={(e) => {
                    set({ ...frame, span: e.target.checked ? 2 : 1 })
                    select('chapter')
                  }}
                />
                {t('本图独占一行', 'Full row')}
              </label>
              <label className="cmp-tick">
                <input
                  type="checkbox"
                  checked={cover}
                  onChange={(e) => {
                    pin(e.target.checked)
                    select(e.target.checked ? 'cover' : 'chapter')
                  }}
                />
                {t('设为封面', 'Use as cover')}
              </label>
            </>
          )}
          <div className="pf-end">
            <button
              className="textBtn"
              onClick={() => set(frameOf({ ...v, frames: undefined }, id))}
            >
              <RotateCcw />
              {t('重置', 'Reset')}
            </button>
            <button className="primary" onClick={apply}>
              <Check />
              {t('应用', 'Apply')}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}

type Grab = Slot & { kind: 'photo' | 'chapter' }
export function useArrange({ value: v, update, zh }: Props) {
  const t = words(zh)
  const [mark, highlight] = useState<Grab>()
  const [dragging, grab] = useState<Grab>()
  const [notice, note] = useState('')
  const section = v.sections
  const ghost = useRef<HTMLDivElement>(null)
  const cleanup = useRef<() => void>(null)
  const skip = useRef(false)
  function move(from: Slot, to: Slot) {
    const next = placePhoto(section, from, to)
    if (next === section) return
    update({ sections: next })
    note(
      from.section !== to.section && section[to.section].ids.length === 6
        ? t('目标章节已满，已交换两张作品', 'Chapter full. Works exchanged.')
        : t('已调整选图顺序', 'Selection reordered'),
    )
  }
  function hold(e: ReactPointer<HTMLElement>, from: Grab) {
    if (e.button !== 0 || !e.isPrimary) return
    if (
      e.pointerType === 'touch' &&
      from.kind === 'photo' &&
      !(e.target as Element).closest('.cmp-grabber')
    )
      return
    skip.current = false
    const node = e.currentTarget,
      pid = e.pointerId
    const start = { x: e.clientX, y: e.clientY }
    let x = start.x,
      y = start.y,
      didMove = false,
      target: Grab | undefined,
      raf = 0
    function track() {
      const hit = document.elementFromPoint(x, y)
      const tile = hit?.closest<HTMLElement>(
        from.kind === 'chapter' ? '[data-chapter]' : '[data-slot]',
      )
      const chapter = tile?.closest<HTMLElement>('[data-chapter]')
      const next = chapter
        ? {
            section: Number(chapter.dataset.chapter),
            position: Number(tile?.dataset.slot ?? 0),
            kind: from.kind,
          }
        : undefined
      if (target?.section !== next?.section || target?.position !== next?.position) {
        target = next
        highlight(target)
      }
      if (ghost.current)
        ghost.current.style.transform = 'translate3d(' + (x + 10) + 'px,' + (y + 12) + 'px,0)'
    }
    function scroll() {
      const d = y < 112 ? -13 : y > window.innerHeight - 70 ? 13 : 0
      if (d) {
        window.scrollBy(0, d)
        track()
      }
      raf = requestAnimationFrame(scroll)
    }
    function travel(ev: PointerEvent) {
      if (ev.pointerId !== pid) return
      x = ev.clientX
      y = ev.clientY
      if (!didMove) {
        if (Math.hypot(x - start.x, y - start.y) < 6) return
        didMove = true
        grab(from)
        node.setPointerCapture(pid)
        raf = requestAnimationFrame(scroll)
      }
      track()
    }
    function end() {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', travel)
      window.removeEventListener('pointerup', drop)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', end)
      window.removeEventListener('keydown', escape)
      cleanup.current = null
      if (didMove) {
        skip.current = true
        window.setTimeout(() => {
          skip.current = false
        }, 0)
      }
      grab(undefined)
      highlight(undefined)
    }
    function escape(ev: KeyboardEvent) {
      if (ev.key === 'Escape') end()
    }
    function drop(ev: PointerEvent) {
      if (ev.pointerId !== pid) return
      x = ev.clientX
      y = ev.clientY
      if (didMove) track()
      end()
      if (!didMove || !target) return
      if (from.kind === 'chapter') {
        if (from.section !== target.section)
          update({ sections: moveChapter(section, from.section, target.section) })
      } else move(from, target)
    }
    cleanup.current?.()
    cleanup.current = end
    window.addEventListener('pointermove', travel)
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', end)
    window.addEventListener('keydown', escape)
    window.addEventListener('blur', end)
  }
  useEffect(() => () => cleanup.current?.(), [])
  const photo = dragging?.kind === 'photo' && section[dragging.section]?.ids[dragging.position]
  return {
    hold,
    mark,
    skip,
    move,
    dragging,
    overlay: (
      <>
        <span className="cmp-live" role="status">
          {notice}
        </span>
        <div className="cmp-ghost" ref={ghost} hidden={!dragging}>
          {photo ? (
            <img alt="" src={path(byId[photo])} />
          ) : (
            dragging && section[dragging.section]?.title
          )}
        </div>
      </>
    ),
  }
}
export function Plates({
  value: v,
  zh,
  update,
  arrange,
  i,
  edit,
  choose,
}: {
  i: number
  edit: (id: string) => void
  choose: () => void
  arrange: ReturnType<typeof useArrange>
} & Props) {
  const ids = v.sections[i].ids,
    t = words(zh),
    cover = v.cover ?? folioIds(v)[0],
    { hold, mark, skip, move } = arrange
  const target = (j: number) => mark?.kind === 'photo' && mark.section === i && mark.position === j
  const remove = (id: string) =>
    update({ sections: v.sections.map((s) => ({ ...s, ids: s.ids.filter((key) => key !== id) })) })
  return (
    <div className="cmp-plates">
      {ids.map((id, j) => {
        const slot = { section: i, position: j },
          a = byId[id],
          frame = frameOf(v, id),
          title = workTitle(a, zh)
        return (
          <div key={id} data-slot={j} data-hover={target(j)}>
            <button
              className="cmp-thumb"
              aria-label={t('裁切与排版', 'Crop & layout') + ' ' + (j + 1) + ' · ' + title}
              onClick={() => {
                if (!skip.current) edit(id)
              }}
              onPointerDown={(e) => hold(e, { ...slot, kind: 'photo' })}
            >
              <img src={path(a)} style={frameStyle(frame)} alt={desc(a, zh)} draggable={false} />
              <span className="cmp-grabber">
                <GripVertical />
              </span>
              {id === cover && <span className="cmp-tag">{t('封面', 'Cover')}</span>}
              {frame.span === 2 && (
                <span className="cmp-wide">
                  <Rows2 />
                </span>
              )}
            </button>
            <div className="cmp-controls">
              <button
                aria-label={t('前移 ', 'Move earlier ') + title}
                disabled={j === 0}
                onClick={() => move(slot, { section: i, position: j - 1 })}
              >
                <ArrowLeft />
              </button>
              <button
                aria-label={t('后移 ', 'Move later ') + title}
                disabled={j === ids.length - 1}
                onClick={() => move(slot, { section: i, position: j + 1 })}
              >
                <ArrowRight />
              </button>
              <button
                aria-label={t('裁切 ', 'Crop ') + title}
                title={t('裁切与排版', 'Crop & layout')}
                onClick={() => edit(id)}
              >
                <Crop />
              </button>
              <button aria-label={t('移除 ', 'Remove ') + title} onClick={() => remove(id)}>
                <X />
              </button>
            </div>
          </div>
        )
      })}
      {ids.length < 6 && (
        <button
          className="cmp-empty"
          data-slot={ids.length}
          data-hover={target(ids.length)}
          onClick={choose}
        >
          <ImageIcon />
          {t('添加图片', 'Add photos')}
        </button>
      )}
    </div>
  )
}
export function Versions({
  saved,
  zh,
  index,
  dirty,
  close,
  restore,
}: {
  saved: SavedFolio
  zh: boolean
  index: CollectionIndex
  dirty?: boolean
  close: () => void
  restore: (draft: NonNullable<ReturnType<typeof revisionDraft>>) => void
}) {
  const t = words(zh)
  const [chosen, choose] = useState(0)
  const rows = saved.versions ?? []
  const draft = revisionDraft(saved, chosen, index.visible)
  const title = t('历史版本', 'Version history')
  return (
    <Dialog title={title} name="cmp-dialog cmp-history" close={close}>
      <h2>{title}</h2>
      <p className="pf-note">
        {t(
          '保留最近 8 个旧版本。先载入编辑器，保存后才会替换当前版本。',
          'Up to 8 previous versions. Loading opens a draft. Save to replace the current version.',
        )}
      </p>
      {rows.length ? (
        <>
          <div className="cmp-versions">
            <div className="cmp-list">
              {rows.map(({ at, value }, i) => (
                <button key={i} onClick={() => choose(i)} aria-pressed={chosen === i}>
                  <b>{value.title}</b>
                  <span>
                    {at
                      ? new Date(at).toLocaleString(zh ? 'zh-CN' : 'en', {
                          dateStyle: 'medium',
                          timeStyle: 'medium',
                        })
                      : t('旧版存档', 'Earlier edition')}
                  </span>
                </button>
              ))}
            </div>
            {draft ? (
              <div className="cmp-sheet">
                <h3>{draft.value.title}</h3>
                <p className="cmp-formats">
                  {
                    (zh
                      ? ['叙事', '方格', '胶片', '海报', '对页', '拼贴']
                      : ['Story', 'Grid', 'Film', 'Poster', 'Spread', 'Mosaic'])[
                      layoutKeys.indexOf(draft.value.layout)
                    ]
                  }{' '}
                  ·{' '}
                  {
                    {
                      inset: t('留白', 'Inset'),
                      bleed: t('满版', 'Full bleed'),
                      type: t('大标题', 'Headline'),
                    }[draft.value.coverStyle ?? 'inset']
                  }{' '}
                  ·{' '}
                  {
                    { white: t('白纸', 'White'), sand: t('暖沙', 'Sand'), ink: t('墨黑', 'Ink') }[
                      draft.value.paper
                    ]
                  }
                </p>
                <p>
                  {draft.signed ? t('包含署名或简介', 'Contains credits') : t('匿名', 'Anonymous')}{' '}
                  · {folioIds(draft.value).length}
                  {t(' 张', ' works')}
                </p>
                {draft.value.sections.map((s, i) => (
                  <div key={i}>
                    <b>{s.title}</b>
                    <div className="cmp-strip">
                      {s.ids.map((id) => (
                        <span key={id}>
                          <img
                            src={path(byId[id])}
                            alt={desc(byId[id], zh)}
                            style={frameStyle(frameOf(draft.value, id))}
                          />
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p>
                {t(
                  '这份旧稿含已隐藏的作品，当前无法载入。',
                  'This version contains filtered works and cannot be loaded.',
                )}
              </p>
            )}
          </div>
          {dirty && (
            <p className="pf-note">
              {t('载入将替换尚未保存的修改。', 'Loading replaces your unsaved changes.')}
            </p>
          )}
          <div className="pf-end">
            <button className="outline" onClick={close}>
              {t('取消', 'Cancel')}
            </button>
            <button className="primary" disabled={!draft} onClick={() => draft && restore(draft)}>
              <RotateCcw />
              {t('载入此版本', 'Load version')}
            </button>
          </div>
        </>
      ) : (
        <p>
          {t(
            '首次保存修改后，上一版会出现在这里。',
            'Previous versions appear after you save a change.',
          )}
        </p>
      )}
    </Dialog>
  )
}
