'use client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Download, RotateCw } from 'lucide-react'
import { size, type Mood } from '../lib/moodTypes'
import { idsOf } from '../lib/moodProject'
import { drawBoard, loadImages } from '../lib/moodRender'
import { deliverSeries, exportSeries, paletteOf } from '../lib/creativeSeries'
import type { Template } from '../lib/creativeTemplates'
import { useImages } from './useMoodImages'

export const kinds = {
  poster: ['海报', 'Poster'],
  social: ['社交方图', 'Social'],
  magazine: ['杂志横版', 'Magazine'],
}
export function ratio(k: Template['kind']) {
  return k === 'poster' ? '3∶4' : k === 'social' ? '1∶1' : '4∶3'
}
export function CreativeCanvas({ doc, zh }: { doc: Mood; zh: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { images, failed, retry } = useImages(idsOf(doc).sort().join(','))
  const { w, h } = size(doc.paper)
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (ctx && images) drawBoard(ctx, doc, images, paletteOf(doc))
  }, [doc, images])
  return (
    <span className="cc-surface">
      {images ? (
        <canvas
          ref={ref}
          role="img"
          aria-label={doc.title || (zh ? '画布' : 'Canvas')}
          width={w}
          height={h}
        />
      ) : failed ? (
        <button type="button" className="cc-button" onClick={retry}>
          <RotateCw />
          {zh ? '重试' : 'Retry'}
        </button>
      ) : (
        <span className="cc-loading" aria-label={zh ? '正在排版' : 'Loading'} />
      )}
    </span>
  )
}

export function useMeasure() {
  const [ctx, update] = useState<CanvasRenderingContext2D>()
  useEffect(() => {
    let alive = true
    loadImages([]).then(() => {
      if (alive) update(document.createElement('canvas').getContext('2d') ?? undefined)
    })
    return () => {
      alive = false
    }
  }, [])
  return ctx
}
export function ZipButton({
  docs,
  name,
  allowed,
  zh,
}: {
  docs: Mood[]
  name: string
  allowed: Set<string>
  zh: boolean
}) {
  const [status, change] = useState(''),
    [failed, warn] = useState(false)
  async function download() {
    if (status || !docs.length) return
    warn(false)
    try {
      deliverSeries(await exportSeries(name, docs, allowed, change, zh), name)
    } catch {
      warn(true)
    } finally {
      change('')
    }
  }
  return (
    <span className="cc-zip">
      <button
        type="button"
        className="cc-button"
        disabled={!!status || !docs.length}
        onClick={download}
      >
        <Download />
        {status ||
          (docs.length > 1
            ? zh
              ? '下载系列 ZIP'
              : 'Download series ZIP'
            : zh
              ? '下载作品 ZIP'
              : 'Download ZIP')}
      </button>
      {failed && (
        <small role="alert">
          {zh ? '导出失败，请检查图片后重试。' : 'Check your images and try again.'}
        </small>
      )}
    </span>
  )
}
