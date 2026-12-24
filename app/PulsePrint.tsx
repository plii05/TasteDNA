'use client'

import { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { pulsePNG, type PulseCard } from '../lib/pulsePrint'
import { Dialog } from './ui'
import './evolution.css'

export default function PulsePrint({
  zh,
  stats,
  source,
  close,
}: PulseCard & { close: () => void }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const title = t('推荐分析卡', 'Recommendation report')
  const card = useMemo(() => ({ zh, stats, source }), [zh, stats, source])
  const [preview, show] = useState<{ card: PulseCard; url?: string }>()
  const [retry, again] = useState(0)
  const current = preview?.card === card ? preview : undefined
  useEffect(() => {
    let active = true
    let url = ''
    pulsePNG(card)
      .then((blob) => {
        if (!active) return
        url = URL.createObjectURL(blob)
        show({ card, url })
      })
      .catch(() => {
        if (active) show({ card })
      })
    return () => {
      active = false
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
              {t('生成失败，请重试。', 'Could not prepare the report. Please try again.')}
            </p>
            <button
              className="outline"
              onClick={() => {
                show(undefined)
                again((i) => i + 1)
              }}
            >
              {t('重试', 'Retry')}
            </button>
          </div>
        ) : (
          <span role="status">{t('正在排版…', 'Preparing report…')}</span>
        )}
      </div>
      <p>
        {source === 'demo'
          ? t(
              '卡片标有「模拟数据」，仅展示演示样本的统计结果。',
              'The report is marked as simulated and contains example statistics only.',
            )
          : source === 'group'
            ? t(
                '仅导出参与者汇总。未达到展示人数的日期和留存指标保持隐藏。',
                'Only participant totals are shown. Days and retention results below the reporting threshold remain hidden.',
              )
            : t(
                '卡片包含本机统计和日期范围，不含照片或标识符。分享前请核对。',
                'Check your local totals and date range before sharing. Photos and identifiers are excluded.',
              )}
      </p>
      <div className="ev-actions">
        {current?.url && (
          <a
            className="primary"
            href={current.url}
            download={'TasteDNA-' + source + '-' + stats.to + '.png'}
          >
            <Download />
            {t('保存分析卡 PNG', 'Save report PNG')}
          </a>
        )}
        <span className="ev-muted">1200 × 1680</span>
      </div>
    </Dialog>
  )
}
