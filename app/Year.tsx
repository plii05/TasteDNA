'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  Download,
  GalleryHorizontal,
  Images,
  ScanLine,
} from 'lucide-react'
import type { AppState } from '../lib/archive'
import type { Art } from '../lib/engine'
import { axes, category, desc, path, workTitle } from '../lib/gallery'
import { metricNames, traitCopy, type SelectionReport } from '../lib/tasteReport'
import type { Folio } from '../lib/folio'
import { yearFolio, yearReport, yearWords, type YearReport } from '../lib/year'
import { yearPNG } from '../lib/yearPrint'
import { Palette, type Tools } from './ui'
import './year.css'

type Props = {
  tools: Tools
  state: AppState
  now: number
  visit: (id: 'calendar' | 'growth' | 'changes' | 'profile' | 'test') => void
  portfolio: (folio: Folio) => void
}
const strings = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const monthName = (number: number, z: boolean) =>
  z
    ? number + ' 月'
    : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
        number - 1
      ]
const amount = (n: number, z: boolean) => (z ? n + ' 张作品' : n + (n === 1 ? ' work' : ' works'))

function Poster({ report, zh }: { report: YearReport; zh: boolean }) {
  const t = strings(zh)
  const controller = useRef<AbortController | null>(null)
  const [url, setUrl] = useState('')
  const [busy, wait] = useState(false)
  const [error, fail] = useState(false)
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  async function download() {
    if (busy) return
    const run = new AbortController()
    controller.current = run
    wait(true)
    fail(false)
    try {
      const link = document.createElement('a')
      let src = url
      if (!src) {
        const blob = await yearPNG(report, zh, run.signal)
        if (run.signal.aborted) return
        src = URL.createObjectURL(blob)
        setUrl(src)
      }
      link.href = src
      link.download = 'TasteDNA-' + report.year + (report.example ? '-example' : '') + '.png'
      document.body.append(link)
      link.click()
      link.remove()
    } catch {
      if (!run.signal.aborted) fail(true)
    } finally {
      if (!run.signal.aborted) wait(false)
    }
  }
  return (
    <div className="yr-export">
      <button className="outline" disabled={busy} aria-busy={busy} onClick={download}>
        <Download aria-hidden />
        {busy
          ? t('生成中…', 'Preparing…')
          : report.example
            ? t('保存示例海报', 'Save sample PNG')
            : t('保存年度海报', 'Save year PNG')}
      </button>
      {url && (
        <a role="status" href={url} target="_blank" rel="noopener noreferrer">
          {t('打开图片，长按可保存', 'Open PNG to save')}
        </a>
      )}
      {error && (
        <span role="alert">
          {t('请确认图片已加载，再试一次。', 'Check the images and try again.')}
        </span>
      )}
    </div>
  )
}

function Picture({ art, tools, list }: { art: Art; tools: Tools; list: Art[] }) {
  return (
    <button
      className="yr-picture"
      aria-label={desc(art, tools.zh)}
      title={workTitle(art, tools.zh)}
      onClick={() => tools.open(art, list)}
    >
      <img
        src={path(art)}
        alt=""
        style={{ objectPosition: art.cat === 'fashion' ? '50% 22%' : undefined }}
      />
    </button>
  )
}

function Albums({ report, tools }: { report: YearReport; tools: Tools }) {
  const z = tools.zh,
    t = strings(z)
  const { months, shift, works, example } = report
  const [month, setMonth] = useState(0)
  const [limit, setLimit] = useState(12)
  const selected = months[month - 1]
  const list = selected?.works.length ? selected.works : works
  function select(n: number) {
    setMonth(n)
    setLimit(12)
  }
  const index = month && selected?.works.length ? month : 0
  const title = index
    ? monthName(index, z)
    : example
      ? t('示例选集', 'Sample collection')
      : t('全年选图', 'Year collection')
  const change = shift && shift.delta !== 0 ? axes(z)[shift.i][Number(shift.delta > 0)] : ''
  return (
    <section className="yr-albums">
      <div className="yr-line">
        <h2>{example ? t('示例选集', 'Sample collection') : t('按月回看', 'Month by month')}</h2>
        {!!index && (
          <button className="textBtn" onClick={() => select(0)}>
            {t('查看全年', 'View all months')}
          </button>
        )}
      </div>
      {shift && (
        <p className="yr-note">
          {change
            ? t(
                monthName(shift.last, true) +
                  '与 ' +
                  monthName(shift.first, true) +
                  '相比，选图均值差距最大的是「' +
                  metricNames(true)[shift.i] +
                  '」，从 ' +
                  shift.a +
                  ' 到 ' +
                  shift.b +
                  '，偏向「' +
                  change +
                  '」。',
                'The largest difference between ' +
                  monthName(shift.first, false) +
                  ' and ' +
                  monthName(shift.last, false) +
                  ' was ' +
                  metricNames(false)[shift.i].toLowerCase() +
                  ', from ' +
                  shift.a +
                  ' to ' +
                  shift.b +
                  ' toward ' +
                  change.toLowerCase() +
                  '.',
              )
            : t(
                '有记录的首尾两个月，八项均值取整后相同。',
                'All eight rounded averages agree in the first and last recorded months.',
              )}
          {t(
            ' 仅比较有记录的首尾两个月，选图数量和领域都会影响结果。',
            ' This compares selections in the first and last recorded months. Sample size and subject mix matter.',
          )}
        </p>
      )}
      {!example && (
        <div className="yr-months" role="group" aria-label={t('选择月份', 'Choose month')}>
          {months.map((m) => (
            <button
              key={m.number}
              disabled={!m.days}
              aria-pressed={index === m.number}
              onClick={() => select(index === m.number ? 0 : m.number)}
              aria-label={monthName(m.number, z) + ' · ' + amount(m.works.length, z)}
            >
              <span>{monthName(m.number, z)}</span>
              <div>{m.cover ? <img src={path(m.cover)} alt="" /> : '–'}</div>
            </button>
          ))}
        </div>
      )}
      <div className="yr-line yr-view">
        <h3 aria-live="polite">
          {!example && title + '  ·  '}
          {amount(list.length, z)}
        </h3>
        {tools.immerse && (
          <button className="textBtn" onClick={() => tools.immerse?.(list, list[0], title)}>
            <GalleryHorizontal />
            {t('沉浸看展', 'Immersive view')}
          </button>
        )}
      </div>
      <div className="yr-grid">
        {list.slice(0, limit).map((a) => (
          <Picture key={a.id} art={a} tools={tools} list={list} />
        ))}
      </div>
      {list.length > limit && (
        <button className="outline yr-more" onClick={() => setLimit((n) => n + 24)}>
          {t('加载更多', 'Show more')}
        </button>
      )}
    </section>
  )
}

function Analysis({ data, tools }: { data: SelectionReport; tools: Tools }) {
  const z = tools.zh,
    t = strings(z)
  const [selected, choose] = useState<number>()
  const row = data.rows.find((r) => r.i === selected) ?? data.rows[0]
  const copy = traitCopy(row, z)
  const order = [...data.works].sort((a, b) => a.v[row.i] - b.v[row.i])
  const pair = order.length > 1 ? [order[0], order.at(-1)!] : order
  const names = metricNames(z)
  return (
    <section className="yr-analysis">
      <div>
        <h2>{t('画面里的共同点', 'Visual signatures')}</h2>
        <p className="yr-note">
          {t(
            '点击维度，对照选图与相同领域配比的图库均值。特征值为画面估计，取值 0–100。',
            'Select a trait to compare the collection with a gallery average matched by domain mix. Scores are visual estimates on a 0–100 scale.',
          )}
        </p>
        <div className="yr-chart">
          <div>
            <span>{t('维度', 'Trait')}</span>
            <span>{t('选图', 'Works')}</span>
            <span>{t('图库', 'Gallery')}</span>
          </div>
          {[...data.rows]
            .sort((a, b) => a.i - b.i)
            .map((r) => (
              <button key={r.i} aria-pressed={row.i === r.i} onClick={() => choose(r.i)}>
                <span>{names[r.i]}</span>
                <span className="yr-track" aria-hidden>
                  <i style={{ left: r.reference + '%' }} />
                  <b style={{ left: r.selected + '%' }} />
                </span>
                <span>{r.selected}</span>
                <span>{r.reference}</span>
              </button>
            ))}
        </div>
      </div>
      <div className="yr-detail">
        <div className="yr-pair">
          {pair.map((a) => (
            <div key={a.id}>
              <Picture art={a} list={order} tools={tools} />
              <span>{copy.metric + ' ' + Math.round(a.v[row.i] * 100)}</span>
            </div>
          ))}
        </div>
        <div className="yr-caption" aria-live="polite">
          <h3>{copy.labels[0] + '  0 — 100  ' + copy.labels[1]}</h3>
          <p>
            {row.side === null
              ? t('选图与图库均值相差不到 3 点。', 'The two averages are less than 3 points apart.')
              : t(
                  '选图均值比图库更偏「' + copy.word + '」' + Math.abs(row.delta) + ' 点。',
                  'The collection leans ' +
                    Math.abs(row.delta) +
                    (Math.abs(row.delta) === 1 ? ' point' : ' points') +
                    ' toward ' +
                    copy.word.toLowerCase() +
                    ' compared with the gallery.',
                )}
          </p>
          <p>{copy.tip}</p>
        </div>
      </div>
    </section>
  )
}

export default function Year({ tools, state, now, visit, portfolio }: Props) {
  const z = tools.zh,
    t = strings(z)
  const [year, pick] = useState<number>()
  const report = useMemo(
    () => yearReport(state, now || Date.now(), year),
    [state.history, state.calendar, state.hidden, state.muted, now, year],
  )
  const { analysis, works, example } = report
  const top = analysis?.domains[0]
  const sourceKey = [report.year, z, example, report.active, ...works.map((a) => a.id)].join('/')
  return (
    <main className="wrap yr-page">
      <div className="yr-top yr-line">
        <h1>{t('年度审美报告', 'Year in review')}</h1>
        <div className="actions">
          {report.years.length > 1 && (
            <label className="yr-year">
              <select
                value={report.year}
                aria-label={t('选择年份', 'Choose year')}
                onChange={(e) => pick(Number(e.target.value))}
              >
                {report.years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden />
            </label>
          )}
          {analysis && <Poster key={sourceKey} report={report} zh={z} />}
        </div>
      </div>
      {analysis && top ? (
        <div key={report.year}>
          <section className="yr-cover">
            <div className="yr-intro">
              <div className="yr-yearline">
                <span>{report.year}</span>
                {example ? (
                  <strong>{t('图库示例', 'Gallery example')}</strong>
                ) : (
                  <span>
                    {t(
                      report.active + ' 个月有记录',
                      report.active + (report.active === 1 ? ' month' : ' months') + ' on record',
                    )}
                  </span>
                )}
              </div>
              <h2>{yearWords(analysis, z)}</h2>
              {example ? (
                <p>
                  {t(
                    '这是用图库作品制作的示例。去日历记下一张图，或完成一次测试，就能看到自己的报告。',
                    'This example uses an editorial selection. Save a calendar entry or finish a test to see your report.',
                  )}
                </p>
              ) : (
                <p>
                  {t(
                    '共 ' +
                      report.dates +
                      ' 天有记录，留下 ' +
                      works.length +
                      ' 张不同作品，覆盖 ' +
                      analysis.domains.length +
                      ' 个领域。',
                    amount(works.length, false) +
                      ' across ' +
                      analysis.domains.length +
                      (analysis.domains.length === 1 ? ' domain' : ' domains') +
                      ' on ' +
                      report.dates +
                      (report.dates === 1 ? ' recorded date.' : ' recorded dates.'),
                  )}
                  {works.length < 3
                    ? t(
                        ' 作品还少，先看看颜色和构图。',
                        ' A small sample. Start with color and composition.',
                      )
                    : analysis.domains[1]?.n !== top.n &&
                      t(
                        ' 其中' + category(top.cat, z) + '最多，有 ' + top.n + ' 张。',
                        ' ' + category(top.cat, z) + ' leads with ' + amount(top.n, false) + '.',
                      )}
                </p>
              )}
              <div className="yr-swatches">
                <Palette colors={report.palette} zh={z} />
              </div>
              <div className="actions">
                {example && (
                  <button className="primary" onClick={() => visit('calendar')}>
                    <CalendarDays />
                    {t('去日历选图', 'Open calendar')}
                  </button>
                )}
                <button
                  className={example ? 'textBtn' : 'primary'}
                  onClick={() => {
                    const book = yearFolio(report, z)
                    if (book) portfolio(book)
                  }}
                >
                  <BookOpen />
                  {example
                    ? t('用示例创作', 'Use sample works')
                    : t('制作年度作品集', 'Make a year portfolio')}
                </button>
              </div>
            </div>
            <div className={'yr-wall yr-wall-' + report.cover.length}>
              {report.cover.map((art) => (
                <Picture key={art.id} art={art} list={works} tools={tools} />
              ))}
            </div>
          </section>
          <details className="yr-source">
            <summary>
              {example
                ? t('示例与统计说明', 'About the example')
                : t(
                    '日历 ' +
                      report.calendar +
                      ' 天 · 偏好快照 ' +
                      report.snapshots +
                      ' 天 · 统计说明',
                    report.calendar +
                      ' calendar dates · ' +
                      report.snapshots +
                      ' snapshot dates · How it works',
                  )}
            </summary>
            <p>
              {t(
                '只计截至今天已保存的日历记录和带日期的偏好快照，同一天取最后一份快照。日期按本机时间计算。手动补记的图片按日历日期归档，快照可能包含以前的收藏。日期重叠只算一天，同一张图一年只计一次，各月单独去重。',
                'This uses calendar dates through today and the last dated preference snapshot each day, in local time. Backfilled entries use their calendar date. Snapshots may contain older saves. Overlapping dates count once. Works are deduplicated for the year and separately within each month.',
              )}
            </p>
            <p>
              {t(
                '隐藏作品和屏蔽风格已排除。最多保留最近 30 份偏好快照。随笔和个人署名不会进入报告。',
                'Hidden works and muted styles are excluded. History retains up to 30 snapshots. Notes and profile details stay out of the report.',
              )}
            </p>
            <p>
              {t(
                '色板由作品色值合并得到。至少三张作品时，按选图与同领域图库均值的差距提取最多两个关键词。年度作品集按首次出现月份挑选，最多 12 张。',
                'Swatches group similar colors. With three or more works, up to two keywords reflect the largest differences from domain-matched averages. The portfolio takes up to 12 works balanced across months of first appearance.',
              )}
            </p>
          </details>
          <Albums report={report} tools={tools} />
          {works.length > 1 && <Analysis data={analysis} tools={tools} />}
        </div>
      ) : (
        <section className="yr-empty">
          <Images />
          <h2>{t(report.year + ' 年暂无可见记录', 'No visible records for ' + report.year)}</h2>
          <p>
            {t(
              '保存今天的日历选图或完成一次测试，记录会出现在对应年份。',
              'Save a calendar entry or complete a test. Records appear in their corresponding year.',
            )}
          </p>
        </section>
      )}
      <div className="yr-links actions">
        <button className="textBtn" onClick={() => visit('calendar')}>
          <CalendarDays />
          {t('灵感日历', 'Calendar')}
        </button>
        {report.snapshots > 1 ? (
          <button className="textBtn" onClick={() => visit('changes')}>
            <ChartNoAxesCombined />
            {t('审美变化', 'Taste shifts')}
          </button>
        ) : (
          <button className="textBtn" onClick={() => visit('test')}>
            <ScanLine />
            {t('审美测试', 'Take the test')}
          </button>
        )}
        <button className="textBtn" onClick={() => visit('growth')}>
          {t('审美成长', 'Taste growth')}
        </button>
        <button className="textBtn" onClick={() => visit('profile')}>
          {t('我的主页', 'My profile')}
        </button>
      </div>
    </main>
  )
}
