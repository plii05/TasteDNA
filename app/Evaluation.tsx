'use client'
import { useMemo, useState, type ReactNode } from 'react'
import { Check, Download, CircleCheck } from 'lucide-react'
import type { Art, Vote, Cat } from '../lib/engine'
import { byId, all, tags, personalized, desc, path, category } from '../lib/gallery'
import { algorithms, ablations, multiRank } from '../lib/evalRanking'
import report from '../lib/benchmark.json'
import audit from '../docs/gallery-audit.json'
import perf from '../docs/performance.json'
import RetrievalBenchmark from './RetrievalBenchmark'
import HorizonBenchmark from './HorizonBenchmark'
import FeedbackBenchmark from './FeedbackBenchmark'
import RankEvaluation from './RankEvaluation'
import AnswerReplay from './AnswerReplay'
import BlindTrial from './BlindTrial'
import ActivityReport from './ActivityReport'
import './evaluation.css'

type Props = {
  initialPane?: Exclude<Pane, 'mine'>
  retrieval?: boolean
  selectRetrieval?: (active: boolean) => void
  visitSearch?: (query: string) => void
  horizon?: boolean
  selectHorizon?: (active: boolean) => void
  visitHorizon?: () => void
  feedback?: boolean
  selectFeedback?: (active: boolean) => void
  visitFeedback?: () => void
  study?: () => void
  zh: boolean
  votes: Vote[]
  target: number[]
  positive: Art[]
  hidden: string[]
  muted: string[]
  mine: boolean
  chooseMine: (value: boolean) => void
  open: (art: Art) => void
  start: () => void
  status: string
  activity?: { owner: string; revision: number }
}
type Group = keyof typeof report.cohorts
const depths = [5, 10, 20, 30] as const
type Depth = (typeof depths)[number]
type Algo = (typeof algorithms)[number]
const metrics = [
  'ndcg',
  'precision',
  'recall',
  'hitRate',
  'accuracy',
  'diversity',
  'coverage',
] as const
type Metric = (typeof metrics)[number]
const pct = (n: number) => (100 * n).toFixed(1) + '%'
const f = (n: number) => n.toFixed(4)
const value = (k: Metric, v: number) => (k === 'ndcg' || k === 'diversity' ? f(v) : pct(v))
const signed = (n: number) => (n > 0 ? '+' : '') + f(n)
const panes = [
  'retrieval',
  'horizon',
  'feedback',
  'v3',
  'compare',
  'study',
  'mine',
  'audit',
] as const
type Pane = (typeof panes)[number]
function save(source: unknown, filename: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(source, null, 2)], { type: 'application/json' }),
  )
  link.download = 'TasteDNA-' + filename + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}
function Grid({
  title,
  cols,
  rows,
  mark,
  note,
}: {
  title: string
  cols: string[]
  rows: ReactNode[][]
  mark?: number
  note?: string
}) {
  return (
    <section className="ev-grid">
      <h2>{title}</h2>
      {note && <p className="note">{note}</p>}
      <div tabIndex={0} role="region" aria-label={title}>
        <table aria-label={title}>
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, ...cells], i) => (
              <tr key={i} className={i === mark ? 'focus' : ''}>
                <th scope="row">{name}</th>
                {cells.map((v, j) => (
                  <td key={j}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
export default function Evaluation(props: Props) {
  const { zh, mine, chooseMine, open } = props
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [section, view] = useState<Exclude<Pane, 'mine'>>(props.initialPane ?? 'v3')
  const [depth, setDepth] = useState<Depth>(20)
  const [group, setGroup] = useState<Group>('all')
  const [metric, setMetric] = useState<Metric>('ndcg')
  const [algo, setAlgo] = useState<Algo>('pair')
  const tab = mine
    ? 'mine'
    : props.retrieval
      ? 'retrieval'
      : props.horizon
        ? 'horizon'
        : props.feedback
          ? 'feedback'
          : section
  const series = report.cohorts[group],
    r = series[depth],
    example = r.example
  const { heldOut, relevant, probes } = report.sampling
  const count = group === 'all' ? report.profiles : report.profiles / 3
  const names = {
    random: t('随机推荐', 'Random'),
    popular: t('模拟热门', 'Popularity'),
    single: t('单一偏好均值', 'Single mean'),
    pair: t('成对学习', 'Pairwise'),
    hybrid: t('旧版混合', 'Original hybrid'),
    multi: t('多兴趣', 'Multi-interest'),
    clip: t('仅 CLIP', 'CLIP only'),
    pixel: t('颜色与构图', 'Color & layout'),
    fusion: t('两类特征融合', 'Combined features'),
    behavior: t('融合并加入负反馈', 'Combined + negatives'),
    comfort: t('熟悉风格', 'Familiar'),
    explore: t('探索新风格', 'Discovery'),
    adaptive: t('当前自适应', 'Adaptive'),
    randomPair: t('随机出题', 'Random pairs'),
    contrast: t('差异最大', 'Most different'),
    uncertain: t('最不确定', 'Most uncertain'),
  }
  const groups = {
    all: t('全部偏好', 'All profiles'),
    visual: t('视觉偏好', 'Visual'),
    semantic: t('语义偏好', 'Semantic'),
    mixed: t('双兴趣', 'Dual interest'),
  }
  const tabs = {
    retrieval: t('图文检索', 'Search'),
    horizon: t('探索效果', 'Exploration'),
    feedback: t('反馈学习', 'Learning'),
    v3: t('新版排序', 'Ranking v3'),
    compare: t('算法对比', 'Algorithms'),
    study: t('冷启动与特征', 'Cold start & features'),
    mine: t('我的实测', 'My evaluation'),
    audit: t('数据检查', 'Data checks'),
  }
  const labels = {
    ndcg: 'NDCG@10',
    precision: 'Precision@10',
    recall: 'Recall@10',
    hitRate: 'Hit Rate@10',
    accuracy: t('偏好准确率', 'Pair accuracy'),
    diversity: t('多样性', 'Diversity'),
    coverage: t('覆盖率', 'Coverage'),
  }
  const explain = {
    ndcg: t(
      '喜欢的作品排得越靠前，得分越高。',
      'Higher scores reward relevant photos near the top.',
    ),
    precision: t(
      '前十张里，模拟用户喜欢的作品占比。',
      'Share of the top ten that the simulated profile likes.',
    ),
    recall: t(
      `模拟用户喜欢的 ${relevant} 张作品中，有多少进入前十。`,
      `Share of ${relevant} relevant works that enter the top ten.`,
    ),
    hitRate: t(
      '前十张里至少有一张命中的模拟用户占比。',
      'Share of profiles with at least one match in the top ten.',
    ),
    accuracy: t(
      `留出的 ${probes} 组对选中，喜欢的作品排名更高的比例。`,
      `Share of ${probes} held-out pairs with the preferred work ranked higher.`,
    ),
    diversity: t(
      '前十张之间的平均 CLIP 余弦距离，越大表示内容差异越大。',
      'Mean CLIP cosine distance among the top ten. Higher means more varied content.',
    ),
    coverage: t(
      '本组所有前十推荐共同覆盖了图库中多少作品。组别人数会影响该指标。',
      'Share of the catalog in this group’s combined top tens. Group size matters.',
    ),
  }
  function select(p: Pane) {
    if (p === 'retrieval' && props.selectRetrieval) {
      props.selectRetrieval(true)
      return
    }
    if (p === 'horizon' && props.selectHorizon) {
      props.selectHorizon(true)
      return
    }
    if (p === 'feedback' && props.selectFeedback) {
      props.selectFeedback(true)
      return
    }
    if (p !== 'mine') {
      view(p)
      if (props.retrieval) props.selectRetrieval?.(false)
      if (props.horizon) props.selectHorizon?.(false)
      if (props.feedback) props.selectFeedback?.(false)
    }
    if ((p === 'mine') !== mine) chooseMine(p === 'mine')
  }
  const ranked = [...algorithms].sort((a, b) => r.models[b][metric] - r.models[a][metric])
  const ci = r.models[algo].ci,
    top = example.top[algo],
    hit = top.filter((id) => example.truth.includes(id)).length
  const comparison = t('相对旧版混合的 NDCG@10 差值', 'NDCG@10 difference vs original hybrid')
  const interval = (c: typeof ci) =>
    signed(c.delta) + '  [' + signed(c.low) + ', ' + signed(c.high) + ']'
  const metricTable = (keys: readonly (Algo | (typeof ablations)[number])[]) =>
    keys.map((k) => [names[k], ...metrics.map((m) => value(m, r.models[k][m]))])
  const cols = [t('方法', 'Method'), ...metrics.map((m) => labels[m])]
  return (
    <main className="wrap inner ev">
      <div className="between ev-title">
        <h1>{t('推荐评测', 'Evaluation')}</h1>
        {props.study && (
          <button className="outline" onClick={props.study}>
            {t('查看推荐表现', 'Recommendation insights')}
          </button>
        )}
        {!mine &&
          tab !== 'v3' &&
          tab !== 'feedback' &&
          tab !== 'horizon' &&
          tab !== 'retrieval' && (
            <button
              className="textBtn"
              onClick={() =>
                tab === 'audit' ? save({ audit, perf }, 'checks') : save(report, 'simulation')
              }
            >
              <Download size={17} />
              {tab === 'audit'
                ? t('导出检查结果', 'Export checks')
                : t('导出模拟结果', 'Export simulation')}{' '}
              · JSON
            </button>
          )}
      </div>
      <div className="ev-tabs">
        {panes.map((p) => (
          <button key={p} aria-pressed={tab === p} onClick={() => select(p)}>
            {tabs[p]}
          </button>
        ))}
      </div>
      {tab === 'retrieval' ? (
        <RetrievalBenchmark
          zh={zh}
          download={save}
          visit={props.visitSearch}
          hidden={props.hidden}
          muted={props.muted}
        />
      ) : tab === 'horizon' ? (
        <HorizonBenchmark zh={zh} download={save} visit={props.visitHorizon} />
      ) : tab === 'feedback' ? (
        <FeedbackBenchmark zh={zh} download={save} visit={props.visitFeedback} />
      ) : tab === 'v3' ? (
        <RankEvaluation zh={zh} />
      ) : mine ? (
        <Personal {...props} />
      ) : tab === 'audit' ? (
        <Checks open={open} zh={zh} />
      ) : (
        <>
          <div className="ev-toolbar between">
            <div className="actions">
              <span className="ev-benchmark-tag">{t('模拟实验', 'Simulation')}</span>
              <label className="select">
                <select
                  value={group}
                  aria-label={t('偏好分组', 'Profile group')}
                  onChange={(e) => setGroup(e.target.value as Group)}
                >
                  {(Object.keys(groups) as Group[]).map((g) => (
                    <option key={g} value={g}>
                      {groups[g]} · {g === 'all' ? report.profiles : report.profiles / 3}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="actions">
              <span>{t('选择组数', 'Training pairs')}</span>
              <div className="switch">
                {depths.map((n) => (
                  <button
                    key={n}
                    aria-pressed={n === depth}
                    className={n === depth ? 'selected' : ''}
                    onClick={() => setDepth(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {tab === 'compare' ? (
            <>
              <div className="ev-split">
                <section className="ev-scores">
                  <div className="between">
                    <h2>{t('推荐表现', 'Ranking quality')}</h2>
                    <label className="select">
                      <select
                        value={metric}
                        aria-label={t('比较指标', 'Metric')}
                        onChange={(e) => setMetric(e.target.value as Metric)}
                      >
                        {metrics.map((m) => (
                          <option value={m} key={m}>
                            {labels[m]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <p className="note">
                    {explain[metric]} {t('点选算法查看样图。', 'Select a method to see photos.')}
                  </p>
                  <div>
                    {ranked.map((k) => (
                      <button
                        key={k}
                        className="ev-row"
                        aria-pressed={k === algo}
                        onClick={() => setAlgo(k)}
                      >
                        <span>{names[k]}</span>
                        <span aria-hidden="true" className="ev-track">
                          <i style={{ width: r.models[k][metric] * 100 + '%' }} />
                        </span>
                        <b>{value(metric, r.models[k][metric])}</b>
                        <CircleCheck size={16} />
                      </button>
                    ))}
                  </div>
                </section>
                <section className="ev-case" aria-live="polite">
                  <div className="between">
                    <h2>
                      {names[algo]} <em>Top 10</em>
                    </h2>
                    <strong>
                      {t('命中 ', 'Matches ')}
                      {hit} / 10
                    </strong>
                  </div>
                  <p className="note">
                    {t('模拟样例', 'Example')} #{String(example.i + 1).padStart(2, '0')} ·{' '}
                    {groups[example.kind as Group]} ·{' '}
                    {t('对勾标出该样例喜欢的作品', 'Ticks mark relevant photos for this profile')}
                  </p>
                  <div className="ev-photos">
                    {top.map((id, i) => {
                      const a = byId[id],
                        match = example.truth.includes(id)
                      return (
                        <button
                          key={id}
                          aria-label={
                            i + 1 + ' · ' + (match ? t('命中 · ', 'Match · ') : '') + desc(a, zh)
                          }
                          onClick={() => open(a)}
                        >
                          <img src={path(a)} alt={desc(a, zh)} />
                          {match && (
                            <i>
                              <Check size={15} strokeWidth={3} />
                            </i>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </section>
              </div>
              <div className="ev-band">
                <div>
                  <strong>
                    {names[algo]} · {comparison}
                  </strong>
                  {algo === 'hybrid' ? (
                    <p>
                      {t(
                        '这是对照算法，切换其他算法可以查看差值。',
                        'Select another method for a paired comparison.',
                      )}
                    </p>
                  ) : (
                    <>
                      <p>
                        {ci.low <= 0 && ci.high >= 0
                          ? t(
                              '区间包含零，暂时无法区分两种方法的高下。',
                              'The interval includes zero. There is no clear winner.',
                            )
                          : ci.high < 0
                            ? t(
                                '在这组模拟偏好下，旧版混合得分更高。',
                                'The original hybrid scores higher for these simulations.',
                              )
                            : t(
                                '在这组模拟偏好下，所选方法得分更高。',
                                'The selected method scores higher for these simulations.',
                              )}
                      </p>
                    </>
                  )}
                </div>
                {algo !== 'hybrid' && (
                  <div>
                    <b>{signed(ci.delta)}</b>
                    <p>
                      95% CI　[{signed(ci.low)}, {signed(ci.high)}]
                    </p>
                  </div>
                )}
              </div>
              <p className="note">
                {t(
                  `每份模拟偏好从 ${heldOut} 张未参与答题的作品中选出最喜欢的 ${relevant} 张作为标准。图表汇总整组结果，样图只展示组内第一份偏好。区间来自 2,000 次配对重采样，不能代表真人体验。`,
                  `Each simulated profile favors ${relevant} of ${heldOut} held-out works. Scores cover the group. Examples show its first profile. Intervals use 2,000 paired resamples and do not measure human satisfaction.`,
                )}
              </p>
              <Grid
                title={t('全部指标', 'All metrics')}
                cols={cols}
                rows={metricTable(algorithms)}
                mark={algorithms.indexOf(algo)}
                note={t(
                  `热门排序来自另外 ${report.referenceProfiles} 份模拟偏好。多兴趣方法使用多个兴趣中心并兼顾多样性，本组有 ` +
                    r.splitCount +
                    ' / ' +
                    count +
                    ' 份偏好形成多个中心，其余按单中心计算。',
                  `Popularity uses ${report.referenceProfiles} independent simulated profiles. Multi-interest diversifies the list and used multiple centers for ` +
                    r.splitCount +
                    ' of ' +
                    count +
                    ' profiles. Others used one center.',
                )}
              />
              <button className="primary ev-next" onClick={() => select('mine')}>
                {t('用我的选择实测', 'Test with my choices')}
              </button>
            </>
          ) : (
            <>
              <Grid
                title={t('答多少组才够？', 'How many choices help?')}
                cols={[
                  t('选择组数', 'Pairs'),
                  labels.ndcg,
                  labels.accuracy,
                  t('画像稳定度', 'Profile stability'),
                  t('前十重合度', 'Top 10 Jaccard'),
                ]}
                rows={depths.map((n) => [
                  n,
                  f(series[n].models.hybrid.ndcg),
                  pct(series[n].models.hybrid.accuracy),
                  f(series[n].stability),
                  f(series[n].jaccard),
                ])}
                mark={depths.indexOf(depth)}
                note={t(
                  '固定旧版混合算法。用两套互不重复的题目给同一份模拟偏好建模，比较画像向量的接近程度与前十名集合的交并比。',
                  'For the original hybrid, compare two independent sets of answers from the same simulated profile. Stability is one minus vector RMSE. Top ten overlap uses intersection over union.',
                )}
              />
              <Grid
                title={t('出题方式', 'Question selection') + ' · ' + depth}
                cols={[
                  t('策略', 'Strategy'),
                  labels.ndcg,
                  labels.accuracy,
                  t('相对自适应的差值与 95% 区间', 'Δ NDCG vs adaptive · 95% CI'),
                ]}
                rows={(['adaptive', 'randomPair', 'contrast', 'uncertain'] as const).map((k) => [
                  names[k],
                  f(r.active[k].ndcg),
                  pct(r.active[k].accuracy),
                  k === 'adaptive' ? '—' : interval(r.active[k].ci),
                ])}
                note={t(
                  '使用相同的训练图库与留出作品。差异最大优先挑选视觉差距大的图，最不确定优先选预测得分接近的两张图。',
                  'All methods use the same training pool and holdout. Contrast favors visually different images. Uncertainty favors pairs with similar predicted scores.',
                )}
              />
              <Grid
                title={t('特征消融', 'Feature ablation') + ' · ' + depth}
                cols={cols}
                rows={metricTable(ablations)}
                note={t(
                  '分别比较图像语义、五项颜色与构图特征、两者等权融合，以及对未选中作品降权的效果。',
                  'Compare semantic features, five visual measurements, an equal blend, and the blend with negative feedback.',
                )}
              />
              <Grid
                title={t('探索新风格的代价', 'Discovery trade-offs') + ' · ' + depth}
                cols={[
                  t('模式', 'Mode'),
                  labels.ndcg,
                  t('新标签作品', 'New tags'),
                  t('高相似图对', 'Similar pairs'),
                  t('最常见标签占比', 'Dominant tag'),
                ]}
                rows={(['hybrid', 'comfort', 'explore'] as const).map((k) => {
                  const m = r.models[k]
                  return [names[k], f(m.ndcg), pct(m.novelty), pct(m.repeat), pct(m.concentration)]
                })}
                note={t(
                  '前十张中带有新标签的作品，可能只是在题目中没见过。高相似图对按 CLIP 余弦相似度至少 0.85 统计。模拟结果不能代表真实喜好。',
                  'New tags are absent from the training picks. Similar pairs have CLIP cosine similarity of at least 0.85. These simulations do not measure real preferences.',
                )}
              />
            </>
          )}
        </>
      )}
    </main>
  )
}
function Personal({ zh, votes, positive, hidden, muted, target, status, start, activity }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [left, right] = useMemo(() => {
    if (!positive.length) return [[], []]
    const blocked = new Set([
      ...positive.map((a) => a.id),
      ...votes.flatMap((v) => [v.a, v.b]),
      ...hidden,
    ])
    const pool = all.filter((a) => !blocked.has(a.id) && !tags(a).some((k) => muted.includes(k)))
    return [personalized(pool, target, positive, [], 0.35), multiRank(pool, target, positive)]
  }, [positive, target, votes, hidden, muted])
  return (
    <div className="ev-me">
      {votes.length !== 20 || !positive.length ? (
        <div className="ev-band">
          <div>
            <h2>{t('它能猜中你的下一次选择吗？', 'Can it predict your next choice?')}</h2>
            <p>
              {t(
                '完成 20 组审美测试后，就能用前几组答案预测后面的选择。也可以先收藏作品，体验推荐盲选。',
                'Finish 20 pairs to check predictions against your later answers. You can also save photos to try a blind comparison.',
              )}
            </p>
          </div>
          <button className="primary" onClick={start}>
            {status}
          </button>
        </div>
      ) : null}
      {positive.length > 0 && <BlindTrial zh={zh} left={left} right={right} />}
      <AnswerReplay zh={zh} votes={votes} hidden={hidden} />
      {activity && <ActivityReport zh={zh} {...activity} />}
    </div>
  )
}
function Checks({ zh, open }: Pick<Props, 'zh' | 'open'>) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const domainSizes = Object.entries(audit.categories)
    .map(([cat, size]) => category(cat as Cat, zh) + ' ' + size)
    .join(t('、', ', '))
  const pairCount = audit.pairCount.toLocaleString(zh ? 'zh-CN' : 'en-US')
  const limit = audit.limits.minCosine.toFixed(2)
  const distance = audit.limits.maxHamming
  return (
    <>
      <div className="ev-stats">
        {[
          [t('成功解码', 'Decoded'), audit.decoded + ' / ' + audit.images],
          [t('不同来源页', 'Unique URLs'), audit.uniqueUrls],
          [t('不同文件内容', 'Unique files'), audit.uniqueBytes],
          [t('特征记录', 'Feature rows'), audit.featureRows],
        ].map(([name, val]) => (
          <div key={name}>
            <p>{name}</p>
            <b>{val}</b>
          </div>
        ))}
      </div>
      <p className="note">
        {t(
          domainSizes +
            '。共 ' +
            audit.credits.distinct +
            ' 个署名，前五个署名占 ' +
            pct(audit.credits.topFiveShare) +
            '。本地检查未验证站外链接的可用性。',
          domainSizes +
            '. The top five of ' +
            audit.credits.distinct +
            ' credits account for ' +
            pct(audit.credits.topFiveShare) +
            '. External links were not tested.',
        )}
      </p>
      <h2 className="ev-sub">
        {t('相似作品复核', 'Similarity review')} · {audit.candidates.length}
      </h2>
      <p className="note">
        {t(
          `共检查 ${pairCount} 对作品。语义相似度 ≥ ${limit} 或构图哈希距离 ≤ ${distance} 时列出候选。可点开查看原图，所有候选均保留。`,
          `${pairCount} pairs checked. CLIP cosine ≥ ${limit} or a difference hash distance ≤ ${distance} flags a pair for review. Open each work to inspect it. All remain in the catalog.`,
        )}
      </p>
      <div className="ev-pairs">
        {audit.candidates.map((c) => (
          <div key={c.a + c.b}>
            {[c.a, c.b].map((id) => (
              <button key={id} onClick={() => open(byId[id])}>
                <img loading="lazy" src={path(byId[id])} alt={desc(byId[id], zh)} />
              </button>
            ))}
            <p>
              {t('语义相似度', 'Cosine')} <b>{c.cosine.toFixed(3)}</b>　
              {t('哈希距离', 'Hash distance')} <b>{c.hamming}</b>
            </p>
          </div>
        ))}
      </div>
      <Grid
        title={t('本机推荐耗时', 'Local ranking time')}
        cols={[
          t('偏好图数', 'Picks'),
          t('候选数', 'Candidates'),
          t('优化前', 'Before'),
          t('首次计算', 'Cold'),
          t('复用缓存', 'Warm'),
        ]}
        rows={perf.cases.map((c) => [
          c.picks,
          c.candidates,
          ...[c.baseline, c.cold, c.warm].map((k) => k.p50 + ' / ' + k.p95),
        ])}
        note={
          t(
            '各列为中位数 / 第 95 百分位，单位毫秒。缓存只复用图片之间的相似度，首次计算有额外开销。此处不含加载图片、网络和渲染耗时。',
            'Median / 95th percentile in milliseconds. Only pairwise photo similarities are cached. First runs add overhead. Image loading, network and rendering are excluded.',
          ) +
          ' ' +
          perf.platform +
          ' · Node ' +
          perf.node +
          ' · n = ' +
          perf.samples
        }
      />
    </>
  )
}
