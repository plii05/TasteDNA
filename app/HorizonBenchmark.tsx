'use client'
import { useState } from 'react'
import { Download } from 'lucide-react'
import report from '../docs/horizon-eval.json'
import './rankEvaluation.css'
import './feedback.css'

const { design, scenarios } = report
const modes = ['steady', 'shift', 'noisy'] as const
const score = (x: number) => x.toFixed(4)
const signed = (x: number) => (x > 0 ? '+' : '') + score(x)
const percent = (x: number) => (x * 100).toFixed(1) + '%'
const count = (x: number) => x.toFixed(2)

export default function HorizonBenchmark({
  zh,
  download,
  visit,
}: {
  zh: boolean
  download: (data: unknown, name: string) => void
  visit?: () => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [mode, choose] = useState<(typeof modes)[number]>('shift')
  const { baseline, adaptive, changed, inserted, counts, ndcgChange, revisit } = scenarios[mode]
  const { low, high } = ndcgChange
  const labels = {
    steady: t('偏好稳定', 'Stable taste'),
    shift: t('偏好转向', 'Taste shift'),
    noisy: t('含错误反馈', 'Noisy feedback'),
  }
  const notes = {
    steady: t('测试、浏览和评价遵循同一偏好。', 'Quizzes, views and ratings share one preference.'),
    shift: t(
      '八次浏览后，按新偏好评价作品。',
      'A new preference drives ratings after eight views.',
    ),
    noisy: t(
      '偏好转向后，随机颠倒六条反馈中两条的正负方向。',
      'After a taste shift, two of the six ratings randomly reverse direction.',
    ),
  }
  const metrics = [
    ['domains', t('平均领域数', 'Mean domains'), count],
    ['ndcg', 'NDCG@10', score],
    ['hitRate', t('命中率', 'Hit rate'), percent],
    ['precision', t('相关作品占比', 'Precision'), percent],
  ] as const
  return (
    <section className="rv30 fb31-bench" aria-labelledby="horizon-benchmark-title">
      <div className="rv30-head">
        <div>
          <p className="ev-benchmark-tag">
            {t('探索评测 · 离线模拟', 'Exploration benchmark · Offline simulation')} ·{' '}
            {design.profiles} {t('份档案', 'profiles')}
          </p>
          <h2 id="horizon-benchmark-title">
            {t('探索更多领域，推荐还合口味吗？', 'Do broader picks still match your taste?')}
          </h2>
        </div>
        <button className="rv30-button" onClick={() => download(report, 'horizon-evaluation')}>
          <Download aria-hidden />
          {t('导出模拟结果', 'Download results')} · JSON
        </button>
      </div>
      <p>
        {t(
          '每份档案给出六条反馈。使用同一批 304 张未看过的作品，对比 v3.1 的反馈排序与 v3.2 开启自动探索、减少重复后的前十名。NDCG 越高，合口味的作品排得越靠前。',
          'After six ratings, compare the top ten from the same 304 unseen works. v3.2 adds automatic exploration and repeat suppression to the v3.1 ranking. Higher NDCG means preferred works rank earlier.',
        )}
      </p>
      <div
        className="rv30-modes"
        role="group"
        aria-label={t('选择模拟场景', 'Simulation scenario')}
      >
        {modes.map((key) => (
          <button key={key} aria-pressed={mode === key} onClick={() => choose(key)}>
            <span>{labels[key]}</span>
            <b>{signed(scenarios[key].ndcgChange.delta)}</b>
            <small>Δ NDCG@10</small>
          </button>
        ))}
      </div>
      <div aria-live="polite">
        <p>{notes[mode]}</p>
        <div className="rv30-grid">
          <div>
            <table aria-label={labels[mode]}>
              <thead>
                <tr>
                  <th scope="col">{t('前十名', 'Top ten')}</th>
                  <th scope="col">v3.1</th>
                  <th scope="col">v3.2</th>
                </tr>
              </thead>
              <tbody>
                {metrics.map(([key, label, format]) => (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    <td>{format(baseline[key])}</td>
                    <td>{format(adaptive[key])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="rv30-note">
              {t(
                `前十名平均换入 ${count(changed)} 张作品，其中 ${count(inserted)} 张来自探索名额。`,
                `An average of ${count(changed)} new works entered the top ten, including ${count(inserted)} from exploration slots.`,
              )}
            </p>
          </div>
          <div>
            <strong>{t('NDCG 下降的档案数', 'Profiles with lower NDCG')}</strong>
            <div className="rv30-count">
              {counts.worse}
              <span> / {design.profiles}</span>
            </div>
            <div className="rv30-bar" aria-hidden>
              {[counts.better, counts.tied, counts.worse].map((n, i) => (
                <i key={i} style={{ flex: n }} />
              ))}
            </div>
            <div className="rv30-key">
              <span>
                {t('提升', 'Better')} {counts.better}
              </span>
              <span>
                {t('持平', 'Tied')} {counts.tied}
              </span>
              <span>
                {t('下降', 'Worse')} {counts.worse}
              </span>
            </div>
            <p className="rv30-note">
              {t('NDCG 差值的配对 95% 区间', 'Paired 95% interval for Δ NDCG')} [{signed(low)},{' '}
              {signed(high)}]
              {low <= 0 &&
                high >= 0 &&
                t(
                  '，包含零，变化方向尚不明确。',
                  '. The interval includes zero, so the direction is uncertain.',
                )}
            </p>
          </div>
        </div>
        <p className="fb31-caveat">
          <strong>
            {t('模拟回访 · 已看作品占比', 'Simulated revisit · Repeat share')} ·{' '}
            {percent(revisit.before)} → {percent(revisit.after)}
          </strong>
          <br />
          {t(
            '将 v3.1 第 1、4、7 名标记为已看，保持反馈排序不变，比较两个版本前十名中已看作品的占比。该测试不计入上方排名指标。',
            'Mark picks 1, 4 and 7 in v3.1 as viewed and freeze the learned order. Compare the share of already viewed works in each top ten. This test does not affect the ranking scores above.',
          )}
        </p>
      </div>
      <p className="rv30-note">
        {t(
          '三个场景中，前十名都覆盖了更多领域，平均 NDCG 和命中率均下降。模拟偏好与推荐共用部分作品特征，回访位置也预先指定，结果不能代表真实用户满意度。',
          'Across all three scenarios, the top ten covered more domains while mean NDCG and hit rate fell. Simulated preferences and rankings share some features. Preselected opens cannot model natural browsing or establish user satisfaction.',
        )}
      </p>
      {visit && (
        <button className="textBtn" onClick={visit}>
          {t('前往探索', 'Open exploration')}
        </button>
      )}
      <details>
        <summary>{t('指标与评测方法', 'Metrics and method')}</summary>
        <p>
          {t(
            '每份档案按模拟偏好选出 38 张相关作品。命中率是前十名里至少有一张相关作品的档案占比，相关作品占比是前十名中相关作品的平均比例。领域数按前十名中不同的领域计数。',
            'Each profile has 38 relevant works. Hit rate is the fraction of profiles with at least one match in the top ten. Precision is the mean fraction of matching works in those slots. The domain count measures how many distinct categories appear in each top ten.',
          )}
        </p>
        <p>
          {t(
            '三个场景复用同一批模拟档案。差值为 v3.2 减去 v3.1。按档案配对并有放回抽样 2,000 次，取平均差值的第 2.5 和 97.5 百分位数作为区间端点。',
            'The three scenarios reuse the same profiles. Subtract v3.1 from v3.2 within each profile and draw 2,000 bootstrap samples of the paired differences. The interval uses the 2.5th and 97.5th percentiles of the sample means.',
          )}
        </p>
      </details>
    </section>
  )
}
