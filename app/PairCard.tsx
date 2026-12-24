'use client'
import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { drawPair, type PairPrint } from '../lib/evolutionPrint'
import { Dialog } from './ui'
export default function PairCard({ a, b, zh, guest, close }: PairPrint & { close: () => void }) {
  const [url, set] = useState('')
  const [failed, fail] = useState(false),
    [attempt, retry] = useState(0)
  const title = zh ? '阶段对照卡' : 'Style comparison'
  useEffect(() => {
    let ended = false,
      ref = ''
    async function render() {
      set('')
      fail(false)
      await Promise.all(
        [
          '500 32px "DM Sans Variable"',
          '700 32px "DM Sans Variable"',
          '500 48px "Cormorant Garamond"',
          'italic 500 44px "Cormorant Garamond"',
        ].map((font) => document.fonts.load(font)),
      ).catch(() => {})
      if (ended) return
      const canvas = document.createElement('canvas')
      drawPair(canvas, { a, b, guest, zh })
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (ended) return
      if (!blob) throw Error()
      ref = URL.createObjectURL(blob)
      set(ref)
    }
    render().catch(() => {
      if (!ended) fail(true)
    })
    return () => {
      ended = true
      if (ref) URL.revokeObjectURL(ref)
    }
  }, [a, b, zh, guest, attempt])
  return (
    <Dialog name="ev-dialog ev-poster" close={close} title={title}>
      <h2>{title}</h2>
      <div className="ev-preview">
        {url ? (
          <img src={url} alt={title} />
        ) : failed ? (
          <button className="outline" onClick={() => retry(attempt + 1)}>
            {zh ? '重新生成' : 'Retry'}
          </button>
        ) : (
          <span role="status">{zh ? '正在绘制…' : 'Drawing…'}</span>
        )}
      </div>
      <p>
        {zh
          ? '仅含风格图案和统计，不含照片、日期或自定义名称。'
          : 'Only style prints and statistics. No photos, dates or custom titles.'}
      </p>
      <div className="ev-actions">
        {url && (
          <a
            className="primary"
            href={url}
            download={'TasteDNA-Evolution' + (guest ? '-Sample' : '') + '.png'}
          >
            <Download />
            {zh ? '保存对照卡 PNG' : 'Save comparison PNG'}
          </a>
        )}
        <span className="ev-muted">1200 × 1680</span>
      </div>
    </Dialog>
  )
}
