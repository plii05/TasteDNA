'use client'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BookOpen,
  Check,
  Download,
  RotateCcw,
  X,
} from 'lucide-react'
import type { Art } from '../lib/engine'
import { byId, desc, path } from '../lib/gallery'
import { boardColors, downloadPNG } from '../lib/poster'
import { Dialog } from './ui'
import {
  coverPlan,
  coverCrop,
  editText,
  loadType,
  paintCover,
  panCover,
  paperInk,
  placePhoto,
  startCover,
  type Cover,
  type Focus,
} from '../lib/coverArt'
import './coverWorkshop.css'

type Props = { zh: boolean; title: string; arts: Art[] }
type Pane = 'style' | 'photos' | 'copy'

type WorkshopProps = Props & {
  cover?: Cover
  onCover?: (cover: Cover) => void
  label?: string
  local?: boolean
}
export default function CoverWorkshop({
  zh,
  title,
  arts,
  cover,
  onCover,
  label: customLabel,
  local = true,
}: WorkshopProps) {
  const [opened, show] = useState(false)
  const seed = useMemo(
    () =>
      startCover(
        title,
        arts.map((a) => a.id),
      ),
    [title, arts],
  )
  const [temporary, update] = useState(seed)
  const draft = cover ?? temporary
  const set = onCover ?? update
  const label = customLabel ?? (zh ? '封面工坊' : 'Cover studio')
  return (
    <>
      <button className="mb-pill" aria-haspopup="dialog" onClick={() => show(true)}>
        <BookOpen />
        {label}
      </button>
      {opened && (
        <Dialog name="cw-dialog" title={label} close={() => show(false)}>
          <Editor {...{ zh, arts, title: label, draft, set, seed, local }} />
        </Dialog>
      )}
    </>
  )
}

function Editor({
  zh,
  title,
  arts,
  draft,
  set,
  seed,
  local,
}: Props & { local: boolean; draft: Cover; set: (c: Cover) => void; seed: Cover }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const c = draft
  const patch = (v: Partial<Cover>) => set({ ...c, ...v })
  const [tab, section] = useState<Pane>('style')
  const [slot, select] = useState(0)
  const [version, retry] = useState(0)
  const [error, fail] = useState(false)
  const [saving, wait] = useState(false)
  const [message, tell] = useState('')
  const [ready, markReady] = useState<Cover>()
  const [loaded, store] = useState<{ key: string; photos: HTMLImageElement[] }>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; y: number; focus: Focus; pointer: number } | null>(null)
  const key = c.ids.join(',')
  const palette = useMemo(() => boardColors(key.split(',').map((id) => byId[id])), [key])
  const { w, h, photos } = coverPlan(c),
    hero = photos[0]
  const paints = Array.from(new Set(['#f8f5ed', '#212321', '#b44431', '#344b5b', ...palette]))
  const shot = byId[c.ids[0]]
  const crop = coverCrop(shot.w, shot.h, hero, c.focus)
  const active = ready === draft && loaded?.key === key && !error
  const slotName = (i: number) =>
    [t('主图', 'Main'), t('配图一', 'Inset 1'), t('配图二', 'Inset 2')][i]
  const sample = path(shot)

  useEffect(() => {
    let stale = false
    fail(false)
    const loading = key.split(',').map(async (id) => {
      const image = new Image()
      image.src = path(byId[id])
      await image.decode()
      return image
    })
    Promise.all([loadType(), Promise.all(loading)])
      .then(([, photos]) => {
        if (!stale) store({ key, photos })
      })
      .catch(() => {
        if (!stale) fail(true)
      })
    return () => {
      stale = true
    }
  }, [key, version])

  useEffect(() => {
    tell('')
    if (!canvas.current || loaded?.key !== key) return
    const cv = canvas.current
    const timer = requestAnimationFrame(() => {
      try {
        paintCover(cv, draft, loaded.photos, palette)
        markReady(draft)
      } catch {
        fail(true)
      }
    })
    return () => cancelAnimationFrame(timer)
  }, [loaded, draft, key, palette])

  function pan(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    const r = e.currentTarget.getBoundingClientRect()
    patch({
      focus: panCover(
        shot.w,
        shot.h,
        hero,
        d.focus,
        ((e.clientX - d.x) * w) / r.width,
        ((e.clientY - d.y) * h) / r.height,
      ),
    })
  }
  function reset() {
    set(seed)
    select(0)
  }
  async function download() {
    if (!active || !canvas.current || saving) return
    wait(true)
    try {
      await downloadPNG(canvas.current, c.title.trim() || 'Cover')
      tell(t('已发起下载', 'Download started'))
    } catch {
      tell(t('导出失败，请重试。', 'Could not save. Try again.'))
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="cw-heading">
        <h2>{title}</h2>
        <button
          className="cw-reset"
          aria-label={t('重置封面', 'Reset cover')}
          title={t('重置封面', 'Reset cover')}
          onClick={reset}
          disabled={JSON.stringify(draft) === JSON.stringify(seed)}
        >
          <RotateCcw />
        </button>
        <button
          className="mb-pill mb-solid cw-save"
          onClick={download}
          disabled={!active || saving}
        >
          <Download />
          {saving ? t('导出中', 'Saving') : t('导出 PNG', 'Save PNG')}
        </button>
      </div>
      <div className="cw-work">
        <div className="cw-stage">
          <div className="cw-surface">
            <canvas
              aria-label={t('封面预览', 'Cover preview') + ' · ' + c.title}
              ref={canvas}
              width={w}
              height={h}
              style={{
                width: 'min(100%, ' + (100 * w) / h + 'cqh)',
                aspectRatio: w + '/' + h,
                visibility: error || loaded?.key !== key ? 'hidden' : 'visible',
              }}
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0 || !active) return
                const r = e.currentTarget.getBoundingClientRect()
                const x = ((e.clientX - r.left) * w) / r.width,
                  y = ((e.clientY - r.top) * h) / r.height
                if (x < hero.x || x > hero.x + hero.w || y < hero.y || y > hero.y + hero.h) return
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = { x: e.clientX, y: e.clientY, focus: c.focus, pointer: e.pointerId }
              }}
              onPointerMove={pan}
              onPointerUp={(e) => {
                if (e.pointerId === drag.current?.pointer) {
                  pan(e)
                  drag.current = null
                }
              }}
              onLostPointerCapture={() => {
                drag.current = null
              }}
              onPointerCancel={() => {
                drag.current = null
              }}
            />
            {error ? (
              <div role="alert">
                <p>
                  {t(
                    '图片未能加载，请重试或换一张照片。',
                    'Preview unavailable. Retry or replace a photo.',
                  )}
                </p>
                <button className="mb-pill" onClick={() => retry(version + 1)}>
                  {t('重试', 'Retry')}
                </button>
              </div>
            ) : (
              loaded?.key !== key && <p>{t('加载图片中…', 'Loading photos…')}</p>
            )}
          </div>
          <div className="cw-caption">
            <span>
              {w} × {h} px
            </span>
            <span role="status">
              {message || t('拖动主图调整构图', 'Drag the main photo to crop')}
            </span>
          </div>
        </div>
        <div className="cw-tools">
          <div className="cw-tabs">
            {(['style', 'photos', 'copy'] as const).map((p, i) => (
              <button key={p} aria-pressed={tab === p} onClick={() => section(p)}>
                {[t('版式', 'Layout'), t('图片', 'Photos'), t('文字', 'Text')][i]}
              </button>
            ))}
          </div>
          <div className="cw-scroller" key={tab}>
            {tab === 'style' && (
              <>
                <div className="cw-templates">
                  {(['album', 'poster', 'spread'] as const).map((k, i) => (
                    <button
                      key={k}
                      aria-pressed={c.layout === k}
                      onClick={() => patch({ layout: k })}
                    >
                      <span
                        className={'cw-design cw-' + k}
                        style={{ backgroundColor: c.paper }}
                        aria-hidden
                      >
                        <img src={sample} alt="" />
                        <i style={{ background: c.paper, color: paperInk(c.paper) }}>Aa</i>
                      </span>
                      {[t('画册', 'Album'), t('海报', 'Poster'), t('双栏', 'Columns')][i]}
                    </button>
                  ))}
                </div>
                <h3>{t('画幅', 'Canvas')}</h3>
                <div className="cw-segments">
                  {(['portrait', 'square', 'landscape'] as const).map((k, i) => (
                    <button
                      key={k}
                      aria-pressed={c.format === k}
                      onClick={() => patch({ format: k })}
                    >
                      {[t('竖版', 'Portrait'), t('方版', 'Square'), t('横版', 'Wide')][i]}{' '}
                      <small>{['3:4', '1:1', '16:9'][i]}</small>
                    </button>
                  ))}
                </div>
                <h3>
                  {t('底色', 'Paper')} <small>{c.paper.toUpperCase()}</small>
                </h3>
                <div className="cw-inks">
                  {paints.map((color) => (
                    <button
                      key={color}
                      title={color.toUpperCase()}
                      aria-label={t('底色 ', 'Paper ') + color.toUpperCase()}
                      aria-pressed={c.paper === color}
                      onClick={() => patch({ paper: color })}
                      style={{ backgroundColor: color, color: paperInk(color) }}
                    >
                      {c.paper === color && <Check />}
                    </button>
                  ))}
                  <label className="cw-custom">
                    <input
                      aria-label={t('自选底色', 'Custom paper')}
                      type="color"
                      value={c.paper}
                      onChange={(e) => patch({ paper: e.target.value })}
                    />
                    <span>{t('自选', 'Custom')}</span>
                  </label>
                </div>
                <p className="cw-hint">
                  {t(
                    '含所选照片的配色，文字随底色自动切换深浅。',
                    'Includes colors from your photos. Text adapts for contrast.',
                  )}
                </p>
              </>
            )}
            {tab === 'photos' && (
              <>
                <div className="cw-slots">
                  {[0, 1, 2].map((i) => (
                    <button
                      key={i}
                      aria-pressed={i === slot}
                      disabled={i > c.ids.length || i >= arts.length}
                      onClick={() => select(i)}
                    >
                      {c.ids[i] ? <img src={path(byId[c.ids[i]])} alt="" /> : <span>+</span>}
                      {slotName(i)}
                    </button>
                  ))}
                </div>
                <div className="cw-controls">
                  <label>
                    {t('主图缩放', 'Main zoom')}
                    <input
                      type="range"
                      min="100"
                      max="300"
                      value={Math.round(c.focus.zoom * 100)}
                      onChange={(e) =>
                        patch({ focus: { ...c.focus, zoom: Number(e.target.value) / 100 } })
                      }
                    />
                    <small>{Math.round(c.focus.zoom * 100)}%</small>
                  </label>
                  {(['x', 'y'] as const).map((axis, i) => (
                    <label key={axis}>
                      {i === 0 ? t('水平', 'Horizontal') : t('垂直', 'Vertical')}
                      <input
                        type="range"
                        min={0}
                        max={100}
                        disabled={(i === 0 ? shot.w - crop.w : shot.h - crop.h) < 1e-6}
                        value={Math.round(c.focus[axis] * 100)}
                        onChange={(e) =>
                          patch({ focus: { ...c.focus, [axis]: Number(e.target.value) / 100 } })
                        }
                      />
                      <small>{Math.round(c.focus[axis] * 100)}%</small>
                    </label>
                  ))}
                </div>
                <div className="cw-choose">
                  <span>
                    {t('点选', 'Choose ')}
                    {slotName(slot)}
                  </span>
                  {slot !== 0 && c.ids[slot] && (
                    <button
                      onClick={() => {
                        patch({ ids: c.ids.filter((_, i) => i !== slot) })
                        select(0)
                      }}
                    >
                      <X />
                      {t('移除配图', 'Remove inset')}
                    </button>
                  )}
                </div>
                <div className="cw-photos">
                  {arts.map((a) => (
                    <button
                      key={a.id}
                      aria-pressed={a.id === c.ids[slot]}
                      title={desc(a, zh)}
                      aria-label={slotName(slot) + ' · ' + desc(a, zh) + ' · ' + a.id}
                      disabled={slot === c.ids.length && c.ids.includes(a.id)}
                      onClick={() => set(placePhoto(c, slot, a.id))}
                    >
                      <img src={path(a)} loading="lazy" alt="" />
                      {c.ids.includes(a.id) && <small>{slotName(c.ids.indexOf(a.id))}</small>}
                    </button>
                  ))}
                </div>
                <p className="cw-hint">
                  {t(
                    '先点选位置，再选择照片。已使用的照片会交换位置。',
                    'Choose a slot, then a photo. Selecting a photo in use swaps the slots.',
                  )}
                </p>
              </>
            )}
            {tab === 'copy' && (
              <>
                {(['title', 'subtitle'] as const).map((key, i) => (
                  <label className="cw-text" key={key}>
                    <span>
                      {i ? t('副标题', 'Subtitle') : t('标题', 'Title')}{' '}
                      <small>{c[key].length} / 64</small>
                    </span>
                    <input
                      type="text"
                      aria-label={i ? t('副标题', 'Subtitle') : t('标题', 'Title')}
                      maxLength={64}
                      value={c[key]}
                      onChange={(e) => patch({ [key]: editText(e.target.value) })}
                      placeholder={
                        i
                          ? t('写下灵感来源或日期', 'Add a date or inspiration')
                          : t('封面标题', 'Cover title')
                      }
                    />
                  </label>
                ))}
                <h3>{t('标题位置', 'Title position')}</h3>
                <div className="cw-segments">
                  {(['top', 'bottom'] as const).map((p) => (
                    <button
                      key={p}
                      aria-pressed={c.position === p}
                      onClick={() => patch({ position: p })}
                    >
                      {p === 'top' ? t('上方', 'Top') : t('下方', 'Bottom')}
                    </button>
                  ))}
                </div>
                <h3>{t('文字对齐', 'Alignment')}</h3>
                <div className="cw-segments">
                  {(['left', 'center', 'right'] as const).map((align, i) => {
                    const Icon = [AlignLeft, AlignCenter, AlignRight][i]
                    return (
                      <button
                        key={align}
                        aria-label={
                          [t('左对齐', 'Left'), t('居中', 'Center'), t('右对齐', 'Right')][i]
                        }
                        aria-pressed={c.align === align}
                        onClick={() => patch({ align })}
                      >
                        <Icon />
                      </button>
                    )
                  })}
                </div>
                <label className="cw-brand">
                  <input
                    type="checkbox"
                    checked={c.brand}
                    onChange={(e) => patch({ brand: e.target.checked })}
                  />
                  {t('显示 TasteDNA 标记和色卡', 'Include the TasteDNA mark and colors')}
                </label>
              </>
            )}
            <p className="cw-hint cw-foot">
              {local
                ? t(
                    '封面会随灵感板保存在本机，之后可以继续编辑。',
                    'Your cover is saved with this board on this device.',
                  )
                : t(
                    '浏览器无法保存草稿，请先导出。',
                    'Storage unavailable. Export your work before leaving.',
                  )}
            </p>
          </div>
        </div>
      </div>
    </>
  )
}
