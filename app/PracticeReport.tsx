'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Download,
  ImageDown,
  LockKeyhole,
  Trash2,
  Upload,
} from 'lucide-react'
import type { Journal } from '../lib/campJournal'
import { dateKey } from '../lib/calendar'
import { axisNames } from '../lib/photoInsights'
import { brief, grade, recommendPractice, type Attempt } from '../lib/practice'
import { logLimit, readPractice, serializePractice, type LogStatus } from '../lib/practiceLog'
import { Dialog } from './ui'
import './practiceReport.css'

type Props = {
  zh: boolean
  rows: Attempt[]
  journal: Journal
  status: LogStatus
  replace: (rows: Attempt[]) => void
  start: (day: number) => void
  card: () => void
}
const words = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const signed = (value: number) => (value > 0 ? '+' + value : String(value))
const pad = (n: number) => String(n).padStart(2, '0')
function stamp(at: number) {
  const time = new Date(at)
  return dateKey(at) + ' · ' + pad(time.getHours()) + ':' + pad(time.getMinutes())
}

function Attempts({ zh, rows, status, replace, start }: Omit<Props, 'card' | 'journal'>) {
  const t = words(zh)
  const [limit, show] = useState(5)
  const [busy, loading] = useState(false)
  const [error, warn] = useState('')
  const [change, changed] = useState<{ kind: 'restore' | 'delete'; json: string }>()
  const [pending, confirm] = useState<
    { source: string } & (
      { kind: 'restore'; data: Attempt[] } | { kind: 'delete'; index: number; row: Attempt }
    )
  >()
  const input = useRef<HTMLInputElement>(null)
  const json = serializePractice(rows)
  async function inspect(file: File) {
    warn('')
    changed(undefined)
    if (file.size > 128 * 1024) {
      warn(
        t(
          '文件超过 128 KB，请选择实拍记录的 JSON 备份。',
          'File exceeds 128 KB. Choose a practice JSON backup.',
        ),
      )
      return
    }
    loading(true)
    try {
      const data = readPractice((await file.text()).replace(/^\uFEFF/, ''))
      if (!data.length)
        warn(t('备份为空，现有记录已保留。', 'This backup is empty. Your records are unchanged.'))
      else confirm({ kind: 'restore', data, source: json })
    } catch {
      warn(
        t(
          '无法读取实拍备份，请检查文件版本、格式和重复记录。',
          'Invalid practice backup. Check the version, format and duplicate entries.',
        ),
      )
    } finally {
      loading(false)
    }
  }
  function apply() {
    if (!pending || status === 'conflict') return
    confirm(undefined)
    if (json !== pending.source) {
      warn(t('记录已变动，请重新检查后再操作。', 'Records have changed. Please review them again.'))
      return
    }
    if (pending.kind === 'restore') show(5)
    const updated =
      pending.kind === 'restore' ? pending.data : rows.filter((_, i) => i !== pending.index)
    changed({ kind: pending.kind, json: serializePractice(updated) })
    replace(updated)
  }
  const [download, setDownload] = useState<{ json: string; url: string }>()
  useEffect(() => {
    if (!rows.length) return
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    setDownload({ json, url })
    return () => URL.revokeObjectURL(url)
  }, [json, rows.length])
  const backup = !!rows.length && (
    <a
      className="outline"
      download={'TasteDNA-Practice-' + dateKey(rows[0].at) + '.json'}
      href={download?.json === json ? download.url : undefined}
    >
      <Download />
      {t('下载 JSON 备份', 'Download JSON')}
    </a>
  )
  const title =
    pending?.kind === 'restore'
      ? t('恢复实拍记录？', 'Restore practice history?')
      : t('删除这次练习？', 'Delete this attempt?')
  const recent = pending?.kind === 'restore' ? pending.data[0] : pending?.row
  return (
    <section className="pr27-archive">
      <div className="pr27-line">
        <h2>{t('实拍记录', 'Practice history')}</h2>
        <span>
          {rows.length} / {logLimit}
        </span>
      </div>
      <div className="pr27-line pr27-storage">
        <p>
          <LockKeyhole />
          {t(
            '备份只含课次、难度、时间和前后两张照片的五项数值。JSON 文件未加密，请妥善保管。',
            'Backups contain only lesson, level, time and five measurements per image. Keep this unencrypted JSON private.',
          )}
        </p>
        <div className="pr27-actions">
          {backup}
          <button
            className="outline"
            disabled={busy || status === 'conflict'}
            onClick={() => input.current?.click()}
          >
            <Upload />
            {busy ? t('正在检查…', 'Checking…') : t('从备份恢复', 'Restore backup')}
          </button>
          <input
            hidden
            ref={input}
            type="file"
            aria-label={t('选择实拍 JSON 备份', 'Choose practice JSON backup')}
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (file) void inspect(file)
            }}
          />
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {change?.json === json && status !== 'conflict' && (
        <p role="status">
          {change.kind === 'restore'
            ? t(
                '已恢复 ' + rows.length + ' 条实拍记录。',
                'Restored ' +
                  rows.length +
                  ' practice ' +
                  (rows.length === 1 ? 'entry.' : 'entries.'),
              )
            : t('已删除这次练习。', 'Attempt deleted.')}
        </p>
      )}
      {rows.length === logLimit && (
        <p role="status">
          {t(
            '记录已满，请备份后展开旧记录，删除其中一条以继续保存。',
            'History is full. Back it up, then open and delete an old entry to save more.',
          )}
        </p>
      )}
      {rows.slice(0, limit).map((row, index) => {
        const lesson = brief(row.day, row.level, zh),
          result = grade(row, zh)
        return (
          <details
            className="pr27-entry"
            key={[row.at, row.day, ...row.before, ...row.after].join('-')}
          >
            <summary>
              <time dateTime={new Date(row.at).toISOString()}>{stamp(row.at)}</time>
              <strong>
                {lesson.title} · {lesson.levelName}
              </strong>
              <span data-pass={result.pass}>
                {result.pass ? t('达标', 'Met') : t('待达标', 'In progress')} · {result.progress}%
              </span>
              <ChevronDown />
            </summary>
            <div className="pr27-detail">
              <div>
                <h3>{result.headline}</h3>
                <p>{lesson.goal}</p>
                <p>{result.why}</p>
                <p>{result.next}</p>
                <div className="pr27-actions">
                  <button className="outline" onClick={() => start(row.day)}>
                    {t('再练这课', 'Practice again')}
                    <ArrowRight />
                  </button>
                  <button
                    className="textBtn"
                    disabled={busy || status === 'conflict'}
                    onClick={() => {
                      warn('')
                      changed(undefined)
                      confirm({ kind: 'delete', index, row, source: json })
                    }}
                  >
                    <Trash2 />
                    {t('删除记录', 'Delete entry')}
                  </button>
                </div>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>{t('百分位', 'Percentile')}</th>
                    <th>{t('前', 'Before')}</th>
                    <th>{t('后', 'After')}</th>
                    <th>{t('变化', 'Change')}</th>
                  </tr>
                </thead>
                <tbody>
                  {axisNames(zh).map((name, i) => (
                    <tr key={i} data-axis={i === lesson.axis}>
                      <th scope="row">{name}</th>
                      <td>{row.before[i]}</td>
                      <td>{row.after[i]}</td>
                      <td>{signed(row.after[i] - row.before[i])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )
      })}
      {limit < rows.length && (
        <button className="textBtn" onClick={() => show(limit + 10)}>
          {t('更早的练习', 'Earlier attempts')} · {rows.length - limit}
          <ChevronDown />
        </button>
      )}
      {pending && recent && (
        <Dialog name="pr27-dialog" title={title} close={() => confirm(undefined)}>
          <h2>{title}</h2>
          {pending.kind === 'restore' && (
            <p>
              {t(
                '备份共 ' +
                  pending.data.length +
                  ' 条，涵盖 ' +
                  new Set(pending.data.map((r) => r.day)).size +
                  ' 课。最近一次练习如下。',
                pending.data.length +
                  ' entries across ' +
                  new Set(pending.data.map((r) => r.day)).size +
                  ' lessons. Latest attempt below.',
              )}
            </p>
          )}
          <div className="pr27-preview">
            {stamp(recent.at)}
            <br />
            <strong>
              {brief(recent.day, recent.level, zh).title} ·{' '}
              {brief(recent.day, recent.level, zh).levelName} · {grade(recent, zh).progress}%
            </strong>
          </div>
          <p>
            {pending.kind === 'restore'
              ? t(
                  '恢复会替换现有的 ' + rows.length + ' 条实拍记录，无法撤销。建议先备份。',
                  'Restoring replaces all current practice entries (' +
                    rows.length +
                    '). This cannot be undone. Back up first.',
                )
              : t(
                  '删除后会重新计算成绩和推荐难度。此操作无法撤销。',
                  'Results and level recommendations will update. Deletion is permanent.',
                )}
          </p>
          {status === 'blocked' && (
            <p>{t('此更改仅在当前会话有效。', 'This change applies to this session only.')}</p>
          )}
          {status === 'conflict' && (
            <p role="alert">{t('记录已变动，请刷新页面。', 'History changed. Reload the page.')}</p>
          )}
          {pending.kind === 'restore' && backup}
          <div className="pr27-actions">
            <button className="outline" onClick={() => confirm(undefined)}>
              {t('取消', 'Cancel')}
            </button>
            <button className="primary" disabled={status === 'conflict'} onClick={apply}>
              {pending.kind === 'restore'
                ? t('确认替换', 'Replace history')
                : t('确认删除', 'Delete attempt')}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}

export default function PracticeReport({ zh, rows, journal, status, replace, start, card }: Props) {
  const t = words(zh)
  const plan = recommendPractice(rows, journal, zh)
  const days = plan.levels.map((level, day) => {
    const entries = rows.filter((a) => a.day === day)
    const latest = entries[0],
      first = entries.at(-1)
    const last = latest && grade(latest, zh)
    const streak = entries.findIndex((a) => !grade(a, zh).pass)
    return {
      day,
      lesson: brief(day, level, zh),
      entries,
      first,
      latest,
      last,
      streak: streak < 0 ? entries.length : streak,
    }
  })
  const next = days[plan.day]
  const strengths = days
    .filter((d) => d.last?.pass)
    .sort(
      (a, b) => b.streak - a.streak || b.latest.level - a.latest.level || b.latest.at - a.latest.at,
    )
  const best = strengths[0]
  const hasData = rows.length > 0
  const retry =
    next.last && !next.last.pass && (best || next.latest !== rows[0]) ? next.last : undefined
  return (
    <section className="pr27-report">
      {status !== 'local' && (
        <p role="alert">
          {status === 'conflict'
            ? t(
                '其他页面修改了实拍记录。请先备份并刷新页面，再修改记录。',
                'Another tab changed your history. Back up this session and reload before editing.',
              )
            : t(
                '本机存储不可用，记录只在本次会话保留。离开前请下载备份。',
                'Storage unavailable. Download a backup before leaving this session.',
              )}
        </p>
      )}
      <div className="pr27-line pr27-head">
        <h2>{t('实拍成长报告', 'Practice progress')}</h2>
        {hasData && (
          <button className="outline" onClick={card}>
            <ImageDown />
            {t('导出成长卡', 'Export growth card')}
          </button>
        )}
      </div>
      <div className="pr27-overview">
        <div className="pr27-next">
          <span>
            {t('下一次实拍', 'Next shoot')} · {pad(next.day + 1)} / 07 · {next.lesson.levelName}
          </span>
          <h3>{next.lesson.title}</h3>
          <p>
            {plan.reason}
            {retry && ' ' + retry.why}
          </p>
          <p>{retry?.next ?? next.lesson.instruction}</p>
          <button className="primary" onClick={() => start(next.day)}>
            {t('开始推荐练习', 'Start recommended lesson')}
            <ArrowRight />
          </button>
        </div>
        <div className="pr27-summary">
          <dl>
            <div>
              <dt>{t('实拍组数', 'Pairs')}</dt>
              <dd>{rows.length}</dd>
            </div>
            <div>
              <dt>{t('练过的课', 'Tried')}</dt>
              <dd>
                {days.filter((d) => d.latest).length}
                <small> / 7</small>
              </dd>
            </div>
            <div>
              <dt>{t('最近达标', 'Latest pass')}</dt>
              <dd>
                {strengths.length}
                <small> / 7</small>
              </dd>
            </div>
          </dl>
          {best ? (
            <>
              <h3>
                <CheckCircle2 />
                {best.lesson.title} · {brief(best.day, best.latest.level, zh).levelName}
              </h3>
              <p>
                {best.streak > 1
                  ? t(
                      '这课已连续 ' + best.streak + ' 次达标。',
                      'You met this goal ' + best.streak + ' times in a row. ',
                    )
                  : t('这课最近一次已达标。', 'You met this goal on the latest attempt. ')}
                {best.last.why}
              </p>
            </>
          ) : hasData ? (
            <>
              <h3>
                {t('上次练习', 'Last attempt')} · {brief(rows[0].day, rows[0].level, zh).title}
              </h3>
              <p>
                {grade(rows[0], zh).why} {grade(rows[0], zh).next}
              </p>
            </>
          ) : (
            <>
              <h3>{t('从一组前后对照开始', 'Start with a pair')}</h3>
              <p>
                {t(
                  '同一场景拍两张，只改变一个条件。保存第一次实拍后，这里会呈现你做到了什么，以及下一次可以怎么拍。',
                  'Photograph the same scene twice, changing one thing. Save your first attempt to see what worked and what to try next.',
                )}
              </p>
            </>
          )}
        </div>
      </div>
      <h2>{t('逐课进度', 'Progress by lesson')}</h2>
      <p className="pr27-key">
        {t(
          '按每课最近一次实拍统计达标。完成度取决于该次目标和难度，跨难度时请分别看两次结果。',
          'Each lesson uses its latest attempt. Progress reflects the goal at that level. Compare percentages only within a level.',
        )}
      </p>
      <ol className="pr27-days">
        {days.map(({ day, lesson, entries, first, latest, last }) => {
          const previous = first && entries.length > 1 ? grade(first, zh) : undefined
          const action = last ? t('再练', 'Retry') : t('开始', 'Start')
          return (
            <li key={day} data-tried={!!last}>
              <span className="pr27-num">{pad(day + 1)}</span>
              <div>
                <h3>{lesson.title}</h3>
                <small>
                  {t('推荐', 'Next')} · {lesson.levelName}
                </small>
              </div>
              <div className="pr27-track">
                {last ? (
                  <>
                    <span data-pass={last.pass}>
                      {t('最近', 'Latest')} · L{latest.level} · {last.progress}% ·{' '}
                      {last.pass ? t('达标', 'Met') : t('待达标', 'In progress')}
                    </span>
                    <small>
                      {axisNames(zh)[lesson.axis]} {latest.before[lesson.axis]} →{' '}
                      {latest.after[lesson.axis]}
                    </small>
                    <div aria-hidden>
                      <i data-pass={last.pass} style={{ width: last.progress + '%' }} />
                    </div>
                  </>
                ) : (
                  <small>{t('尚未练习', 'Not started')}</small>
                )}
              </div>
              <div className="pr27-compare">
                {previous && first ? (
                  <>
                    <span>
                      {t('首次', 'First')} · L{first.level} · {previous.progress}%
                    </span>
                    <small>
                      {t('共 ' + entries.length + ' 组', entries.length + ' pairs')} ·{' '}
                      {latest.level !== first.level
                        ? t('难度已变', 'Level changed')
                        : t(
                            '完成度 ' + signed(last.progress - previous.progress) + ' 个百分点',
                            signed(last.progress - previous.progress) + ' pts',
                          )}
                    </small>
                  </>
                ) : last ? (
                  <small>{t('再练一次可对比', 'Retry to compare')}</small>
                ) : null}
              </div>
              <button
                className="textBtn"
                aria-label={action + ' · ' + lesson.title}
                onClick={() => start(day)}
              >
                {action}
                <ArrowRight />
              </button>
            </li>
          )
        })}
      </ol>
      <Attempts {...{ zh, rows, status, replace, start }} />
    </section>
  )
}
