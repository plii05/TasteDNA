'use client'
import { useLayoutEffect, useRef, useState } from 'react'
import { Download, Expand, FilePenLine, TriangleAlert } from 'lucide-react'
import { Dialog } from './ui'
import { fileData } from '../lib/moodProject'
import { drawBoard, exportBoard } from '../lib/moodRender'
import { size, type Mood } from '../lib/moodTypes'
import './moodExport.css'

type Props = {
  doc: Mood
  zh: boolean
  images: Map<string, HTMLImageElement> | null
  colors: string[]
  clipped: number
  preview: boolean
  close: () => void
}

function download(blob: Blob, filename: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  try {
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    // Some browsers resolve the blob after the click handler returns.
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}

export default function MoodExport({ doc, zh, images, colors, clipped, preview, close }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [full, setFull] = useState(preview)
  const [format, setFormat] = useState<'png' | 'jpeg'>('png')
  const [edge, setEdge] = useState<1600 | 3200>(3200)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [status, setStatus] = useState('')
  const { w, h } = size(doc.paper)
  const scale = edge / Math.max(w, h)
  const width = Math.round(w * scale)
  const height = Math.round(h * scale)
  const title = full ? t('作品预览', 'Preview') : t('导出作品', 'Export')
  const name =
    doc.title
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
      .trim()
      .replace(/[. ]+$/, '') || 'TasteDNA'
  const ready = images && !failed

  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!images || !ctx) {
      setFailed(true)
      return
    }
    try {
      drawBoard(ctx, doc, images, colors)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [doc, images, colors])

  function saveProject() {
    try {
      download(new Blob([fileData(doc)], { type: 'application/json' }), name + '.tastedna.json')
      setStatus(t('已发起工程文件下载。', 'Project download started.'))
    } catch {
      setStatus(
        t('未能下载工程文件，请重试。', 'Could not download the project. Please try again.'),
      )
    }
  }

  async function saveImage() {
    if (!images || !ready || busy) return
    setBusy(true)
    setStatus('')
    try {
      const blob = await exportBoard(doc, images, colors, format, edge)
      if (!canvas.current) return
      download(blob, name + '-' + width + 'x' + height + '.' + format)
      setStatus(t('已发起图片下载。', 'Image download started.'))
    } catch {
      setStatus(
        t(
          '未能导出图片，请尝试较小尺寸或重新载入图片。',
          'Export failed. Try a smaller size or reload the images.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog name={full ? 'mw-export mw-export-full' : 'mw-export'} title={title} close={close}>
      <div className="mw-export-head">
        <h2>{title}</h2>
        <button
          className={full ? 'mw-export-primary' : 'mw-export-outline'}
          onClick={() => setFull(!full)}
          disabled={busy}
        >
          {full ? <Download /> : <Expand />}
          {full ? t('导出作品', 'Export') : t('放大预览', 'Preview')}
        </button>
      </div>
      <div className="mw-export-body">
        <div className="mw-export-art">
          <div className="mw-export-paper">
            <canvas
              ref={canvas}
              width={w * 1.5}
              height={h * 1.5}
              hidden={!ready}
              role="img"
              aria-label={doc.title || t('作品预览', 'Board preview')}
            />
            {!ready && (
              <p role="status">
                {t(
                  '图片尚未就绪，暂时只能下载工程文件。',
                  'Images are not ready. You can still download the project file.',
                )}
              </p>
            )}
          </div>
          {doc.title && (
            <p className="mw-export-title" title={doc.title}>
              {doc.title}
            </p>
          )}
          {clipped > 0 && (
            <p className="mw-export-warning" role="alert">
              <TriangleAlert />
              {t(
                '有 ' +
                  clipped +
                  ' 个文本框的内容未显示完整。导出的图片会保留省略号。可返回编辑器放大文本框。',
                'Text is shortened with an ellipsis in ' +
                  clipped +
                  (clipped === 1 ? ' box.' : ' boxes.') +
                  ' Enlarge the text box in the editor to show the full text.',
              )}
            </p>
          )}
        </div>
        {!full && (
          <div className="mw-export-settings">
            <fieldset disabled={!ready || busy}>
              <legend>{t('图片格式', 'Image format')}</legend>
              {(['png', 'jpeg'] as const).map((f) => (
                <button
                  key={f}
                  aria-pressed={f === format}
                  onClick={() => {
                    setFormat(f)
                    setStatus('')
                  }}
                >
                  {f.toUpperCase()}
                </button>
              ))}
            </fieldset>
            <fieldset disabled={!ready || busy}>
              <legend>{t('长边尺寸', 'Long edge')}</legend>
              {([1600, 3200] as const).map((n) => (
                <button
                  key={n}
                  aria-pressed={n === edge}
                  onClick={() => {
                    setEdge(n)
                    setStatus('')
                  }}
                >
                  {n} px
                </button>
              ))}
            </fieldset>
            <output>
              {format.toUpperCase()} · {width} × {height} px
            </output>
            <button className="mw-export-primary" onClick={saveImage} disabled={!ready || busy}>
              <Download />
              {busy ? t('正在生成图片…', 'Preparing image…') : t('下载图片', 'Download image')}
            </button>
            <button className="mw-export-outline" onClick={saveProject} disabled={busy}>
              <FilePenLine />
              {t('下载可编辑工程', 'Download editable project')}
            </button>
            {status && <p role="status">{status}</p>}
            <p className="mw-export-note">
              {t(
                '图片包含画布上的可见文字。工程文件（.tastedna.json）还会保留完整文字、布局和图库编号。分享前请检查隐私信息。',
                'Images include visible text. The .tastedna.json project keeps all text, layout and gallery IDs. Check for private details before sharing.',
              )}
            </p>
          </div>
        )}
      </div>
    </Dialog>
  )
}
