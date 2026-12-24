'use client'

import { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { practicePNG, type PracticeCard } from '../lib/practicePrint'
import { Dialog } from './ui'
import './evolution.css'

export default function PracticePrint({
  zh,
  rows,
  journal,
  pair,
  close,
}: PracticeCard & { close: () => void }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const title = pair ? t('作业卡', 'Assignment card') : t('成长卡', 'Progress card')
  const [retry, setRetry] = useState(0)
  const [preview, setPreview] = useState<{ card: PracticeCard; url?: string }>()
  const { a, b, attempt, demo } = pair ?? {}
  const card = useMemo(
    () => ({
      zh,
      rows,
      journal,
      pair: a && b && attempt && demo !== undefined ? { a, b, attempt, demo } : undefined,
    }),
    [zh, rows, journal, a, b, attempt, demo],
  )
  const current = preview?.card === card ? preview : undefined
  useEffect(() => {
    let ended = false,
      url = ''
    practicePNG(card)
      .then((file) => {
        if (ended) return
        url = URL.createObjectURL(file)
        setPreview({ card, url })
      })
      .catch(() => {
        if (!ended) setPreview({ card })
      })
    return () => {
      ended = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [card, retry])
  return (
    <Dialog name="ev-dialog ev-poster" title={title} close={close}>
      <h2>{title}</h2>
      <div className="ev-preview">
        {current?.url ? (
          <img src={current.url} alt={title} />
        ) : current ? (
          <div>
            <p role="alert">
              {t('未能生成卡片，请重试。', 'Could not create this card. Please try again.')}
            </p>
            <button
              className="outline"
              onClick={() => {
                setPreview(undefined)
                setRetry((i) => i + 1)
              }}
            >
              {t('重试', 'Retry')}
            </button>
          </div>
        ) : (
          <span role="status">{t('正在排版…', 'Preparing your card…')}</span>
        )}
      </div>
      <p>
        {pair
          ? pair.demo
            ? t(
                '卡片标有「样片演示」，仅含两张馆藏样片、署名和本次批改。',
                'This example includes the two gallery images, credits and feedback. It is marked as a demo.',
              )
            : t(
                '卡片含两张完整照片和本次批改，不含文件名与历史记录。分享前请确认画面中没有私人信息。',
                'The card includes both uncropped photos and this assessment. Check the images for private details before sharing. File names and history are excluded.',
              )
          : t(
              '卡片展示作业统计、各课表现和下一课建议，不含照片、文件名或笔记。',
              'The card shows your totals, progress by lesson and a suggested exercise. Photos, file names and notes are excluded.',
            )}
      </p>
      <div className="ev-actions">
        {current?.url && (
          <a
            className="primary"
            href={current.url}
            download={pair ? 'TasteDNA-Assignment.png' : 'TasteDNA-Progress.png'}
          >
            <Download />
            {pair
              ? t('保存作业卡 PNG', 'Save assignment PNG')
              : t('保存成长卡 PNG', 'Save progress PNG')}
          </a>
        )}
        <span className="ev-muted">1200 × 1680</span>
      </div>
    </Dialog>
  )
}
