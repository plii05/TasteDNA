'use client'
import { useState } from 'react'
import { Check, Download, RefreshCw } from 'lucide-react'
import { byId, desc, path } from '../lib/gallery'
import report from '../docs/rank-v3.json'
import './rankEvaluation.css'

const { design, scenarios } = report
const modes = ['cold', 'steady', 'shift'] as const
type Scenario = (typeof modes)[number]
const number = (x: number) => x.toFixed(4)
const percent = (x: number) => (x * 100).toFixed(1) + '%'
const signed = (x: number) => (x > 0 ? '+' : '') + number(x)
function download() {
  const link = document.createElement('a')
  link.download = 'TasteDNA-rank-v3.json'
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
  )
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}

export default function RankEvaluation({ zh }: { zh: boolean }) {
  const [mode, setMode] = useState<Scenario>('steady')
  const [sample, setSample] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const { classic, fusion, counts, ndcgChange, runs } = scenarios[mode]
  const { low, high } = ndcgChange
  const run = runs[sample]
  const labels = zh
    ? { cold: '冷启动', steady: '偏好稳定', shift: '偏好变化' }
    : { cold: 'Cold start', steady: 'Stable taste', shift: 'Taste shift' }
  const hint = zh
    ? {
        cold: '从 12 张作品里选出 3 张喜欢的作品，暂时没有答题或浏览记录。',
        steady: '完成 3 轮各 20 题的测试后，又按同样的偏好打开了 8 张作品。',
        shift: '保留原来的答题记录。偏好改变后，用新偏好模拟最近 8 次浏览和后续选择。',
      }
    : {
        cold: 'Three favorites from twelve works, with no quiz or browsing history.',
        steady: 'Three 20-question quizzes followed by eight opens with unchanged preferences.',
        shift:
          'Past quizzes stay fixed. A new preference drives the last eight opens and future choices.',
      }
  const measures = [
    ['ndcg', 'NDCG@10', number],
    ['precision', zh ? '相关作品占比' : 'Precision', percent],
    ['hitRate', zh ? '命中率' : 'Hit rate', percent],
    ['domains', zh ? '平均领域数' : 'Domains', (v: number) => v.toFixed(2)],
    ['diversity', zh ? '内容多样性' : 'Diversity', number],
  ] as const
  const outcome = [zh ? '更高' : 'Higher', zh ? '持平' : 'Tied', zh ? '更低' : 'Lower']
  const names: Record<string, string> = zh
    ? { visual: '视觉型', semantic: '语义型', mixed: '混合型' }
    : { visual: 'Visual', semantic: 'Semantic', mixed: 'Mixed' }
  return (
    <section className="rv30" aria-labelledby="rv30-title">
      <div className="rv30-head">
        <div>
          <p className="ev-benchmark-tag">
            {zh ? '离线模拟' : 'Offline simulation'} · {design.profiles}{' '}
            {zh ? '个模拟档案' : 'synthetic profiles'}
          </p>
          <h2 id="rv30-title">{zh ? '新版推荐排得更准吗？' : 'How do the rankings compare?'}</h2>
        </div>
        <button className="rv30-button" onClick={download}>
          <Download aria-hidden />
          {zh ? '下载模拟结果' : 'Download results'} · JSON
        </button>
      </div>
      <p>
        {zh
          ? '对比 v2.9 与 v3.0 在相同候选作品上的前十名。NDCG 越高，喜欢的作品排得越靠前。以下结果仅来自模拟，不能代表真实用户体验。'
          : 'Compare the first ten picks from v2.9 and v3.0 on identical candidate sets. Higher NDCG means preferred works rank earlier. These simulations cannot establish real user satisfaction.'}
      </p>
      <div
        className="rv30-modes"
        role="group"
        aria-label={zh ? '选择模拟场景' : 'Simulation scenario'}
      >
        {modes.map((key) => (
          <button key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>
            <span>{labels[key]}</span>
            <b>{signed(scenarios[key].ndcgChange.delta)}</b>
            <small>Δ NDCG@10</small>
          </button>
        ))}
      </div>
      <div aria-live="polite">
        <p>{hint[mode]}</p>
        <div className="rv30-grid">
          <div>
            <strong>{zh ? 'NDCG 提高的档案数' : 'Profiles with higher NDCG'}</strong>
            <div className="rv30-count">
              {counts.better}
              <span> / {design.profiles}</span>
            </div>
            <div className="rv30-bar" aria-hidden>
              {[counts.better, counts.tied, counts.worse].map((n, i) => (
                <i key={i} style={{ flex: n }} />
              ))}
            </div>
            <div className="rv30-key">
              {[counts.better, counts.tied, counts.worse].map((n, i) => (
                <span key={i}>
                  {outcome[i]} {n}
                </span>
              ))}
            </div>
            <p className="rv30-note">
              {zh ? 'NDCG 差值的 95% 置信区间' : '95% interval for Δ NDCG'} [{signed(low)},{' '}
              {signed(high)}]
              {low <= 0 &&
                high >= 0 &&
                (zh
                  ? '，包含零，变化方向尚不明确。'
                  : '. Includes zero, so the direction is uncertain.')}
            </p>
          </div>
          <table aria-label={labels[mode]}>
            <thead>
              <tr>
                <th scope="col">{zh ? '前 10 名' : 'Top 10'}</th>
                <th scope="col">v2.9</th>
                <th scope="col">v3.0</th>
              </tr>
            </thead>
            <tbody>
              {measures.map(([k, name, format]) => (
                <tr key={k}>
                  <th scope="row">{name}</th>
                  <td>{format(classic[k])}</td>
                  <td>{format(fusion[k])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="rv30-actions">
        <button
          className="rv30-button"
          aria-expanded={expanded}
          aria-controls="rv30-sample"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? zh
              ? '收起样例'
              : 'Hide example'
            : zh
              ? '逐张对比前十名'
              : 'Compare the top ten works'}
        </button>
        {expanded && (
          <button className="rv30-button" onClick={() => setSample((sample + 1) % runs.length)}>
            <RefreshCw aria-hidden />
            {zh ? '换个档案' : 'Next profile'}
          </button>
        )}
      </div>
      <div id="rv30-sample" hidden={!expanded}>
        {expanded && (
          <>
            <p className="rv30-note" aria-live="polite">
              {names[run.kind]} · {zh ? '种子' : 'Seed'} {run.seed} ·{' '}
              {zh
                ? '勾选标记表示命中模拟偏好。'
                : 'A check marks a match with simulated preferences.'}
            </p>
            {(['classic', 'fusion'] as const).map((key) => (
              <div className="rv30-list" key={key}>
                <strong>
                  {key === 'classic' ? 'v2.9' : 'v3.0'} · NDCG@10 {number(run[key].scores.ndcg)}
                </strong>
                <div>
                  {run[key].top.map((id, i) => {
                    const match = run.truth.includes(id)
                    const art = byId[id]
                    return (
                      <span key={id}>
                        <img
                          src={path(art)}
                          alt={[
                            i + 1,
                            desc(art, zh),
                            match ? (zh ? '命中' : 'Match') : zh ? '未命中' : 'Miss',
                          ].join(' · ')}
                          loading="lazy"
                        />
                        {match && <Check aria-hidden />}
                      </span>
                    )
                  })}
                </div>
              </div>
            ))}
          </>
        )}
      </div>
      <details>
        <summary>{zh ? '指标与模拟方法' : 'Metrics and simulation method'}</summary>
        <p>
          {zh
            ? `每个场景复用同一组随机种子，视觉、语义和混合型各 ${design.profilesPerKind} 份。按领域将 ${design.works} 张作品分为答题、浏览、评测三组，比例为 1∶1∶2。模拟器给留出的 ${design.candidates} 张作品打分，前 ${design.relevant} 张算作相关作品。推荐器看不到这些标签。`
            : `The same seeds recur in each scenario, with ${design.profilesPerKind} profiles each for visual, semantic and mixed preferences. We split ${design.works} works by domain into quiz, browsing and evaluation sets in a 1:1:2 ratio. The simulator labels its top ${design.relevant} of ${design.candidates} held-out candidates as relevant. Neither ranker sees these labels.`}
        </p>
        <p>
          {zh
            ? `两版都排除已选和已隐藏的作品，探索度均为 ${design.diversity * 100}%。新版还可参考历史与最近浏览。每次浏览模拟从 6 张里打开最喜欢的一张。偏好变化场景在同一类型内重新抽取偏好。模拟器与推荐器共享部分图像特征，真实浏览动机可能更复杂。`
            : `Both versions exclude selected and hidden works at ${design.diversity * 100}% exploration. Only v3.0 uses historical snapshots and recent opens. Each open picks a favorite from six works. The shift scenario redraws preferences within the same type. Both the simulator and rankers use some of the same image features. Real browsing motives may vary.`}
        </p>
        <p>
          {zh
            ? '相关作品占比是前十名中相关作品的比例，命中率是至少出现一张相关作品的档案占比。内容多样性为前十名中 45 对作品的 CLIP 平均余弦距离，领域数按不同类别计数。各项指标按档案取平均。差值为新版减旧版，区间来自 2,000 次配对自助抽样。'
            : 'Precision measures the share of relevant works in the top ten. Hit rate measures the share of profiles with at least one match. Diversity is the mean CLIP cosine distance across 45 pairs. Domains counts distinct categories. We average over profiles and subtract v2.9 from v3.0, using 2,000 paired bootstrap resamples for the interval.'}
        </p>
      </details>
    </section>
  )
}
