'use client'

import { useEffect, useRef, useState } from 'react'
import { Download, LockKeyhole, Trash2, Upload } from 'lucide-react'
import { dateKey } from '../lib/calendar'
import { maxRuns, readJournal, summarize, type Journal, type Round } from '../lib/campJournal'
import { Dialog } from './ui'
import './campArchive.css'

type Props = {
  journal: Journal
  zh: boolean
  close: () => void
  replace: (data: Journal) => void
  review: (index: number) => void
}
const goals = {
  balance: ['均衡探索', 'Balanced'],
  familiar: ['深入偏好', 'Familiar'],
  explore: ['拓展视野', 'Explore'],
}
const fileErrors = {
  size: [
    '文件超过 1 MB，请选择训练营导出的 JSON 备份。',
    'File exceeds 1 MB. Choose a JSON backup from Taste Camp.',
  ],
  read: [
    '无法读取文件。请确认文件可用后重试。',
    'Could not read this file. Check that it is accessible and try again.',
  ],
  format: [
    '这不是有效的训练营备份。请检查文件格式、版本和记录内容。',
    'Invalid Taste Camp backup. Check the file format, version and records.',
  ],
  empty: [
    '这份备份没有训练记录，现有记录已保留。',
    'This backup is empty. Existing records are unchanged.',
  ],
  download: [
    '无法生成备份，请在支持本地下载的浏览器中重试。',
    'Could not generate the backup. Try a browser that allows local downloads.',
  ],
  changed: [
    '训练记录已变动。请重新检查后操作。',
    'The training history has changed. Check the records and try again.',
  ],
}
type Pending = { source: Journal } & (
  { kind: 'delete'; index: number } | { kind: 'restore'; data: Journal }
)

function Summary({ run, index, zh }: { run: Round; index: number; zh: boolean }) {
  const { done, days, dates, correct } = summarize(run)
  const t = (cn: string, en: string) => (zh ? cn : en)
  const period =
    days > 1
      ? dates[0] + ' – ' + dates[days - 1]
      : (dates[0] ?? t('尚未完成练习', 'No completed exercises'))
  return (
    <div className="ca-summary">
      <div className="ca-name">
        <strong>{goals[run.goal][zh ? 0 : 1]}</strong>
        {index === 0 && <span>{t('最近一轮', 'Latest')}</span>}
        <span>{period}</span>
      </div>
      <div className="ca-numbers">
        <span>
          {t('练习 ', 'Exercises ')}
          {done} / 7
        </span>
        <span>
          {days}
          {t(' 天', days === 1 ? ' day' : ' days')}
        </span>
        {done > 0 && (
          <span>
            {t('辨析答对 ', 'Correct ')}
            {correct} / {done}
          </span>
        )}
      </div>
      <span className="ca-track" aria-hidden="true">
        {run.answers.map((r, i) => (
          <i key={i} data-done={!!r.answer} />
        ))}
      </span>
    </div>
  )
}

export default function CampArchive({ journal, zh, close, replace, review }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const title = t('训练记录与备份', 'History & backups')
  const { runs } = journal
  const [backup, link] = useState('')
  const [busy, loading] = useState(false)
  const [error, warn] = useState<keyof typeof fileErrors>()
  const [pending, confirm] = useState<Pending>()
  const input = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const json = JSON.stringify(journal)
  useEffect(() => {
    if (!runs.length) return
    let href = ''
    try {
      href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
      link(href)
    } catch {
      warn('download')
    }
    return () => {
      if (href) URL.revokeObjectURL(href)
    }
  }, [json, runs.length])
  useEffect(() => {
    if (pending) {
      cancel.current?.focus()
      cancel.current?.closest('dialog')?.scrollTo(0, 0)
    }
  }, [pending])
  async function inspect(file: File) {
    warn(undefined)
    if (file.size > 1024 * 1024) {
      warn('size')
      return
    }
    loading(true)
    try {
      const raw = await file.text()
      let data: Journal
      try {
        data = readJournal(raw.replace(/^\uFEFF/, ''))
      } catch {
        warn('format')
        return
      }
      if (!data.runs.length) {
        warn('empty')
        return
      }
      confirm({ kind: 'restore', data, source: journal })
    } catch {
      warn('read')
    } finally {
      loading(false)
    }
  }
  const apply = (task: Pending) => {
    if (json !== JSON.stringify(task.source)) {
      confirm(undefined)
      warn('changed')
      return
    }
    replace(
      task.kind === 'restore'
        ? task.data
        : { version: 1, runs: runs.filter((_, index) => index !== task.index) },
    )
    close()
  }
  const download = backup && runs.length > 0 && (
    <a
      className="outline"
      download={'TasteDNA-Camp-' + dateKey(Date.now()) + '.json'}
      href={backup}
    >
      <Download />
      {t('下载全部备份', 'Download backup')}
    </a>
  )
  return (
    <Dialog name="ca-dialog" title={title} close={close}>
      <h2>{title}</h2>
      <p className="ca-total">
        {t('本机记录', 'This browser')} · {runs.length} / {maxRuns}
        {t(' 轮', ' rounds')}
      </p>
      {pending ? (
        <div className="ca-confirm">
          {pending.kind === 'restore' ? (
            <>
              <h3>{t('用备份替换现有记录？', 'Replace your training history?')}</h3>
              <p>
                {t(
                  '备份含 ' + pending.data.runs.length + ' 轮训练。最近一轮如下。',
                  'Backup contains ' +
                    pending.data.runs.length +
                    (pending.data.runs.length === 1 ? ' round.' : ' rounds.') +
                    ' The latest is shown below.',
                )}
              </p>
              <Summary run={pending.data.runs[0]} index={0} zh={zh} />
              <p>
                {t(
                  '恢复会替换本机全部训练进度和笔记，无法撤销。建议先下载当前备份。',
                  'Restoring replaces all local training progress and notes. This cannot be undone. Download your current history first.',
                )}
              </p>
              {download}
            </>
          ) : (
            <>
              <h3>{t('删除这轮训练？', 'Delete this round?')}</h3>
              <Summary run={pending.source.runs[pending.index]} index={pending.index} zh={zh} />
              <p>
                {t(
                  '该轮的选图、辨析记录和笔记将一并删除，无法撤销。',
                  'This permanently deletes the picks, quiz answers and notes for this round.',
                )}
              </p>
            </>
          )}
          <div className="ca-actions">
            <button className="outline" ref={cancel} onClick={() => confirm(undefined)}>
              {t('取消', 'Cancel')}
            </button>
            <button className="primary" onClick={() => apply(pending)}>
              {pending.kind === 'restore'
                ? t('确认替换', 'Replace history')
                : t('确认删除', 'Delete round')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="ca-private">
            <LockKeyhole />
            <span>
              {t(
                '备份包含所有轮次的作品编号、选择、答题日期和笔记。JSON 文件未加密，请妥善保管。',
                'The unencrypted JSON contains artwork IDs, choices, quiz dates and notes from every round. Keep it private.',
              )}
            </span>
          </p>
          <div className="ca-actions">
            {download}
            <button className="outline" disabled={busy} onClick={() => input.current?.click()}>
              <Upload />
              {t('从文件恢复', 'Restore from file')}
            </button>
            <input
              type="file"
              accept=".json,application/json"
              ref={input}
              hidden
              aria-label={t('选择训练营备份', 'Choose a Taste Camp backup')}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (file) void inspect(file)
              }}
            />
          </div>
          {busy && <p role="status">{t('正在检查备份…', 'Checking backup…')}</p>}
          {error && <p role="alert">{fileErrors[error][zh ? 0 : 1]}</p>}
          {runs.length === maxRuns && (
            <p role="status">
              {t(
                '已满 12 轮。要开始新一轮，请先备份并移除一轮记录。',
                'All 12 slots are full. Back up and remove a round to make space for another.',
              )}
            </p>
          )}
          {!runs.length && (
            <p className="ca-total">
              {t(
                '还没有记录。开始练习后，可在这里继续或回看。',
                'No rounds yet. Start an exercise to track your progress here.',
              )}
            </p>
          )}
          <ol>
            {runs.map((run, index) => (
              <li key={index}>
                <Summary run={run} index={index} zh={zh} />
                <div className="ca-actions">
                  <button
                    disabled={busy}
                    className="ca-review"
                    onClick={() => {
                      review(index)
                      close()
                    }}
                  >
                    {run.answers.every((a) => a.answer)
                      ? t('回看报告', 'Review report')
                      : t('继续练习', 'Continue')}
                  </button>
                  <button
                    disabled={busy}
                    className="round"
                    onClick={() => {
                      warn(undefined)
                      confirm({ kind: 'delete', source: journal, index })
                    }}
                    aria-label={t('删除记录 ', 'Delete record ') + (index + 1)}
                  >
                    <Trash2 />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </Dialog>
  )
}
