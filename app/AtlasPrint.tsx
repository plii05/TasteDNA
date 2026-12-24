'use client'

import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import type { Art } from '../lib/engine'
import { routePNG } from '../lib/atlasPrint'
import { Dialog } from './ui'
import './evolution.css'

type Props = { works: Art[]; zh: boolean; close: () => void }

export default function AtlasPrint({ works, zh, close }: Props) {
  const ids = works.map((a) => a.id)
  const title = zh ? '探索路线卡' : 'Discovery route card'
  // Remount just the preview for a new order or language. The old download
  // must disappear in the same render, before the next effect runs.
  return (
    <Dialog name="ev-dialog ev-poster" close={close} title={title}>
      <h2>{title}</h2>
      <Preview
        key={JSON.stringify([ids, zh])}
        sequence={JSON.stringify(ids)}
        zh={zh}
        title={title}
      />
    </Dialog>
  )
}

function Preview({ sequence, zh, title }: { sequence: string; zh: boolean; title: string }) {
  const [url, set] = useState('')
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let ended = false,
      ref = ''
    routePNG(JSON.parse(sequence), zh)
      .then((blob) => {
        if (ended) return
        ref = URL.createObjectURL(blob)
        set(ref)
      })
      .catch(() => {
        if (!ended) fail(true)
      })
    return () => {
      ended = true
      if (ref) URL.revokeObjectURL(ref)
    }
  }, [sequence, zh, attempt])
  return (
    <>
      <div className="ev-preview">
        {url ? (
          <img src={url} alt={title} />
        ) : failed ? (
          <div>
            <p role="alert">
              {zh ? '未能生成完整路线卡，请重试。' : 'The card could not be completed. Try again.'}
            </p>
            <button
              className="outline"
              onClick={() => {
                fail(false)
                retry(attempt + 1)
              }}
            >
              {zh ? '重新生成' : 'Retry'}
            </button>
          </div>
        ) : (
          <span role="status">{zh ? '正在绘制路线…' : 'Drawing route…'}</span>
        )}
      </div>
      <p>
        {zh
          ? '卡片仅包含这条路线的馆藏作品、署名、风格区和配色。'
          : 'The card includes only the works on this route, their credits, style regions and palettes.'}
      </p>
      <div className="ev-actions">
        {url && (
          <a className="primary" href={url} download="TasteDNA-Atlas.png">
            <Download />
            {zh ? '保存路线卡 PNG' : 'Save route PNG'}
          </a>
        )}
        <span className="ev-muted">1200 × 1680</span>
      </div>
    </>
  )
}
