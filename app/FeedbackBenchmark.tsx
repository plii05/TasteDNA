'use client'
import { useState } from 'react'
import { Download } from 'lucide-react'
import report from '../docs/feedback-eval.json'
import './feedback.css'

const scenarios = ['steady', 'shift', 'noisy'] as const
const metrics = ['ndcg', 'hitRate', 'precision', 'domains', 'changed'] as const
type Field = (typeof metrics)[number]
const signed = (x: number) => (x > 0 ? '+' : '') + x.toFixed(4)
const format = (field: Field, x: number) =>
  field === 'ndcg'
    ? x.toFixed(4)
    : field === 'precision' || field === 'hitRate'
      ? (x * 100).toFixed(1) + '%'
      : x.toFixed(2)

export default function FeedbackBenchmark({
  zh: z,
  download,
  visit,
}: {
  zh: boolean
  download: (data: unknown, name: string) => void
  visit?: () => void
}) {
  const t = (cn: string, en: string) => (z ? cn : en)
  const [mode, choose] = useState<(typeof scenarios)[number]>('shift')
  const [field, set] = useState<Field>('ndcg')
  const [index, pick] = useState(3)
  const rows = report.scenarios[mode],
    row = rows[index]
  const titles = z
    ? { steady: '偏好稳定', shift: '偏好转向', noisy: '含错误反馈' }
    : { steady: 'Stable taste', shift: 'Taste shift', noisy: 'Noisy feedback' }
  const labels = z
    ? {
        ndcg: 'NDCG@10',
        hitRate: '命中率',
        precision: '相关作品占比',
        domains: '平均领域数',
        changed: '平均新入选数',
      }
    : {
        ndcg: 'NDCG@10',
        hitRate: 'Hit rate',
        precision: 'Precision',
        domains: 'Domains',
        changed: 'New entries',
      }
  const notes = z
    ? {
        steady: '答题、浏览和后续评价遵循相同偏好。',
        shift: '八次浏览后改变偏好，用新偏好给作品反馈。',
        noisy: '偏好转向后，随机将六条反馈中的两条正负方向颠倒。',
      }
    : {
        steady: 'Quiz, views and ratings share one preference.',
        shift: 'A new preference drives ratings after eight views.',
        noisy: 'After a taste shift, two of the six ratings randomly reverse direction.',
      }
  const max = field === 'domains' || field === 'changed' ? 10 : 1
  const diff = row.ndcgChange
  return (
    <section className="rv30 fb31-bench">
      <div className="rv30-head">
        <div>
          <p className="ev-benchmark-tag">
            {t('离线模拟 · 每组 ', 'Simulation · ') +
              report.design.profiles +
              t(' 份档案', ' profiles per scenario')}
          </p>
          <h2>{t('给出反馈后，推荐变了吗？', 'How do ratings affect the feed?')}</h2>
        </div>
        <button className="rv30-button" onClick={() => download(report, 'feedback-evaluation')}>
          <Download />
          {t('导出模拟结果', 'Download results')} · JSON
        </button>
      </div>
      <p>
        {t(
          '比较相同的 304 张未见作品，观察加入 1、3、6 条反馈后的前十名。NDCG 越高，相关作品排得越靠前。',
          'Compare the same 304 unseen works after 1, 3 and 6 ratings. Higher NDCG means relevant works rank earlier.',
        )}
      </p>
      <div className="rv30-modes">
        {scenarios.map((k) => (
          <button key={k} aria-pressed={mode === k} onClick={() => choose(k)}>
            <span>{titles[k]}</span>
            <b>{signed(report.scenarios[k][3].ndcgChange.delta)}</b>
            <small>{t('6 条后', '6 ratings')} · Δ NDCG</small>
          </button>
        ))}
      </div>
      <p>{notes[mode]}</p>
      <div className="fb31-bgrid">
        <div>
          <div className="fb31-tools">
            <strong>{t('逐步加入反馈', 'Learning curve')}</strong>
            <select
              value={field}
              aria-label={t('评测指标', 'Metric')}
              onChange={(e) => set(e.target.value as Field)}
            >
              {metrics.map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
          </div>
          {rows.map((r, i) => (
            <button
              className="fb31-meter"
              key={r.step}
              aria-pressed={i === index}
              onClick={() => pick(i)}
            >
              <span>{r.step + t(' 条', r.step === 1 ? ' rating' : ' ratings')}</span>
              <span>
                <i style={{ width: (100 * r[field]) / max + '%' }} />
              </span>
              <b>{format(field, r[field])}</b>
            </button>
          ))}
          <p className="rv30-note">
            {t(
              '点选任一行，查看该阶段与零反馈的差异。',
              'Select a row to compare that step with zero ratings.',
            )}
          </p>
        </div>
        <div aria-live="polite">
          <strong>{row.step + t(' 条反馈 · 排名表现', ' ratings · Results')}</strong>
          <div className="fb31-numbers">
            {metrics.map((k) => (
              <span key={k}>
                {labels[k]}
                <b>{format(k, row[k])}</b>
              </span>
            ))}
          </div>
          <p className="rv30-note">
            {row.step
              ? t(
                  'NDCG 差值 ' +
                    signed(diff.delta) +
                    '，配对 95% 区间 [' +
                    signed(diff.low) +
                    ', ' +
                    signed(diff.high) +
                    ']。' +
                    row.counts.better +
                    ' 份提升、' +
                    row.counts.tied +
                    ' 份持平、' +
                    row.counts.worse +
                    ' 份下降。',
                  'NDCG change ' +
                    signed(diff.delta) +
                    ', paired 95% interval [' +
                    signed(diff.low) +
                    ', ' +
                    signed(diff.high) +
                    ']. ' +
                    row.counts.better +
                    ' better, ' +
                    row.counts.tied +
                    ' tied, ' +
                    row.counts.worse +
                    ' worse.',
                )
              : t('零反馈为 v3.0 推荐基线。', 'Zero ratings use the v3.0 baseline.')}
          </p>
        </div>
      </div>
      <p className="fb31-caveat">
        {t(
          '六条反馈后，三组的平均覆盖领域数都下降了。模拟采用三条正向、三条负向反馈作为基础，偏好与排序共用部分图库特征。结果不能代表真实用户满意度。',
          'After six ratings, domain coverage fell in all three scenarios. These simulations start with three positive and three negative ratings and share some image features with the ranker. They cannot establish real-world satisfaction.',
        )}
      </p>
      {visit && (
        <button className="textBtn" onClick={visit}>
          {t('回到审美反馈', 'Open taste feedback')}
        </button>
      )}
    </section>
  )
}
