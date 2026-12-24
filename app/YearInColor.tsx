'use client'

import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { type Entry } from '../lib/archive'
import { axes, desc, path } from '../lib/gallery'
import { downloadPNG } from '../lib/poster'
import { commonStyles, monthName, retrospect, shiftText, type Period } from '../lib/retrospect'
import { yearPoster } from '../lib/yearPoster'
import { Palette, type Tools } from './ui'

function Summary({ data, zh }: { data: Period; zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const stamp = (at: number) =>
    new Date(at).toLocaleDateString(zh ? 'zh-CN' : 'en-GB', { day: 'numeric', month: 'short' })
  const first = stamp(data.first.at),
    last = stamp(data.last.at)
  const scope = data.count === 1 ? ' entry' : ' entries'
  const { labels, count } = commonStyles(data, zh)
  return (
    <div className="ht-summary">
      <p className="ht-stamp">
        {first === last ? first : first + ' – ' + last} · {data.count}
        {t(' 条记录', scope)} · {data.works.length}
        {t(' 张作品', data.works.length === 1 ? ' image' : ' images')}
      </p>
      <h3>
        {data.count === 1
          ? t('记录的风格', 'Recorded style')
          : labels.length > 1
            ? t('出现次数并列第一的风格', 'Most frequent styles · tied')
            : t('最常见的风格', 'Most frequent style')}
      </h3>
      <div className="ht-styles">
        {labels.map((name) => (
          <span key={name}>
            {name} <small>× {count}</small>
          </span>
        ))}
      </div>
      <p>{shiftText(data, zh)}</p>
      {data.differentScopes && (
        <p className="note">
          {t(
            '首尾测试的领域不同，结果可能受选题影响。',
            'The first and last tests cover different categories, which may affect the comparison.',
          )}
        </p>
      )}
      {data.changes.length > 0 && (
        <details>
          <summary>{t('查看八项首尾变化', 'Compare all eight traits')}</summary>
          {[...data.changes]
            .sort((a, b) => a.index - b.index)
            .map(({ index, start, end }) => (
              <div key={index} className="ht-annual-row">
                <span>{axes(zh)[index].join(' / ')}</span>
                <span>
                  {start} → {end}
                </span>
              </div>
            ))}
          <p className="note">
            {t(
              '按时间对比本时段首尾两条记录。分数越高，越靠近右侧描述。',
              'First and last records in this period, by date. Higher scores lean toward the right label.',
            )}
          </p>
        </details>
      )}
    </div>
  )
}

export default function YearInColor({ history, tools }: { history: Entry[]; tools: Tools }) {
  const zh = tools.zh
  const t = (cn: string, en: string) => (zh ? cn : en)
  const { years, unknown } = useMemo(() => retrospect(history), [history])
  const [selection, choose] = useState<{ year: number; month?: number }>()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const annual = years.find((row) => row.year === selection?.year) ?? years[0]
  if (!annual)
    return (
      <section className="ht-no-year">
        <h2>{t('还没有带日期的记录', 'No dated records yet')}</h2>
        <p className="note">
          {t(
            '日期未知的旧档案保留在记录对比里。完成一次测试或保存偏好，就能开始年度回顾。',
            'Undated records stay in the comparison view. Retake the test or save a snapshot to start your year in color.',
          )}
        </p>
      </section>
    )
  const current =
    annual.months[
      selection?.year === annual.year && selection.month !== undefined ? selection.month : -1
    ] ?? annual.months[new Date(annual.last.at).getMonth()]!
  async function save() {
    setSaving(true)
    setFailed(false)
    try {
      await downloadPNG(await yearPoster(annual, zh), 'Year in Color ' + annual.year)
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }
  return (
    <section className="ht-year">
      <div className="ht-year-head">
        <label className="ht-year-label">
          {t('回顾年份', 'Review year')}
          <span className="select">
            <select
              value={annual.year}
              aria-label={t('回顾年份', 'Review year')}
              disabled={saving}
              onChange={(event) => {
                choose({ year: Number(event.target.value) })
                setFailed(false)
              }}
            >
              {years.map(({ year }) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </span>
        </label>
        <button className="outline" onClick={save} disabled={saving}>
          <Download size={17} />
          {saving ? t('正在制作…', 'Preparing…') : t('保存年度回顾 PNG', 'Save yearly PNG')}
        </button>
      </div>
      {failed && (
        <p className="note" role="alert">
          {t('年度回顾导出失败，请重试。', 'Could not export the yearly review. Please try again.')}
        </p>
      )}
      <div className="ht-year-grid">
        <section className="ht-year-intro">
          <h2>{t(annual.year + ' 年回顾', annual.year + ' in review')}</h2>
          <p className="note">
            {t('有记录的月份', 'Months with records')}　{annual.coverage} / 12
          </p>
          <Summary data={annual} zh={zh} />
        </section>
        <section className="ht-calendar">
          <h2>{t('月度色彩', 'Monthly palettes')}</h2>
          <p className="note">
            {t(
              '选择有记录的月份，查看色卡与作品。空白月份没有记录。',
              'Pick a month to see its colors and images. Blank months have no records.',
            )}
          </p>
          <div className="ht-months">
            {annual.months.map((part, i) => (
              <button
                key={i}
                type="button"
                disabled={!part}
                aria-pressed={i === current.month}
                aria-label={
                  monthName(i, zh) +
                  ' · ' +
                  (part
                    ? part.count + t(' 条记录', part.count === 1 ? ' entry' : ' entries')
                    : t('无记录', 'No records'))
                }
                onClick={() => choose({ year: annual.year, month: i })}
              >
                <span>{monthName(i, zh)}</span>
                <span className="ht-swatches" aria-hidden="true">
                  {part?.colors.map((c) => (
                    <i key={c} style={{ background: c }} />
                  ))}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
      <section className="ht-year-grid ht-selected">
        <div aria-live="polite">
          <h2>
            {t(
              annual.year + ' 年 ' + monthName(current.month, true),
              monthName(current.month, false) + ' ' + annual.year,
            )}
          </h2>
          <Summary data={current} zh={zh} />
        </div>
        <div>
          <div className={'ht-shots ht-n' + Math.min(current.works.length, 3)}>
            {current.works.slice(0, 3).map((art) => (
              <button key={art.id} onClick={() => tools.open(art)}>
                <img src={path(art)} alt={desc(art, zh)} />
              </button>
            ))}
          </div>
          <Palette colors={current.colors} zh={zh} />
          <p className="note">
            {t(
              '取色使用当月去重后的选图和收藏。点色块复制 HEX。',
              'Colors use distinct picks and saves for this month. Select a swatch to copy its HEX value.',
            )}
          </p>
        </div>
      </section>
      <p className="note ht-scope">
        {t(
          '按本地日历统计现有记录，测试和手动保存各算一次。',
          'Based on retained records in local time. Each test and manual snapshot counts once.',
        )}
        {unknown > 0 &&
          t(
            '已排除 ' + unknown + ' 条日期未知的记录。',
            ' Excludes ' + unknown + (unknown === 1 ? ' undated entry.' : ' undated entries.'),
          )}
      </p>
    </section>
  )
}
