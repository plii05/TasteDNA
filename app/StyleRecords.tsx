'use client'
import { useState } from 'react'
import { BookmarkPlus, ChartLine, ChevronRight, Pencil, Trash2, Check, Archive } from 'lucide-react'
import {
  asSignals,
  readStyles,
  sameSelection,
  snapshot,
  styleLimit,
  type StyleRecord,
} from '../lib/styleArchive'
import { historyRows } from '../lib/evolution'
import { scopeName, type Scope } from '../lib/photoInsights'
import type { InsightSignals } from '../lib/insightSignals'
import { styleIdentity } from '../lib/styleIdentity'
import { Dialog } from './ui'
import './evolution.css'

export type Journal = {
  records: StyleRecord[]
  commit: (r: StyleRecord[]) => Promise<boolean>
  evolve: () => void
  backup: () => void
  busy: boolean
  blocked: boolean
}
type SaveProps = {
  data: InsightSignals
  scope: Scope
  zh: boolean
  journal: Journal
  after?: (key: string) => void
  plan?: StyleRecord['plan']
  initial?: string
  label?: string
}
const tr = (zh: boolean) => (a: string, b: string) => (zh ? a : b)

export function SaveStage({
  data,
  scope,
  zh,
  journal,
  after,
  plan,
  initial = '',
  label,
}: SaveProps) {
  const [editing, edit] = useState(false),
    [title, name] = useState(''),
    [error, warn] = useState('')
  const { records, busy, blocked } = journal
  const t = tr(zh)
  const last = historyRows(records).at(-1)?.record
  const duplicate = last && sameSelection(last, data)
  const full = records.length >= styleLimit
  const save = async () => {
    if (busy || blocked || full || duplicate) return
    let entry: StyleRecord
    try {
      const id =
        'style-' +
        Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('-')
      entry = snapshot(data, scope, title, Date.now(), id)
      if (plan) entry.plan = plan
    } catch {
      warn(t('请检查名称，最多 24 个字符。', 'Check the title. Use up to 24 characters.'))
      return
    }
    if (await journal.commit([...records, entry])) {
      edit(false)
      after?.(entry.id)
    } else
      warn(
        t(
          '未能保存，请关闭窗口查看图库提示。',
          'Not saved. Close this window to check the library notice.',
        ),
      )
  }
  const heading = t('保存风格档案', 'Save style profile')
  const action = label ?? t('保存当前档案', 'Save profile')
  if (!data.count) return null
  if (duplicate)
    return after && label ? (
      <button className="outline" onClick={() => after(last.id)}>
        <Check />
        {t('查看已保存档案', 'View saved profile')}
      </button>
    ) : (
      <span className="ev-saved">
        <Check />
        {t('与最新档案一致', 'Matches latest save')}
      </span>
    )
  return (
    <>
      <button
        className="outline"
        disabled={busy || blocked}
        onClick={() => {
          warn('')
          name(initial)
          edit(true)
        }}
      >
        <BookmarkPlus />
        {action}
      </button>
      {editing && (
        <Dialog
          title={heading}
          name="ev-dialog"
          close={() => {
            if (!busy) edit(false)
          }}
        >
          <h2>{heading}</h2>
          {full ? (
            <p>
              {t(
                '已保存 36 份档案。请先在「管理档案」中移除一份。',
                '36 profiles saved. Remove a profile in Manage first.',
              )}
            </p>
          ) : (
            <>
              <p>
                {styleIdentity(data, zh)?.name} · {scopeName(scope, zh)} · {data.count}
                {t(' 张', ' photos')}
              </p>
              <label>
                {t('阶段名称（选填）', 'Stage title (optional)')}
                <input
                  value={title}
                  maxLength={24}
                  placeholder={t('例如，海边旅行', 'For example, seaside trip')}
                  onChange={(e) => name(e.target.value)}
                />
              </label>
              <p>
                {t(
                  '仅在此浏览器记录保存时间、名称和画面统计。删除照片后仍可回看。图库备份会包含档案和探索进度。',
                  'The save time, title and measurements stay in this browser, even after removing photos. Library backups include saved styles and practice progress.',
                )}
              </p>
              {error && <p role="alert">{error}</p>}
              <div className="ev-actions">
                <button className="primary" disabled={blocked || busy} onClick={save}>
                  {t('确认保存', 'Save now')}
                </button>
                <button className="outline" disabled={busy} onClick={() => edit(false)}>
                  {t('取消', 'Cancel')}
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  )
}
export function StyleActions({ guest, ...props }: SaveProps & { guest: boolean }) {
  const { zh, journal } = props
  return (
    <div className="ev-actions ev-cross">
      {!guest && <SaveStage {...props} />}
      <button className="textBtn" onClick={journal.evolve}>
        <ChartLine />
        {zh ? '查看风格演变' : 'Style evolution'}
        <ChevronRight />
      </button>
    </div>
  )
}

export function Manage({
  zh,
  journal,
  close,
  select,
}: {
  zh: boolean
  journal: Journal
  close: () => void
  select: (id: string) => void
}) {
  const t = tr(zh),
    { records, busy, blocked } = journal
  const heading = t('管理档案', 'Manage profiles')
  const [edit, show] = useState<{ id: string; remove: boolean }>(),
    [title, name] = useState(''),
    [error, warn] = useState('')
  const focused = records.find((r) => r.id === edit?.id)
  const apply = async () => {
    if (!focused || busy || blocked) return
    const next = edit?.remove
      ? records.filter((r) => r !== focused)
      : records.map((r) => (r === focused ? { ...r, title: title.trim() } : r))
    try {
      readStyles(next)
    } catch {
      warn(t('请检查名称。', 'Check the title.'))
      return
    }
    if (await journal.commit(next)) {
      show(undefined)
      if (!next.length) close()
    } else
      warn(
        t(
          '更改未保存，请关闭窗口查看图库提示。',
          'Changes not saved. Close to check the library notice.',
        ),
      )
  }
  return (
    <Dialog
      title={heading}
      close={() => {
        if (!busy) close()
      }}
      name="ev-dialog ev-manage"
    >
      <h2>{heading}</h2>
      {focused ? (
        <>
          <p>{focused.title || styleIdentity(asSignals(focused), zh)?.name}</p>
          {edit?.remove ? (
            <p>
              {t(
                '将永久删除这一份风格档案和它的探索进度。图库照片和其他档案都会保留。',
                'This permanently deletes this profile and its practice progress. Photos and other profiles stay intact.',
              )}
            </p>
          ) : (
            <label>
              {t('阶段名称', 'Stage title')}
              <input maxLength={24} value={title} onChange={(e) => name(e.target.value)} />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="ev-actions">
            <button className="outline" disabled={busy} onClick={() => show(undefined)}>
              {t('取消', 'Cancel')}
            </button>
            <button className="primary" disabled={busy || blocked} onClick={apply}>
              {edit?.remove ? t('确认删除', 'Delete profile') : t('保存名称', 'Save title')}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="ev-between">
            <span>
              {records.length} / {styleLimit}
            </span>
            <button
              className="textBtn"
              disabled={busy}
              onClick={() => {
                close()
                journal.backup()
              }}
            >
              <Archive />
              {t('图库备份与恢复', 'Library backup')}
            </button>
          </div>
          {historyRows(records)
            .reverse()
            .map(({ data, record: r, stamp }) => {
              if (!r) return null
              const title = styleIdentity(data, zh)?.name ?? ''
              return (
                <div className="ev-file" key={r.id}>
                  <button
                    onClick={() => {
                      select(r.id)
                      close()
                    }}
                  >
                    <span className="ev-strip">
                      {data.palette.map((p) => (
                        <i key={p.hex} style={{ background: p.hex, flex: p.share }} />
                      ))}
                    </span>
                    <span>
                      <b>{r.title || title}</b>
                      {r.title && ' · ' + title}
                      <small>
                        {stamp} · {data.count}
                        {t(' 张', ' photos')}
                        {r.plan ? ' · ' + t('探索 ', 'Practice ') + r.plan.done.length + '/3' : ''}
                      </small>
                    </span>
                  </button>
                  {([false, true] as const).map((remove) => (
                    <button
                      key={String(remove)}
                      className="round"
                      disabled={busy || blocked}
                      aria-label={
                        (remove ? t('删除 ', 'Delete ') : t('重命名 ', 'Rename ')) +
                        (r.title || title)
                      }
                      onClick={() => {
                        warn('')
                        name(r.title)
                        show({ id: r.id, remove })
                      }}
                    >
                      {remove ? <Trash2 /> : <Pencil />}
                    </button>
                  ))}
                </div>
              )
            })}
        </>
      )}
    </Dialog>
  )
}
