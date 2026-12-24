'use client'

import { useMemo, type CSSProperties } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Art } from '../lib/engine'
import { axes } from '../lib/gallery'
import type { Visual } from '../lib/reference'
import index from '../lib/reference-index.json'
import { describeReferences } from '../lib/visualSet'
import './photoComparison.css'

const library = Object.values(index)
type Props = {
  photos: { preview: string; data: Visual; example?: Art }[]
  zh: boolean
  target?: number[]
  inspect: (index: number) => void
}

export default function PhotoComparison({ photos, zh, target, inspect }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const rows = useMemo(
    () =>
      photos.map(({ data, example }) => {
        const result = describeReferences([data], library, target)!
        // Match the source palette visible in the single-photo analysis.
        return { ...result, colors: example?.palette ?? result.colors }
      }),
    [photos, target],
  )
  if (rows.length < 2) return null
  const showMatch = rows.every((row) => row.match !== null)
  const title = t('逐张对比', 'Compare photos')
  const name = (i: number) => t('参考图 ', 'Photo ') + (i + 1)
  return (
    <details className="photo-compare">
      <summary>
        <strong>{title}</strong>
        <span>
          {rows.length}
          {t(' 张', ' photos')}
        </span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <p className="note">
        {t(
          '五项特征按图库百分位显示，数值越高，越接近每行的第二个描述。点缩略图可查看单张分析。',
          'The five traits are gallery percentiles. Higher values lean toward the second label in each row. Select a thumbnail for its analysis.',
        )}
        {rows.length > 2 && (
          <span className="pc-hint">{t(' 左右滑动查看更多。', ' Scroll sideways for more.')}</span>
        )}
      </p>
      <div className="pc-scroll" role="region" aria-label={title} tabIndex={0}>
        <table
          aria-label={t('参考图色卡与特征', 'Photo palettes and traits')}
          style={{ '--pc-count': rows.length } as CSSProperties}
        >
          <thead>
            <tr>
              <th scope="col">{t('特征', 'Trait')}</th>
              {photos.map(({ preview }, i) => (
                <th scope="col" key={i}>
                  <button
                    type="button"
                    aria-label={t('查看单图分析', 'Inspect') + ' · ' + name(i)}
                    onClick={() => inspect(i)}
                  >
                    <img alt="" src={preview} draggable={false} />
                    {name(i)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{t('主色', 'Palette')}</th>
              {rows.map(({ colors }, i) => (
                <td key={i}>
                  <div className="pc-strip" role="img" aria-label={colors.join(', ')}>
                    {colors.map((hex, j) => (
                      <span key={j} style={{ backgroundColor: hex }} title={hex} />
                    ))}
                  </div>
                </td>
              ))}
            </tr>
            {axes(zh)
              .slice(0, 5)
              .map(([from, to], k) => (
                <tr key={k}>
                  <th scope="row">
                    <span>0 · {from}</span>
                    <span>100 · {to}</span>
                  </th>
                  {rows.map(({ means }, i) => {
                    const score = Math.round(means[k] * 100)
                    return (
                      <td key={i}>
                        <div className="pc-value">
                          <span className="pc-scale" aria-hidden="true">
                            <i style={{ left: score + '%' }} />
                          </span>
                          <span>{score}</span>
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            {showMatch && (
              <tr className="pc-fit">
                <th scope="row">{t('我的 DNA 匹配度', 'My DNA match')}</th>
                {rows.map(({ match }, i) => (
                  <td key={i}>
                    <b>{match}</b> / 100
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {showMatch && (
        <p className="note">
          {t(
            '匹配度只比较以上五项与个人画像的接近程度，满分 100。',
            'Each match score compares just these five traits with your profile, on a scale of 0–100.',
          )}
        </p>
      )}
    </details>
  )
}
