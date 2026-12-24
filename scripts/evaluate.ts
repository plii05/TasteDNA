import { readFileSync, writeFileSync } from 'node:fs'
import { runExperiments, steps, policies } from './simulate'
import { round } from '../lib/evalMetrics'
import { algorithms, ablations } from '../lib/evalRanking'

const verify = process.argv.includes('--check')
function persist(file: string, body: string) {
  if (verify) {
    if (body !== readFileSync(file, 'utf8'))
      throw Error(file + ' is out of date. Run npm run evaluate.')
  } else writeFileSync(file, body)
}
const { report, runs } = runExperiments()
persist('lib/benchmark.json', JSON.stringify(report) + '\n')
const rowKeys = Object.keys(runs[0].results[5].models.hybrid.metrics)
const lines = [
  ['source', 'seed', 'kind', 'rounds', 'run', 'policy', 'algorithm', ...rowKeys, 'top10'].join(','),
]
for (const r of runs)
  for (const n of steps) {
    for (const [k, result] of Object.entries(r.results[n].models)) {
      lines.push(
        [
          'simulation',
          r.seed,
          r.kind,
          n,
          r.i,
          'adaptive',
          k,
          ...Object.values(result.metrics).map(round),
          result.ids.join(' '),
        ].join(','),
      )
    }
    for (const p of policies.slice(1))
      lines.push(
        [
          'simulation',
          r.seed,
          r.kind,
          n,
          r.i,
          p,
          'hybrid',
          ...Object.values(r.results[n].active[p]).map(round),
          '',
        ].join(','),
      )
  }
persist('docs/experiments.csv', lines.join('\n') + '\n')
const pct = (n: number) => (n * 100).toFixed(1) + '%'
const num = (n: number) => n.toFixed(4)
const { models } = report.cohorts.all[20]
const { works, domains, heldOut, relevant, probes } = report.sampling
const main = [...algorithms, ...ablations, 'comfort', 'explore'] as const
const markdown = [
  '# TasteDNA · 推荐评测结果',
  '',
  `所有标签均来自模拟。图库含 ${domains} 个领域的 ${works} 张作品。每份模拟偏好独立留出 ${heldOut} 张作品，将其中效用最高的 ${relevant} 张判为相关，并按领域配成 ${probes} 对检验偏好预测。以下主表汇总 ${report.profiles} 份偏好各回答 20 组后的结果。各方法对同一候选池排序。参见 [实验设计](evaluation.md) 和 [逐次数据](experiments.csv)。`,
  '',
  '## 推荐与特征对照',
  '',
  '| 方法 | Precision@10 | Recall@10 | NDCG@10 | Hit Rate@10 | 偏好预测 | 多样性 | 覆盖率 | Δ NDCG 对 hybrid [95% 区间] |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ...main.map((k) => {
    const m = models[k]
    return (
      '| ' +
      [
        k,
        pct(m.precision),
        pct(m.recall),
        num(m.ndcg),
        pct(m.hitRate),
        pct(m.accuracy),
        num(m.diversity),
        pct(m.coverage),
        k === 'hybrid'
          ? '参照'
          : num(m.ci.delta) + ' [' + num(m.ci.low) + ', ' + num(m.ci.high) + ']',
      ].join(' | ') +
      ' |'
    )
  }),
  '',
  '## 冷启动与出题策略',
  '',
  '| 选择数 | hybrid 偏好预测 | 向量稳定度 | 前十 Jaccard | 自适应 NDCG | 随机出题 | 差异最大 | 最不确定 |',
  '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...steps.map((n) => {
    const r = report.cohorts.all[n]
    return (
      '| ' +
      [
        n,
        pct(r.models.hybrid.accuracy),
        num(r.stability),
        num(r.jaccard),
        ...policies.map((p) => num(r.active[p].ndcg)),
      ].join(' | ') +
      ' |'
    )
  }),
  '',
  '## 发现新风格的代价',
  '',
  '| 推荐模式 | NDCG@10 | 新标签作品占比 | 高相似对占比 | 最高单标签覆盖 |',
  '| --- | ---: | ---: | ---: | ---: |',
  ...(['hybrid', 'comfort', 'explore'] as const).map((k) => {
    const m = models[k]
    return (
      '| ' +
      [k, num(m.ndcg), pct(m.novelty), pct(m.repeat), pct(m.concentration)].join(' | ') +
      ' |'
    )
  }),
  '',
  '以上为固定图库内的机制验证。差异区间仅描述模拟偏好之间的不确定性，无法据此推断真实用户的点击、收藏或满意度。',
  '',
]
persist('docs/results.md', markdown.join('\n'))
console.log(
  verify
    ? 'Reproduction passed'
    : 'Wrote summary, machine-readable results and ' + (lines.length - 1) + ' observations',
)
