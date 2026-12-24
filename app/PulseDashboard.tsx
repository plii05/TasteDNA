'use client'

import { useState } from 'react'
import {
  Camera,
  ChartNoAxesCombined,
  Download,
  GalleryHorizontal,
  GalleryVerticalEnd,
  Split,
  UsersRound,
} from 'lucide-react'
import type { summarize, Totals } from '../lib/pulseStats'
import type { Mode, Reason, Step } from '../lib/pulseTypes'
import './pulseDashboard.css'

type Summary = NonNullable<ReturnType<typeof summarize>>
type Props = {
  zh: boolean
  stats: Summary
  source: 'mine' | 'demo' | 'group'
  span: number
  registered?: boolean
  feed: () => void
  practice: () => void
  test: () => void
  download: () => void
}
const copy = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const integer = (n: number) => n.toLocaleString('en-US')
const ratio = (n: number, d: number) => (d > 0 ? n / d : null)
const percent = (value: number | null) => (value === null ? '—' : (100 * value).toFixed(1) + '%')
const rate = (n: number, d: number) => percent(ratio(n, d))
const relative = (n: number, d: number) => integer(n) + ' / ' + integer(d)
const points = (n: number) => (n >= 0.0005 ? '+' : '') + (100 * n).toFixed(1)
const dayMs = 86400000
const dayText = (date: string) => date.slice(5).replace('-', '/')
const metricList = ['views', 'opens', 'saves', 'people'] as const
type Metric = (typeof metricList)[number]
function measure(row: Totals, key: Metric) {
  return key === 'opens' || key === 'saves' ? ratio(row[key], row.views) : row[key]
}
function display(row: Totals, key: Metric) {
  return key === 'opens' || key === 'saves' ? rate(row[key], row.views) : integer(row[key])
}
function Meter({ n, d }: { n: number; d: number }) {
  return (
    <span aria-hidden="true" className="pd28-meter">
      <span style={{ width: d ? (100 * n) / d + '%' : '0%' }} />
    </span>
  )
}

function Trend({ zh, stats, span, source }: Pick<Props, 'stats' | 'zh' | 'span' | 'source'>) {
  const t = copy(zh)
  const { totals } = stats
  const [metric, setMetric] = useState<Metric>('views')
  const [cursor, select] = useState<number>()
  const labels: Record<Metric, string> = {
    people: t('活跃访客', 'Visitors'),
    views: t('有效曝光', 'Exposures'),
    opens: t('点击率', 'Click rate'),
    saves: t('收藏率', 'Save rate'),
  }
  const isRate = metric === 'opens' || metric === 'saves'
  const byDate = new Map(stats.trend.map((r) => [r.date, r]))
  const start = Date.parse(stats.from)
  // Keep calendar gaps. A suppressed day or a rate with no denominator is never a zero.
  const days = Array.from({ length: span }, (_, i) => {
    const date = new Date(start + i * dayMs).toISOString().slice(0, 10)
    const row = byDate.get(date)
    return { date, row, value: row ? measure(row, metric) : null }
  })
  const latest = days.reduce((prev, d, i) => (d.value === null ? prev : i), -1)
  const index = Math.min(span - 1, cursor ?? Math.max(latest, 0))
  const chosen = days[index]
  const high = Math.max(...days.map((d) => d.value ?? 0))
  const scale = isRate
    ? Math.min(1, Math.max(0.1, Math.ceil(high * 10) / 10))
    : Math.max(2, Math.ceil(high / 2) * 2)
  const x = (i: number) => (span === 1 ? 50 : (100 * i) / (span - 1))
  const y = (value: number) => 100 * (1 - value / scale)
  const paths: string[] = []
  days.forEach(({ value }, i) => {
    if (value === null) return
    const point = x(i) + ',' + y(value)
    if (i === 0 || days[i - 1].value === null) paths.push('M' + point)
    else paths[paths.length - 1] += ' L' + point
  })
  const description = chosen.row
    ? [
        t('曝光 ', 'Views ') + integer(chosen.row.views),
        t('打开 ', 'Opens ') + integer(chosen.row.opens),
        t('收藏 ', 'Saves ') + integer(chosen.row.saves),
        t('访客 ', 'Visitors ') + integer(chosen.row.people),
      ].join(' · ')
    : t('无可展示记录', 'No reportable data')
  const axisTicks = [...new Set([0, Math.round((span - 1) / 2), span - 1])]
  return (
    <>
      <div
        className="pd28-metrics"
        role="group"
        aria-label={t('选择趋势指标', 'Choose a trend metric')}
      >
        {metricList.map((m) => (
          <button
            key={m}
            aria-pressed={m === metric}
            onClick={() => {
              setMetric(m)
              select(undefined)
            }}
          >
            <span>{labels[m]}</span>
            <strong>{display(totals, m)}</strong>
            <span>
              {m === 'views'
                ? integer(totals.exposed) + t(' 位看过推荐', ' saw recommendations')
                : m === 'people'
                  ? t('按浏览器去重', 'Unique browsers')
                  : integer(totals[m]) +
                    (m === 'opens' ? t(' 次打开', ' opens') : t(' 次收藏', ' saves'))}
            </span>
          </button>
        ))}
      </div>
      <div className="pd28-split">
        <section className="pd28-trend">
          <div className="pd28-line">
            <h3>{t('每日变化', 'Daily trend')}</h3>
            <span className="pd28-note">
              {labels[metric]} · {t('北京时间', 'UTC+8')}
            </span>
          </div>
          {latest < 0 ? (
            <p className="pd28-missing">
              {source === 'group'
                ? t('暂无达到展示人数的日期。', 'No day has enough visitors to display.')
                : t(
                    '出现有效曝光后，才会显示每日比率。',
                    'Daily rates need at least one exposure.',
                  )}
            </p>
          ) : (
            <>
              <div className="pd28-graph">
                <div className="pd28-axis" aria-hidden="true">
                  {[scale, scale / 2, 0].map((v) => (
                    <span key={v}>{isRate ? Math.round(v * 100) + '%' : integer(v)}</span>
                  ))}
                </div>
                <div className="pd28-plot">
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    {[0, 50, 100].map((v) => (
                      <line
                        x1={0}
                        x2={100}
                        y1={v}
                        y2={v}
                        key={v}
                        stroke="var(--line)"
                        strokeWidth="1"
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                    {paths.map((d, i) => (
                      <path
                        key={i}
                        d={d}
                        stroke="currentColor"
                        strokeWidth="2.5"
                        fill="none"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </svg>
                  {days.map((d, i) =>
                    d.value === null ? null : (
                      <i
                        aria-hidden="true"
                        key={d.date}
                        style={{ left: x(i) + '%', top: y(d.value) + '%' }}
                        data-current={index === i}
                      />
                    ),
                  )}
                  <span
                    className="pd28-marker"
                    aria-hidden="true"
                    style={{ left: x(index) + '%' }}
                  />
                  <input
                    type="range"
                    min={0}
                    max={span - 1}
                    step={1}
                    value={index}
                    aria-label={
                      t('移动查看每日明细', 'Explore daily values') + ' · ' + labels[metric]
                    }
                    aria-valuetext={
                      chosen.date +
                      ' · ' +
                      (chosen.row ? display(chosen.row, metric) + ' · ' : '') +
                      description
                    }
                    onPointerMove={(e) => {
                      if (e.pointerType !== 'mouse') return
                      const box = e.currentTarget.getBoundingClientRect()
                      select(
                        Math.max(
                          0,
                          Math.min(
                            span - 1,
                            Math.round(((e.clientX - box.left) / box.width) * (span - 1)),
                          ),
                        ),
                      )
                    }}
                    onChange={(e) => select(Number(e.target.value))}
                  />
                  <div className="pd28-dates" aria-hidden="true">
                    {axisTicks.map((i) => (
                      <span key={i}>{dayText(days[i].date)}</span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="pd28-detail">
                <strong>
                  {dayText(chosen.date)} · {chosen.row ? display(chosen.row, metric) : '—'}
                </strong>
                <span>{description}</span>
              </div>
              <p className="pd28-note">
                {t(
                  '拖动或用方向键逐日查看。空白表示无可展示数据。',
                  'Drag or use the arrow keys to inspect a day. Gaps have no reportable value.',
                )}
              </p>
            </>
          )}
        </section>
        <section className="pd28-aside">
          <h3>{t('收藏路径', 'Paths to a save')}</h3>
          {totals.saves ? (
            <>
              <strong className="pd28-number">{rate(totals.both, totals.saves)}</strong>
              <p>{t('的收藏发生在打开作品之后。', 'of saves followed an open.')}</p>
              <div className="pd28-stack" aria-hidden="true">
                <span style={{ width: (100 * totals.both) / totals.saves + '%' }} />
              </div>
              <div className="pd28-path">
                <span>{t('先打开再收藏', 'Opened first')}</span>
                <b>{integer(totals.both)}</b>
              </div>
              <div className="pd28-path">
                <span>{t('直接收藏', 'Saved directly')}</span>
                <b>{integer(totals.saves - totals.both)}</b>
              </div>
            </>
          ) : (
            <p>
              {totals.views
                ? t(
                    '还没有收藏。可以在列表里直接点爱心，也可以先打开看大图。',
                    'No saves yet. Save directly in the grid or open a work first.',
                  )
                : t(
                    '看过推荐并收藏后，这里会区分直接收藏和打开后收藏。',
                    'After a save, see whether it came from the grid or followed an open.',
                  )}
            </p>
          )}
          <p className="pd28-note">
            {t(
              '两种路径都计入收藏率。点击率和收藏率均以有效曝光为分母。',
              'Both paths count toward the save rate. Clicks and saves are each divided by exposures.',
            )}
          </p>
        </section>
      </div>
    </>
  )
}

function Modes({ stats, zh, feed, source }: Pick<Props, 'stats' | 'zh' | 'feed' | 'source'>) {
  const t = copy(zh)
  const [order, sort] = useState<'opens' | 'saves'>('saves')
  const labels: Record<Mode, string> = {
    personal: t('精选', 'For you'),
    comfort: t('舒适区', 'Comfort zone'),
    explore: t('新方向', 'Explore more'),
    surprise: t('随机灵感', 'Surprise me'),
    gems: t('小众风格', 'Hidden gems'),
    opposite: t('反向审美', 'Opposite taste'),
    custom: t('自定义', 'Custom'),
  }
  const rows = (Object.keys(labels) as Mode[])
    .flatMap((k) => {
      const value = stats.modes[k]
      return value?.views ? [{ name: labels[k], ...value }] : []
    })
    .sort((a, b) => b.views - a.views)
  const reasons: Record<Reason, string> = {
    fit: t('合我口味', 'Good match'),
    fresh: t('有新发现', 'New discoveries'),
    repetitive: t('过于重复', 'Repetitive'),
    miss: t('不合口味', 'Poor match'),
    other: t('其他', 'Other'),
  }
  const replies = (Object.keys(reasons) as Reason[]).map((k) => ({
    name: reasons[k],
    n: stats.feedback[k],
  }))
  const responses = replies.reduce((n, r) => n + r.n, 0)
  return (
    <div className="pd28-split pd28-divider">
      <section>
        <div className="pd28-line">
          <h3>{t('推荐方式对比', 'Mode comparison')}</h3>
          {rows.length > 0 && (
            <div
              className="pd28-toggle"
              role="group"
              aria-label={t('对比指标', 'Comparison metric')}
            >
              <button aria-pressed={order === 'saves'} onClick={() => sort('saves')}>
                {t('收藏率', 'Save rate')}
              </button>
              <button aria-pressed={order === 'opens'} onClick={() => sort('opens')}>
                {t('点击率', 'Click rate')}
              </button>
            </div>
          )}
        </div>
        {rows.length ? (
          <div className="pd28-modes">
            {rows.map((row) => (
              <div key={row.name}>
                <div className="pd28-line">
                  <span>{row.name}</span>
                  <span>
                    <span className="pd28-note">{relative(row[order], row.views)}</span>{' '}
                    <b>{rate(row[order], row.views)}</b>
                  </span>
                </div>
                <Meter n={row[order]} d={row.views} />
              </div>
            ))}
            <p className="pd28-note">
              {t(
                '按曝光量排序。各方式由访客自行选择，差异可能来自使用者和样本量。',
                'Ordered by exposures. Visitors select their own mode, so audience and sample size can differ.',
              )}
            </p>
          </div>
        ) : (
          <p>
            {source === 'group'
              ? t('暂时没有达到展示人数的推荐方式。', 'No mode meets the audience threshold yet.')
              : t(
                  '浏览推荐并切换方式后，可在这里对比表现。',
                  'Browse recommendations to compare modes here.',
                )}
          </p>
        )}
        <button className="outline" onClick={feed}>
          <GalleryHorizontal />
          {t('浏览推荐', 'Browse recommendations')}
        </button>
      </section>
      <section>
        <h3>{t('推荐反馈', 'Recommendation feedback')}</h3>
        <p className="pd28-note">
          {t(
            '每位访客只计区间内最后一次反馈。',
            'Only the latest response per visitor in the period counts.',
          )}
        </p>
        {responses ? (
          <div className="pd28-feedback">
            {replies.map((r) => (
              <div key={r.name}>
                <span>{r.name}</span>
                <Meter n={r.n} d={responses} />
                <strong>{integer(r.n)}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p>{t('当前区间暂无反馈。', 'No responses in this period.')}</p>
        )}
      </section>
    </div>
  )
}

function Journey({
  zh,
  stats,
  source,
  test,
  practice,
  registered,
}: Pick<Props, 'zh' | 'stats' | 'source' | 'test' | 'practice' | 'registered'>) {
  const t = copy(zh)
  const { steps, totals, funnel } = stats
  const stages = [
    t('到访', 'Visited'),
    t('看到推荐', 'Saw a work'),
    t('打开作品', 'Opened it'),
    t('打开后收藏', 'Saved after opening'),
  ]
  const names: Partial<Record<Step, string>> = {
    start: t('开始测试', 'Started test'),
    complete: t('完成测试', 'Completed test'),
    quick: t('快速挑选', 'Quick picks'),
    feed: t('浏览推荐页', 'Feed'),
    advisor: t('审美顾问', 'Advisor'),
    camp: t('训练营', 'Camp'),
    practice: t('拍摄作业', 'Assignments'),
    submit: t('提交作业', 'Submitted a pair'),
    report: t('成长报告', 'Progress report'),
  }
  const conversions = [
    {
      title: t('测试完成率', 'Test completion'),
      n: stats.completed,
      d: steps.start,
      detail: t('开始测试后完成的人数 / 开始测试人数', 'Finished after starting / started'),
    },
    {
      title: t('快选后看到推荐', 'Exposure after quick picks'),
      n: stats.quickExposed,
      d: steps.quick,
      detail: t(
        '快选当日或之后看到推荐的人数 / 快选人数',
        'Exposed on or after quick picks day / used quick picks',
      ),
    },
    {
      title: t('访客收藏转化', 'Visitor save rate'),
      n: totals.savers,
      d: totals.exposed,
      detail: t(
        '有收藏的人数 / 看到推荐的人数，包含直接收藏',
        'Saved via either path / saw recommendations',
      ),
    },
    {
      title: t('注册转化率', 'Registration rate'),
      n: steps.register,
      d: totals.people,
      detail: t(
        '成功注册人数 / 到访人数。仅自托管版支持注册',
        'Registered / visitors. Registration is self-hosted only.',
      ),
    },
  ]
  return (
    <>
      <div className="pd28-halves">
        <section>
          <h3>{t('推荐转化漏斗', 'Recommendation funnel')}</h3>
          <p className="pd28-note">
            {t(
              '按访客去重，各步百分比为上一步的转化率。',
              'Unique visitors at each step. Percentages use the previous step as the base.',
            )}
          </p>
          <ol className="pd28-funnel">
            {funnel.map((n, i) => (
              <li key={i}>
                <div className="pd28-line">
                  <span>{stages[i]}</span>
                  <span>
                    <b>{integer(n)}</b>
                    {i > 0 && <span className="pd28-note">{rate(n, funnel[i - 1])}</span>}
                  </span>
                </div>
                <Meter n={n} d={totals.people} />
              </li>
            ))}
          </ol>
          <p className="pd28-note">
            {t(
              '漏斗末步只计同一作品先打开再收藏。直接收藏单独计入访客收藏转化。',
              'The last step requires an open then a save of that same work. Visitor save rate also includes direct saves.',
            )}
          </p>
        </section>
        <section className="pd28-aside">
          <h3>{t('关键转化', 'Conversion rates')}</h3>
          {conversions.map(({ title, n, d, detail }, i) => {
            if (i === 3 && !registered && source !== 'demo') return null
            return (
              <div key={title} className="pd28-conversion">
                <div className="pd28-line">
                  <span>{title}</span>
                  <span>
                    <span className="pd28-note">{relative(n, d)}</span> <b>{rate(n, d)}</b>
                  </span>
                </div>
                <p className="pd28-note">{detail}</p>
              </div>
            )
          })}
        </section>
      </div>
      <section className="pd28-divider">
        <h3>{t('在指定日期回来的人', 'Return visits by cohort age')}</h3>
        <p>
          {t(
            '只统计首次记录发生在所选区间、且目标日期已完整结束的访客。分子为恰好在那一天回访的人数。',
            'Visitors must first appear within this period and have a full target day behind them. Only a visit on that exact day counts.',
          )}
        </p>
        <div className="pd28-retention">
          {[1, 7, 30].map((n) => {
            const cell = stats.retention.find((r) => r.day === n)
            return (
              <div key={n}>
                <span>
                  D{n} · {n === 1 ? t('次日', 'Next day') : t('第 ' + n + ' 天', 'Day ' + n)}
                </span>
                <strong className="pd28-number">
                  {cell ? rate(cell.returned, cell.eligible) : '—'}
                </strong>
                <span className="pd28-note">
                  {cell
                    ? relative(cell.returned, cell.eligible) + t(' 位回访', ' returned')
                    : stats.span < n + 2
                      ? t('请选择更长的时间范围', 'Select a longer period')
                      : source === 'group'
                        ? t('到期样本不足', 'Too few eligible visitors')
                        : t('暂无已到期访客', 'No eligible visitors yet')}
                </span>
              </div>
            )
          })}
        </div>
      </section>
      <div className="pd28-halves pd28-divider">
        <section>
          <h3>{t('功能使用人数', 'Feature reach')}</h3>
          <p className="pd28-note">
            {t(
              '每项均按到访人数计算，可重复参与不同功能。',
              'Share of visitors using each feature. A visitor can use several features.',
            )}
          </p>
          <div className="pd28-feedback">
            {(Object.keys(names) as Step[]).map((k) => (
              <div key={k}>
                <span>{names[k]}</span>
                <Meter n={steps[k]} d={totals.people} />
                <b>{relative(steps[k], totals.people)}</b>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h3>{t('下一次尝试', 'What to try next')}</h3>
          <p>
            {steps.start > stats.completed
              ? t(
                  '有 ' +
                    integer(steps.start - stats.completed) +
                    ' 位访客开始了测试，区间内还没有记录到后续完成。可以检查草稿续答入口是否容易找到。',
                  integer(steps.start - stats.completed) +
                    ' visitors started without a later completion in this period. Check how easy it is to resume a draft.',
                )
              : steps.start
                ? t(
                    '开始测试的访客均有完成记录。可继续观察看过推荐的人是否收藏了作品。',
                    'Every starter has a completion. Next, check whether visitors save a recommended work.',
                  )
                : t(
                    '当前区间还没有开始测试的记录。完成 20 组选择后，可以回到这里查看。',
                    'No test starts in this period. Try the 20 comparisons and review your results here.',
                  )}
          </p>
          <button className="outline" onClick={test}>
            <GalleryVerticalEnd />
            {t('审美测试', 'Taste test')}
          </button>
          <p>
            {steps.submit
              ? t(
                  '这段时间有 ' +
                    integer(steps.submit) +
                    ' 位访客提交了拍摄作业。实际提交后，可在成长报告复查练习变化。',
                  integer(steps.submit) +
                    ' visitors submitted a photo pair. Review your own attempts in the progress report.',
                )
              : t(
                  '区间内暂无实拍提交。样片可用于熟悉流程，不计入提交人数。',
                  'No real submissions in this period. Examples let you rehearse without adding a submission.',
                )}
          </p>
          <button className="outline" onClick={practice}>
            <Camera />
            {t('拍摄作业', 'Photo assignments')}
          </button>
        </section>
      </div>
    </>
  )
}

function Experiment({ zh, stats, source, feed }: Pick<Props, 'stats' | 'zh' | 'source' | 'feed'>) {
  const t = copy(zh)
  const { arms, effect } = stats
  const low = effect?.low ?? -1,
    high = effect?.high ?? 1
  const halfWidth = Math.min(
    1,
    Math.max(0.05, Math.ceil(20 * Math.max(Math.abs(low), Math.abs(high))) / 20),
  )
  const position = (d: number) => 50 + (d / halfWidth) * 50 + '%'
  return (
    <>
      <div className="pd28-line">
        <h3>{t('v3.0 排序与收藏行为', 'v3.0 ranking and saves')}</h3>
        <span className="pd28-note">
          {t('主指标 · 浏览器收藏率', 'Primary metric · Browser save rate')}
        </span>
      </div>
      <p>
        {t(
          '自愿参加后按浏览器随机分组，两组探索度均为 35%。只统计完整画像、全部领域且未经调整的默认精选。收藏率按有过收藏的浏览器数除以有效曝光的浏览器数计算。旧版探索度实验不计入。',
          'Opted-in browsers are randomly assigned at 35% variety. Only untuned, full-profile For you exposures across all categories qualify. The rate is saving browsers divided by exposed browsers. Earlier variety trials are excluded.',
        )}
      </p>
      {source === 'demo' && (
        <p className="pd28-note">
          <b>
            {t(
              '模拟数据仅演示读图方法，不能用于判断真实排序效果。',
              'Simulated data demonstrates how to read the chart. It cannot establish real-world performance.',
            )}
          </b>
        </p>
      )}
      <div className="pd28-halves pd28-arms">
        {(['A', 'B'] as const).map((k) => {
          const group = arms[k]
          return (
            <section key={k}>
              <h3>
                <b>{k}</b>
                {k === 'A' ? t('旧版精选', 'Original') : t('多路融合', 'Multi-source')}
              </h3>
              {group ? (
                <>
                  <strong className="pd28-number">{rate(group.savers, group.exposed)}</strong>
                  <p>
                    {relative(group.savers, group.exposed) +
                      t(' 个浏览器有过收藏', ' exposed browsers saved a work')}
                  </p>
                  <Meter n={group.savers} d={group.exposed} />
                  <div className="pd28-line">
                    <span>
                      {t('有效曝光', 'Exposures')} <b>{integer(group.views)}</b>
                    </span>
                    <span>
                      {t('点击率', 'Click rate')} <b>{rate(group.opens, group.views)}</b>
                    </span>
                  </div>
                </>
              ) : (
                <p>
                  {source === 'mine'
                    ? t(
                        '本机没有该组的有效曝光。',
                        'No qualifying exposure for this group on this browser.',
                      )
                    : t('符合条件的浏览器不足 5 个。', 'Under five eligible browsers.')}
                </p>
              )}
            </section>
          )
        })}
      </div>
      {effect ? (
        <section className="pd28-interval">
          <h3>{t('浏览器收藏率差异', 'Difference in browser save rates')} · B − A</h3>
          <strong className="pd28-number">
            {points(effect.diff)} <small>{t('个百分点', 'pp')}</small>
          </strong>
          <p>
            {t('95% 置信区间', '95% confidence interval')} {points(low)} {t('至', 'to')}{' '}
            {points(high)} {t('个百分点', 'pp')}
          </p>
          <div className="pd28-ci" aria-hidden="true">
            <div>
              <i style={{ left: position(low), right: position(-high) }} />
              <b style={{ left: position(effect.diff) }} />
            </div>
            <div>
              <span>{points(-halfWidth)}</span>
              <span>0</span>
              <span>{points(halfWidth)}</span>
            </div>
          </div>
          <p>
            {low <= 0 && high >= 0
              ? t(
                  '区间包含 0。现有样本无法清楚区分两组的收藏转化率。',
                  'The interval includes zero. The current sample does not clearly separate the two save rates.',
                )
              : t(
                  '区间未覆盖 0。请检查分流、观察时长和样本构成，再决定是否扩大验证。',
                  'The interval excludes zero. Review allocation, observation length and audience mix before extending the test.',
                )}
          </p>
          <p className="pd28-note">
            {t(
              '正值表示本期 B 组收藏率较高，负值表示 A 组较高。每组 5 个浏览器仅是展示门槛，样本少时不宜下结论。采用 Newcombe 区间，反复查看会增加误判机会。',
              'Positive values favor B in this sample, negative values favor A. Five browsers per group is only a display threshold. Small samples are inconclusive. Repeated checks of this Newcombe interval can increase false positives.',
            )}
          </p>
        </section>
      ) : (
        <section className="pd28-aside">
          <h3>{t('暂不计算组间差异', 'Comparison not available')}</h3>
          <p>
            {source === 'mine'
              ? t(
                  '单个浏览器只参加一组。请切换到参与者汇总查看真实分组，或在演示中了解计算方法。',
                  'Each browser belongs to one arm. Switch to the participant summary for group data or try the example to see the method.',
                )
              : t(
                  '每组至少需要 5 个发生有效曝光的浏览器，才展示差异和 95% 置信区间。',
                  'At least five exposed browsers per group are needed to show the difference and 95% interval.',
                )}
          </p>
        </section>
      )}
      <button className="outline" onClick={feed}>
        <GalleryHorizontal />
        {t('打开推荐页', 'Open recommendations')}
      </button>
    </>
  )
}

export default function PulseDashboard(props: Props) {
  const { zh, source, stats, download } = props
  const t = copy(zh)
  const [tab, show] = useState(0)
  const labels = [
    t('推荐效果', 'Performance'),
    t('转化与留存', 'Engagement'),
    t('A/B 对照', 'A/B test'),
  ]
  return (
    <section className="pd28" aria-label={t('推荐行为分析', 'Recommendation behavior')}>
      <div className="pd28-bar">
        <div className="pd28-tabs" role="group" aria-label={t('分析视图', 'Report view')}>
          {[ChartNoAxesCombined, UsersRound, Split].map((Icon, i) => (
            <button key={i} aria-pressed={tab === i} onClick={() => show(i)}>
              <Icon />
              {labels[i]}
            </button>
          ))}
        </div>
        <button className="pd28-download" onClick={download}>
          <Download />
          {t('导出数据', 'Export data')}
        </button>
      </div>
      {source === 'demo' && (
        <p className="pd28-demo">
          {t(
            '模拟样本，仅用于演示分析方法，不代表线上表现。',
            'Simulated activity for explaining the method. These are not live outcomes.',
          )}
        </p>
      )}
      {source === 'group' && (
        <p className="pd28-note">
          {t(
            '仅展示主动参与者的汇总。每日、推荐方式、实验组及留存分母不足 5 人时隐藏。',
            'Opt-in participants only. Days, modes, experiment arms and retention bases with fewer than 5 visitors are hidden.',
          )}
        </p>
      )}
      {tab === 0 ? (
        <>
          <Trend key={source + stats.from + stats.to} {...props} />
          <Modes {...props} />
        </>
      ) : tab === 1 ? (
        <Journey {...props} />
      ) : (
        <Experiment {...props} />
      )}
      <details className="pd28-help">
        <summary>{t('如何计算有效曝光和互动？', 'How do exposures and actions count?')}</summary>
        <p>
          {t(
            '在前台页面，作品图片完成加载、没有被遮挡，且至少一半连续可见 1 秒时，记录一次曝光。主动打开或收藏也会立即记为曝光。',
            'A loaded image counts once half or more stays visible and unobscured for a second in the foreground. Opening or saving a work also counts it immediately.',
          )}
        </p>
        <p>
          {t(
            '每次打开推荐页，在同一天、相同筛选条件下，同一作品的曝光、打开、收藏分别只记一次。重新进入页面可产生新曝光。访客以浏览器计，换设备或清除记录可能重复计数。',
            'Each work counts once per action, day, filter and feed visit. Re-entering the feed can create new exposures. A visitor is a browser, so changing device or clearing records can count twice.',
          )}
        </p>
      </details>
    </section>
  )
}
