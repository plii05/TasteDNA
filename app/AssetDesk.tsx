'use client'
import { useState } from 'react'
import type { Art } from '../lib/engine'
import { categories, category, workTitle, path, desc, extension } from '../lib/studioGallery'
import { attribution } from '../lib/gallery'
import { Dialog } from './ui'
export function AssetInfo({ art, zh, close }: { art: Art; zh: boolean; close: () => void }) {
  const t = (a: string, b: string) => (zh ? a : b)
  const title = workTitle(art, zh),
    extra = extension(art.id)
  return (
    <Dialog title={title} close={close} name="studio46">
      <h2>{title}</h2>
      <img
        src={path(art)}
        alt={title}
        style={{ width: '100%', maxHeight: '42vh', objectFit: 'contain' }}
      />
      <p>
        {category(art.cat, zh)} · {art.w} × {art.h} · {art.id}
      </p>
      <div className="cc-actions">
        {art.palette.map((c, i) => (
          <small key={i} style={{ borderTop: '14px solid ' + c, paddingTop: '4px' }}>
            {c}
          </small>
        ))}
      </div>
      <p>{desc(art, zh)}</p>
      <strong>{t('署名和授权', 'Attribution & rights')}</strong>
      <p>{attribution(art)}</p>
      {extra && (
        <p>
          {t('发布审核', 'Reviewed by')} · {extra.reviewer}
        </p>
      )}
      {art.url.startsWith('https://') ? (
        <a target="_blank" rel="noreferrer" href={art.url}>
          {t('查看来源', 'View source')} ↗
        </a>
      ) : (
        <p>{art.url}</p>
      )}
    </Dialog>
  )
}
export default function AssetDesk({
  pool,
  zh,
  select,
}: {
  pool: Art[]
  zh: boolean
  select: (cat: string) => void
}) {
  const t = (a: string, b: string) => (zh ? a : b)
  const [notice, set] = useState('')
  const extras = pool.filter((a) => extension(a.id))
  function exportList() {
    const list = pool.map((a) => ({
      id: a.id,
      category: a.cat,
      title: workTitle(a, zh),
      author: a.credit,
      source: a.source ?? 'Burst',
      url: a.url,
      license: a.license ?? null,
      width: a.w,
      height: a.h,
    }))
    const href = URL.createObjectURL(
      new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' }),
    )
    const a = document.createElement('a')
    a.href = href
    a.download = 'TasteDNA-asset-register.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(href), 30000)
    set(t('已请求下载当前筛选结果。', 'Download requested for this selection.'))
  }
  return (
    <details className="cc-catalog">
      <summary>
        {t('素材管理', 'Asset register')} · {pool.length} {t('件可见', 'visible')} · {extras.length}{' '}
        {t('件扩展素材', 'studio additions')}
      </summary>
      <p>
        {t(
          '按当前筛选统计。点图片左上角的详情可核对来源和授权。扩展素材仅用于创作，批量导入与发布需在源码端审核。',
          'Counts follow your filters. Use info on an image to check rights. Studio additions are for design only. Review and publish batches from the source package.',
        )}
      </p>
      <div className="cc-actions">
        {categories.map((c) => (
          <button key={c} className="cc-button" onClick={() => select(c)}>
            {category(c, zh)} · {pool.filter((a) => a.cat === c).length}
          </button>
        ))}
        <button disabled={!pool.length} className="cc-button" onClick={exportList}>
          {t('导出来源清单', 'Export credits')}
        </button>
      </div>
      <p role="status">{notice}</p>
    </details>
  )
}
