'use client'

import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { campPNG, type CampCard } from '../lib/campPrint'
import { Dialog } from './ui'
import './evolution.css'

export default function CampPrint({
  ids,
  correct,
  days,
  zh,
  close,
}: CampCard & { close: () => void }) {
  const title = zh ? '结营卡' : 'Completion card'
  const snapshot = JSON.stringify({ ids, correct, days, zh })
  return (
    <Dialog name="ev-dialog ev-poster" title={title} close={close}>
      <h2>{title}</h2>
      <PrintPreview key={snapshot} snapshot={snapshot} title={title} zh={zh} />
    </Dialog>
  )
}
function PrintPreview({ snapshot, title, zh }: { snapshot: string; title: string; zh: boolean }) {
  const [url, set] = useState('')
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let ended = false,
      ref = ''
    campPNG(JSON.parse(snapshot))
      .then((data) => {
        if (ended) return
        ref = URL.createObjectURL(data)
        set(ref)
      })
      .catch(() => {
        if (!ended) fail(true)
      })
    return () => {
      ended = true
      if (ref) URL.revokeObjectURL(ref)
    }
  }, [snapshot, attempt])
  return (
    <>
      <div className="ev-preview">
        {url ? (
          <img src={url} alt={title} />
        ) : failed ? (
          <div>
            <p role="alert">
              {zh ? '结营卡未生成，请重试。' : 'Could not create your card. Please try again.'}
            </p>
            <button
              className="outline"
              onClick={() => {
                fail(false)
                retry((i) => i + 1)
              }}
            >
              {zh ? '重试' : 'Retry'}
            </button>
          </div>
        ) : (
          <span role="status">{zh ? '正在整理七次选图…' : 'Arranging your picks…'}</span>
        )}
      </div>
      <p>
        {zh
          ? '卡片会展示你选择的七件作品、署名、配色、实际练习天数、风格区数和辨析题答对数。'
          : 'This card includes your seven picks, credits, palettes, days practiced, region count and correct quiz answers.'}
      </p>
      <div className="ev-actions">
        {url && (
          <a className="primary" download="TasteDNA-Camp.png" href={url}>
            <Download />
            {zh ? '保存结营卡 PNG' : 'Save completion PNG'}
          </a>
        )}
        <span className="ev-muted">1200 × 1680</span>
      </div>
    </>
  )
}
