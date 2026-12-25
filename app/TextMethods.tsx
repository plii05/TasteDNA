import { channels, methods, type Method } from '../lib/hybrid'
import type { VisualResults } from '../lib/visualFusion'
import './sessions.css'

const titles = (zh: boolean) =>
  zh
    ? {
        keyword: '关键词',
        vector: 'CLIP 向量',
        visual: '画面特征',
        hybrid: '混合检索',
        original: '原版排序',
      }
    : {
        keyword: 'Keywords',
        vector: 'CLIP',
        visual: 'Visual traits',
        hybrid: 'Hybrid',
        original: 'Original',
      }
type Props = { zh: boolean; results: VisualResults }
export function TextMethods({
  zh,
  results,
  method,
  choose,
}: Props & { method: Method; choose: (key: Method, name: string) => void }) {
  const names = titles(zh)
  const weights = results.breakdown?.weights
  const active = channels.filter((c) => weights?.[c])
  const label = zh ? '文字排序' : 'Text ranking'
  return (
    <div className="td41">
      <div role="group" aria-label={label}>
        <strong>{label}</strong>
        {methods.map((m) => (
          <button
            key={m}
            aria-pressed={m === method}
            onClick={() => {
              if (m !== method) choose(m, label + ' · ' + names[m])
            }}
          >
            {names[m]}
          </button>
        ))}
      </div>
      <small role="status">
        {method === 'original'
          ? zh
            ? '沿用原有概念、色彩和标题评分。'
            : 'Original concept, color and title scoring.'
          : !active.length
            ? zh
              ? '此方式无法区分候选，沿用原版排序。'
              : 'No distinguishing signal. Using the original ranking.'
            : active.map((c) => names[c] + ' ' + Math.round(weights![c] * 100) + '%').join('  /  ')}
        {' · '}
        {zh ? '仅调整文字部分，保留筛选和参考图。' : 'Filters and reference image stay in place.'}
      </small>
    </div>
  )
}
export function TextEvidence({ zh, results, id }: Props & { id: string }) {
  const info = results.breakdown
  const row = info?.rows.get(id)
  if (!row || !info) return null
  const active = channels.filter((c) => info.weights[c])
  if (!active.length) return null
  const names = titles(zh)
  const hits = row.hits.map((key) => results.chips.find((c) => c.id === key)?.label).filter(Boolean)
  return (
    <div className="td41 detail">
      <strong>{zh ? '文字排序依据' : 'Inside the text ranking'}</strong>
      <small>
        {active.map((c) => names[c] + ' #' + row.ranks[c]).join('  /  ')}
        {' · '}
        {zh
          ? '筛选后、排除参考图前的名次，并列取平均。'
          : 'Ranks before reference removal. Ties share a mean rank.'}
      </small>
      {hits.length > 0 && (
        <small>
          {zh ? '标题或标签命中' : 'Title or tag matches'} · {hits.join(' / ')}
        </small>
      )}
    </div>
  )
}
