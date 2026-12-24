'use client'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { ChevronDown, Download, LayoutTemplate, RotateCcw } from 'lucide-react'
import {
  moveFrame,
  pageFrames,
  resizeFrame,
  saveFrames,
  templates,
  widthRange,
  type Frame,
  type Template,
} from '../lib/boards'
import type { Art } from '../lib/engine'
import { path } from '../lib/gallery'
import { downloadPDF } from '../lib/pdf'
import { boardColors, collage, downloadPNG } from '../lib/poster'
import type { Board } from './Boards'

type Props = {
  board: Board
  update: (fields: Partial<Board>) => void
  title: string
  arts: Art[]
  zh: boolean
}

type Drag = { pointer: number; box: Frame; x: number; y: number; w: number; h: number }
function Editor({
  items,
  boxes,
  save,
  zh,
}: {
  items: Art[]
  boxes: Frame[]
  save: (next: Frame[]) => void
  zh: boolean
}) {
  const T = (cn: string, en: string) => (zh ? cn : en)
  const [selected, select] = useState<number | null>(null)
  const [draft, stage] = useState<Frame | null>(null)
  const drag = useRef<Drag | null>(null)
  const slider = useRef<Frame | null>(null)
  const atFront = (frame: Frame) => [...boxes.filter((b) => b.index !== frame.index), frame]
  const layers = draft ? atFront(draft) : boxes
  const active = layers.find((box) => box.index === selected) ?? layers.at(-1)!
  const [min, max] = widthRange(active)
  function dragTo(e: PointerEvent<HTMLDivElement>, end: boolean) {
    const start = drag.current
    if (!start || start.pointer !== e.pointerId) return
    const next = moveFrame(start.box, (e.clientX - start.x) / start.w, (e.clientY - start.y) / start.h)
    if (end) {
      drag.current = null
      stage(null)
      save(atFront(next))
    } else stage(next)
  }
  function saveSize() {
    if (slider.current) {
      save(atFront(slider.current))
      slider.current = null
      stage(null)
    }
  }
  return (
    <>
      <div
        className="mb-layers"
        onPointerMove={(e) => dragTo(e, false)}
        onPointerUp={(e) => dragTo(e, true)}
        onLostPointerCapture={() => {
          if (drag.current) {
            drag.current = null
            stage(null)
          }
        }}
      >
        {layers.map((box) => {
          const n = box.index
          return (
            <button
              type="button"
              key={n}
              aria-label={T('移动图片 ', 'Move photo ') + (n + 1)}
              aria-pressed={selected === n}
              style={{
                left: box.x * 100 + '%',
                top: box.y * 100 + '%',
                width: box.w * 100 + '%',
                height: box.h * 100 + '%',
              }}
              onPointerDown={(e) => {
                if (drag.current || e.button !== 0 || !e.isPrimary) return
                const area = e.currentTarget.parentElement!
                const rect = area.getBoundingClientRect()
                area.setPointerCapture(e.pointerId)
                drag.current = {
                  pointer: e.pointerId,
                  box,
                  x: e.clientX,
                  y: e.clientY,
                  w: rect.width,
                  h: rect.height,
                }
                select(n)
                stage(box)
              }}
              onKeyDown={(e) => {
                const arrows: Record<string, number[]> = {
                  ArrowUp: [0, -1],
                  ArrowDown: [0, 1],
                  ArrowLeft: [-1, 0],
                  ArrowRight: [1, 0],
                }
                if (!Object.hasOwn(arrows, e.key)) return
                e.preventDefault()
                const [dx, dy] = arrows[e.key]
                select(n)
                save(atFront(moveFrame(box, dx * 0.02, dy * 0.02)))
              }}
              onClick={(e) => {
                if (!e.detail) {
                  select(n)
                  save(atFront(box))
                }
              }}
            >
              <img src={path(items[n])} alt="" draggable={false} />
            </button>
          )
        })}
      </div>
      <div className="mb-adjust">
        <div>
          <label className="mb-select">
            <select
              aria-label={T('选择并置顶', 'Select and bring to front')}
              value={active.index}
              onChange={(e) => {
                const idx = +e.target.value
                select(idx)
                save(atFront(boxes.find((b) => b.index === idx)!))
              }}
            >
              {items.map((art, i) => (
                <option key={art.id} value={i}>
                  {T('图片 ', 'Photo ') + (i + 1)}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <input
            type="range"
            min={Math.round(min * 10000)}
            max={Math.round(max * 10000)}
            step={1}
            value={Math.round(active.w * 10000)}
            aria-label={T('图片宽度', 'Photo width')}
            aria-valuetext={Math.round(active.w * 100) + '%'}
            onChange={(e) => {
              const original = boxes.find((x) => x.index === active.index)!
              const frame = resizeFrame(original, +e.target.value / 10000)
              select(frame.index)
              slider.current = frame
              stage(frame)
            }}
            onPointerUp={saveSize}
            onPointerCancel={saveSize}
            onLostPointerCapture={saveSize}
            onKeyUp={saveSize}
            onBlur={saveSize}
          />
          <button
            type="button"
            onClick={() => {
              select(null)
              save([])
            }}
          >
            <RotateCcw />
            {T('重置', 'Reset')}
          </button>
        </div>
        <p>
          {T(
            '点选置顶，拖动摆放，滑动调整大小。重置仅影响本页。',
            'Select to bring forward, drag to position and slide to resize. Reset affects this page only.',
          )}
        </p>
      </div>
    </>
  )
}

export default function Preview({ board, update, title, arts, zh }: Props) {
  const T = (cn: string, en: string) => (zh ? cn : en)
  const template = board.template ?? 'editorial'
  const [page, setPage] = useState(0)
  const [uniform, setUniform] = useState(false)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState('')
  const mounted = useRef(false)
  const ref = useRef<HTMLDivElement>(null)
  const total = Math.ceil(arts.length / 6)
  const index = Math.min(page, total - 1)
  const subset = useMemo(() => arts.slice(index * 6, index * 6 + 6), [arts, index])
  const colors = useMemo(() => boardColors(uniform ? arts : subset), [uniform, arts, subset])
  const subtitleFor = (n: number, count: number) =>
    T(count + ' 张作品', count + (count > 1 ? ' images' : ' image')) +
    '   /   ' +
    templates[template][zh ? 0 : 1] +
    (total > 1 ? '   /   ' + T('第 ' + (n + 1) + ' 页，共 ' + total + ' 页', n + 1 + ' of ' + total) : '')
  const subtitle = subtitleFor(index, subset.length)
  const free = template === 'free'
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    let active = true
    setStatus('loading')
    collage(subset, title, colors, subtitle, template, false, free ? 'blank' : undefined)
      .then((canvas) => {
        if (!active || !ref.current) return
        ref.current.replaceChildren(canvas)
        setStatus('ready')
      })
      .catch(() => {
        if (active) setStatus('error')
      })
    return () => {
      active = false
    }
  }, [subset, title, colors, subtitle, template, free])
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => setMessage(''), 2600)
      return () => clearTimeout(id)
    }
  }, [message])

  const draw = (n: number) => {
    const items = arts.slice(6 * n, 6 * n + 6)
    return collage(
      items,
      title,
      uniform ? colors : boardColors(items),
      subtitleFor(n, items.length),
      template,
      false,
      free ? pageFrames(items, n, board.layout) : undefined,
    )
  }
  async function* pages() {
    for (let n = 0; n < total; n++) {
      if (!mounted.current) throw new Error('Left board')
      setBusy('PDF · ' + (n + 1) + ' / ' + total)
      const canvas = await draw(n)
      try {
        if (!mounted.current) throw new Error('Left board')
        yield canvas
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    }
    if (!mounted.current) throw new Error('Left board')
  }
  async function save(mode: 'PNG' | 'PDF') {
    if (busy) return
    setBusy(mode)
    try {
      if (mode === 'PDF') await downloadPDF(pages(), title)
      else {
        const canvas = free ? await draw(index) : ref.current?.querySelector('canvas')
        if (canvas && mounted.current)
          await downloadPNG(canvas, title + (total > 1 ? '-' + (index + 1) : ''))
      }
    } catch {
      if (mounted.current) setMessage(T('导出失败，请重试', 'Could not export. Try again.'))
    } finally {
      if (mounted.current) setBusy('')
    }
  }
  async function copy(c: string) {
    try {
      await navigator.clipboard.writeText(c)
      setMessage(T('已复制 ', 'Copied ') + c)
    } catch {
      setMessage(c.toUpperCase())
    }
  }

  return (
    <section className="mb-preview">
      <div className="mb-tools">
        <label className="mb-select mb-template">
          <LayoutTemplate />
          <select
            aria-label={T('拼贴模板', 'Collage template')}
            value={template}
            disabled={!!busy}
            onChange={(e) => update({ template: e.target.value as Template })}
          >
            {(Object.keys(templates) as Template[]).map((k) => (
              <option key={k} value={k}>
                {templates[k][zh ? 0 : 1]}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <div className="mb-export">
          {(['PNG', 'PDF'] as const).map((mode) => {
            const label =
              mode === 'PNG'
                ? T('导出当前页 PNG', 'Save page as PNG')
                : T('导出全部页面 PDF', 'Save all pages as PDF')
            return (
              <button
                key={mode}
                className="mb-pill"
                aria-label={label}
                title={label}
                onClick={() => save(mode)}
                disabled={!!busy || status !== 'ready'}
              >
                <Download />
                {mode}
              </button>
            )
          })}
        </div>
      </div>
      <div className="mb-frame">
        <div className="mb-sheet">
          <div
            role="img"
            aria-label={T('拼贴预览', 'Collage preview') + ' · ' + title}
            ref={ref}
            hidden={status === 'error'}
          />
          {free && status === 'ready' && (
            <Editor
              key={index + board.ids.join('-')}
              items={subset}
              boxes={pageFrames(subset, index, board.layout)}
              save={(boxes) => update({ layout: saveFrames(index, boxes, board.layout) })}
              zh={zh}
            />
          )}
          {status === 'error' && (
            <p>{T('图片加载失败，请刷新重试。', 'Could not load the images. Refresh to retry.')}</p>
          )}
        </div>
      </div>
      {total > 1 && (
        <div className="mb-pages">
          <button disabled={!index} onClick={() => setPage(index - 1)}>
            {T('上一页', 'Previous')}
          </button>
          <span>
            {index + 1} / {total}
          </span>
          <button disabled={index === total - 1} onClick={() => setPage(index + 1)}>
            {T('下一页', 'Next')}
          </button>
        </div>
      )}
      <div className="mb-palette">
        {colors.map((c) => (
          <button key={c} title={T('复制色值 ', 'Copy ') + c} onClick={() => copy(c)}>
            <span style={{ background: c }} />
            {c.toUpperCase()}
          </button>
        ))}
      </div>
      {total > 1 && (
        <label className="mb-uniform">
          <input
            type="checkbox"
            checked={uniform}
            disabled={!!busy}
            onChange={(e) => setUniform(e.target.checked)}
          />
          {T('所有页面使用整板色卡', 'Use one palette across all pages')}
        </label>
      )}
      <div className="mb-small mb-note" aria-live="polite">
        {busy ||
          message ||
          (total > 1
            ? T('PNG 导出当前页，PDF 包含全部页面。', 'PNG saves this page. PDF includes every page.')
            : T('点击色卡复制色值', 'Select a swatch to copy its HEX value.'))}
      </div>
    </section>
  )
}
