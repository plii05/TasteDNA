'use client'
import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { advisorPNG, type AdvisorCard } from '../lib/advisorPrint'
import { Dialog } from './ui'
import './evolution.css'

export default function AdvisorPrint({
  photo,
  advice,
  zh,
  close,
}: AdvisorCard & { close: () => void }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const title = t('点评卡', 'Critique card')
  const [preview, set] = useState<AdvisorCard & { url?: string }>()
  const [attempt, retry] = useState(0)
  const current =
    preview?.photo === photo && preview.advice === advice && preview.zh === zh ? preview : undefined
  useEffect(() => {
    let ended = false,
      url = ''
    const card = { photo, advice, zh }
    advisorPNG(card)
      .then((file) => {
        if (ended) return
        url = URL.createObjectURL(file)
        set({ ...card, url })
      })
      .catch(() => {
        if (!ended) set(card)
      })
    return () => {
      ended = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [photo, advice, zh, attempt])

  return (
    <Dialog name="ev-dialog ev-poster" title={title} close={close}>
      <h2>{title}</h2>
      <div className="ev-preview">
        {current?.url ? (
          <img src={current.url} alt={title} />
        ) : current ? (
          <div>
            <p role="alert">
              {t('点评卡未生成，请重试。', 'Could not create the card. Please retry.')}
            </p>
            <button
              className="outline"
              onClick={() => {
                set(undefined)
                retry((i) => i + 1)
              }}
            >
              {t('重试', 'Retry')}
            </button>
          </div>
        ) : (
          <span role="status">{t('正在排版点评卡…', 'Preparing your card…')}</span>
        )}
      </div>
      <p>
        {t(
          '卡片含当前照片、配色、点评和拍摄练习。分享前请检查画面中的私人信息。笔记与历史记录不会写入。',
          'The card includes this image, palette, critique and exercise. Check the image for private details before sharing. Notes and history are excluded.',
        )}
      </p>
      <div className="ev-actions">
        {current?.url && (
          <a className="primary" download="TasteDNA-Critique.png" href={current.url}>
            <Download />
            {t('保存点评卡 PNG', 'Save critique PNG')}
          </a>
        )}
        <span className="ev-muted">1200 × 1680</span>
      </div>
    </Dialog>
  )
}
