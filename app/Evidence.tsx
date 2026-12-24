'use client'

import { useMemo, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { axes, desc, path, strongest } from '../lib/gallery'
import type { Art, Vote } from '../lib/engine'
import {
  auditSession,
  axisEvidence,
  gapPoints,
  minContrasts,
  minPairs,
  points,
  type Comparison,
} from '../lib/evidence'
import type { Tools } from './ui'
import './evidence.css'

type Props = { votes: Vote[]; tools: Tools; target: number[]; positive: Art[]; hidden?: string[] }

export default function Evidence({ votes, tools, target, positive, hidden = [] }: Props) {
  const z = tools.zh
  const t = (cn: string, en: string) => (z ? cn : en)
  const [axis, setAxis] = useState(() => strongest(target)[0])
  const [page, setPage] = useState(0)
  const audit = useMemo(() => auditSession(votes), [votes])
  const pages = Math.ceil(audit.rows.length / 4)
  const selectedPage = Math.max(0, Math.min(page, pages - 1))
  const { counts, examples, range } = axisEvidence(audit, axis)
  const labels = axes(z)
  const [left, right] = labels[axis]
  const picks = counts[0] + counts[1]
  const actions = z
    ? { a: '选了 A', b: '选了 B', both: '都喜欢', none: '都不喜欢', skip: '跳过' }
    : { a: 'Picked A', b: 'Picked B', both: 'Both', none: 'Neither', skip: 'Skipped' }
  const testValue = audit.test ? points(audit.test[axis]) : null
  const comparison = (row: Comparison) => (
    <div className="ev-duo">
      {(['a', 'b'] as const).map((side) => {
        const art = row[side]
        const isPick = row.choice === 'both' || row.choice === side
        const masked = hidden.includes(art.id)
        const score = points(art.v[axis])
        return (
          <button
            key={side}
            disabled={masked}
            onClick={() => tools.open(art)}
            aria-label={[
              side.toUpperCase(),
              masked ? t('已隐藏', 'Hidden') : desc(art, z),
              score,
              isPick ? t('选中', 'Picked') : '',
            ]
              .filter((x) => x !== '')
              .join(' · ')}
          >
            {masked ? (
              <span className="ev-mask">{t('已隐藏', 'Hidden')}</span>
            ) : (
              <img src={path(art)} alt={desc(art, z)} loading="lazy" />
            )}
            <span className="ev-caption">
              {side.toUpperCase()} · {score}
              {isPick && <Check aria-hidden />}
            </span>
          </button>
        )
      })}
    </div>
  )
  const round = (n: number) => (z ? '第 ' + n + ' 轮' : 'Round ' + n)
  const representatives = positive
    .filter((x) => !hidden.includes(x.id))
    .sort((a, b) => Math.abs(a.v[axis] - target[axis]) - Math.abs(b.v[axis] - target[axis]))
    .slice(0, 2)
  return (
    <section className="ev">
      <div className="ev-head">
        <h2>{t('偏好从哪里来？', 'Behind your choices')}</h2>
        <div className="select">
          <select
            aria-label={t('查看维度证据', 'Review a visual trait')}
            value={axis}
            onChange={(e) => setAxis(+e.target.value)}
          >
            {labels.map(([l, r], i) => (
              <option value={i} key={i}>
                {l} / {r}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="ev-body">
        <div aria-live="polite">
          <dl className="ev-metrics">
            <div>
              <dt>{t('当前档案', 'Current')}</dt>
              <dd>{points(target[axis])}</dd>
            </div>
            <div>
              <dt>{t('仅看测试', 'Test only')}</dt>
              <dd>{testValue ?? '—'}</dd>
            </div>
            <div>
              <dt>{t('稳定性 · 重算范围', 'Stability · refit range')}</dt>
              <dd>
                {range ? (
                  range.min === range.max ? (
                    range.min
                  ) : (
                    range.min + '–' + range.max
                  )
                ) : (
                  <span>{t('样本不足', 'Too few pairs')}</span>
                )}
              </dd>
            </div>
          </dl>
          <p>
            {t(
              `从「${left}」到「${right}」，分数由 0 递增至 100。`,
              `The scale runs from ${left} (0) to ${right} (100). `,
            )}
            {picks
              ? t(
                  `在两图相差至少 ${gapPoints} 分的 ${picks} 轮单选中，你有 ${counts[0]} 次选择偏「${left}」的图，${counts[1]} 次选择偏「${right}」的图。`,
                  `Among pairs at least ${gapPoints} points apart, your single picks leaned ${left} in ${counts[0]} of ${picks} and ${right} in ${counts[1]} of ${picks}.`,
                )
              : t(
                  `这一维没有相差至少 ${gapPoints} 分的单选图对。`,
                  `No single picks were at least ${gapPoints} points apart on this trait.`,
                )}
          </p>
          <p className="ev-aside">
            {range
              ? t(
                  '每次去掉一组图对，重新计算测试分数。范围越窄，单组选择对结果的影响越小。只有当前档案计入了收藏和隐藏反馈。',
                  'Each refit drops one pair. A narrow range means individual pairs have little influence. Only the current profile includes saves and dismissals.',
                )
              : t(
                  `至少要回答 ${minPairs} 组不同图对，其中有 ${minContrasts} 组单选图在这一维相差至少 ${gapPoints} 分，才展示重算范围。`,
                  `Refits need ${minPairs} distinct answered pairs, including ${minContrasts} single picks at least ${gapPoints} points apart on this trait.`,
                )}
          </p>
        </div>
        {picks ? (
          <div className="ev-examples">
            {examples.map(
              (row, i) =>
                row && (
                  <div key={row.round}>
                    <div className="ev-label">
                      {round(row.round)} ·{' '}
                      {t('偏向「' + labels[axis][i] + '」', 'Towards ' + labels[axis][i])}
                    </div>
                    {comparison(row)}
                  </div>
                ),
            )}
          </div>
        ) : (
          representatives.length > 0 && (
            <div className="ev-fallback">
              <div className="ev-label">
                {t('最接近当前分数的已选作品', 'Your picks closest to the current score')}
              </div>
              <div className="ev-duo">
                {representatives.map((art) => (
                  <button key={art.id} onClick={() => tools.open(art)}>
                    <img src={path(art)} alt={desc(art, z)} loading="lazy" />
                    <span className="ev-caption">{points(art.v[axis])}</span>
                  </button>
                ))}
              </div>
            </div>
          )
        )}
      </div>
      {audit.rows.length > 0 && (
        <details>
          <summary>
            {t(
              '回看全部 ' + audit.rows.length + ' 轮选择',
              'Review all ' + audit.rows.length + ' rounds',
            )}
            <ChevronDown aria-hidden />
          </summary>
          <div className="ev-pager" role="group" aria-label={t('选择轮次', 'Choose rounds')}>
            {Array.from({ length: pages }, (_, i) => (
              <button key={i} aria-pressed={selectedPage === i} onClick={() => setPage(i)}>
                {i * 4 + 1}–{Math.min(audit.rows.length, i * 4 + 4)}
              </button>
            ))}
          </div>
          <p className="ev-aside">
            {t(
              `图片下方是这张图在「${left} / ${right}」维度的分数。勾号记录你当时的选择。一张图片同时包含多种特征，无法单凭一次选择判断原因。`,
              `Each photo shows its score for ${left} / ${right}. Checkmarks indicate your original choices. Images vary in multiple ways, so one choice cannot tell us why you picked it.`,
            )}
          </p>
          <div className="ev-rounds">
            {audit.rows.slice(selectedPage * 4, selectedPage * 4 + 4).map((row) => (
              <div key={row.round}>
                <div className="ev-label">
                  {round(row.round)} · {actions[row.choice]}
                </div>
                {comparison(row)}
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  )
}
