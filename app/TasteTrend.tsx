'use client'
import { useState } from 'react'
import { axes, byId, desc, path } from '../lib/gallery'
import type { Entry } from '../lib/archive'
import { tasteTrend, trendText, type TrendSpan, type Trend } from '../lib/tasteTrend'
import type { Tools } from './ui'
import './tasteTrend.css'

type Props = {
  tools: Tools
  history: Entry[]
  compare: (first: number, second: number, axis: number | null) => void
}

function Line({ values }: { values: number[] }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        points={values
          .map((v, i) => [(i * 100) / (values.length - 1), 100 - v].join(','))
          .join(' ')}
      />
    </svg>
  )
}

function Evidence({
  title,
  empty,
  ids,
  tools,
}: {
  title: string
  empty: string
  ids: string[]
  tools: Tools
}) {
  const works = ids.filter((id) => Object.hasOwn(byId, id)).map((id) => byId[id])
  return (
    <div>
      <h3>
        {title} <small>· {works.length}</small>
      </h3>
      {works.length ? (
        <div className="tt-strip">
          {works.slice(0, 6).map((a, i) => (
            <button key={a.id} onClick={() => tools.open(a, works)}>
              <img alt={desc(a, tools.zh)} src={path(a)} loading="lazy" />
              {i === 5 && works.length > 6 && <span>+{works.length - 6}</span>}
            </button>
          ))}
        </div>
      ) : (
        <p>{empty}</p>
      )}
    </div>
  )
}

function Chart({ trend, tools, compare }: Pick<Props, 'compare' | 'tools'> & { trend: Trend }) {
  const { days, traits } = trend
  const zh = tools.zh
  const t = (cn: string, en: string) => (zh ? cn : en)
  const labels = axes(zh)
  const [axis, choose] = useState<number | null>(null)
  const [focus, move] = useState<number | null>(null)
  const trait = traits.find((r) => r.index === axis) ?? traits[0]
  const last = days.length - 1
  const at = Math.min(focus ?? last, last)
  const selected = days[at]
  const date = (ms: number) =>
    new Date(ms).toLocaleDateString(zh ? 'zh-CN' : 'en-GB', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  const stamp = date(selected.at)
  const score = trait.values[at]
  const name = labels[trait.index]
  const previous = at ? 0 : 1
  const pair = [days[previous].index, selected.index].sort((a, b) => a - b)
  const pick = (value: number) => move(value === last ? null : value)
  return (
    <>
      <div className="tt-charts">
        <div className="tt-traits" role="group" aria-label={t('首尾变化', 'First to last')}>
          <div className="tt-header">
            <span>{t('按首尾差值排序', 'By net change')}</span>
            <span>{t('首次', 'First')}</span>
            <span>{t('末次', 'Last')}</span>
          </div>
          {traits.map((r) => (
            <button
              key={r.index}
              aria-pressed={r.index === trait.index}
              onClick={() => choose(r.index)}
              aria-label={labels[r.index].join(' / ') + ' · ' + r.start + ' → ' + r.end}
            >
              <span>{labels[r.index].join(' / ')}</span>
              <Line values={r.values} />
              <span>{r.start}</span>
              <b>{r.end}</b>
            </button>
          ))}
        </div>
        <div className="tt-figure">
          <div className="tt-readout" aria-live="polite">
            <div>
              <h3>{name.join(' / ')}</h3>
              <p>
                {stamp} · {t('记录 ', 'Record ')}
                {selected.index + 1}
              </p>
              <p>
                {t(
                  '有效选择 ' +
                    selected.entry.effective +
                    ' 组 · 偏好作品 ' +
                    selected.entry.ids.length +
                    ' 张',
                  selected.entry.effective +
                    (selected.entry.effective === 1 ? ' response' : ' responses') +
                    ' · ' +
                    selected.entry.ids.length +
                    (selected.entry.ids.length === 1 ? ' work' : ' works'),
                )}
              </p>
            </div>
            <strong>{score}</strong>
          </div>
          <div className="tt-body">
            <div className="tt-scale">
              <span>{name[1]} · 100</span>
              <span>50</span>
              <span>{name[0]} · 0</span>
            </div>
            <div className="tt-plot">
              <Line values={trait.values} />
              {trait.values.map((value, i) => (
                <span
                  key={i}
                  className={i === at ? 'tt-active' : ''}
                  style={{ left: (100 * i) / last + '%', bottom: value + '%' }}
                />
              ))}
              <input
                type="range"
                min={0}
                max={last}
                step={1}
                value={at}
                onChange={(e) => pick(+e.target.value)}
                aria-label={t('选择记录日', 'Choose a recorded day')}
                aria-valuetext={stamp + ' · ' + score}
              />
            </div>
          </div>
          <div className="tt-dates">
            <span>{date(days[0].at)}</span>
            <span>{date(days[last].at)}</span>
          </div>
          <p className="tt-guide">
            {t(
              '记录日等距排列。点击或拖动查看当天最后一条记录。',
              'Recorded days are evenly spaced. Tap or drag to inspect each day’s last record.',
            )}
          </p>
          <div className="tt-caption">
            <span>
              {t('期间最低 / 最高', 'Low / high')}{' '}
              <b>
                {trait.min} / {trait.max}
              </b>
            </span>
            <button className="textBtn" onClick={() => compare(pair[0], pair[1], trait.index)}>
              {at
                ? t('与首日对比', 'Compare with first')
                : t('与下次记录对比', 'Compare with next')}
            </button>
          </div>
        </div>
      </div>
      <div className="tt-evidence">
        <Evidence
          tools={tools}
          ids={trend.common}
          title={t('每个记录日都出现的作品', 'Present on every recorded day')}
          empty={t('没有作品出现在所有记录日。', 'No work is present on every recorded day.')}
        />
        <Evidence
          tools={tools}
          ids={trend.newIds}
          title={t('末次有、首次没有的作品', 'In the last record, absent from the first')}
          empty={t(
            '最后一天的作品在首日均已出现。',
            'All works in the last record also appear in the first.',
          )}
        />
      </div>
      <p className="tt-guide">
        {t(
          '作品来自测试选择、收藏和计入偏好的灵感板。一直保留的收藏也会反复出现，不能据此判断选择次数。',
          'Works include test picks, saves and boards included in your profile. A saved work can persist across days without being chosen again.',
        )}
      </p>
    </>
  )
}

export default function TasteTrend({ history, tools, compare }: Props) {
  const zh = tools.zh
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [span, setSpan] = useState<TrendSpan>(0)
  const trend = tasteTrend(history, Date.now(), span)
  const { days, skipped, edits } = trend
  return (
    <section className="tt" aria-label={t('跨日变化', 'Across days')}>
      <div className="tt-heading">
        <h2>{t('跨日变化', 'Across days')}</h2>
        <div className="tt-ranges" role="group" aria-label={t('时间范围', 'Time window')}>
          {([0, 30, 90] as const).map((n) => (
            <button key={n} aria-pressed={n === span} onClick={() => setSpan(n)}>
              {n ? t('近 ' + n + ' 天', n + ' days') : t('全部', 'All')}
            </button>
          ))}
        </div>
      </div>
      <p className="tt-summary" aria-live="polite">
        {trendText(trend, zh)}
      </p>
      <p className="tt-method">
        {t(
          '以最新记录日为终点，按本地日期每天只取最后一条。',
          'Windows end on your latest recorded day. Only the last record per local date counts.',
        )}
        {!!edits &&
          t(
            ' 已略过同日较早的 ' + edits + ' 条记录。',
            ' Earlier same-day records omitted · ' + edits + '.',
          )}
        {!!skipped &&
          t(
            ' 未纳入日期未知、无效或在未来的记录 ' + skipped + ' 条。',
            ' Missing, invalid or future dates omitted · ' + skipped + '.',
          )}
        {days.length === 2 &&
          t(' 只有两个记录日，只能比较首尾。', ' Two dates only allow a direct comparison.')}
        {days.length > 1 &&
          t(' 旧版分数可能基于不同的图库。', ' Earlier scores may use a different gallery.')}
      </p>
      {days.length >= 2 ? (
        <Chart key={span} trend={trend} tools={tools} compare={compare} />
      ) : span && trend.totalDays >= 2 ? (
        <button className="textBtn" onClick={() => setSpan(0)}>
          {t('查看全部记录日', 'View all recorded days')}
        </button>
      ) : history.length > 1 ? (
        <button
          className="textBtn"
          onClick={() => compare(history.length - 2, history.length - 1, null)}
        >
          {t('对比最近两条记录', 'Compare last two records')}
        </button>
      ) : null}
    </section>
  )
}
