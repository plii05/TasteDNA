'use client'
import { useRef, useState } from 'react'
import { Download, FolderOpen } from 'lucide-react'
import { Dialog } from './ui'
import type { AppState } from '../lib/archive'
import { BACKUP_LIMIT, BackupError, exportBackup, readBackup } from '../lib/transfer'
import './transfer.css'

type Props = { state: AppState; onRestore: (s: AppState) => boolean; close: () => void }

export default function Transfer({ state, onRestore, close }: Props) {
  const z = state.zh
  const t = (cn: string, en: string) => (z ? cn : en)
  const input = useRef<HTMLInputElement>(null)
  const [review, setReview] = useState<ReturnType<typeof readBackup> | null>(null)
  const [busy, loading] = useState(false)
  const [error, report] = useState('')
  const title = review
    ? t('确认恢复备份？', 'Restore this backup?')
    : t('备份与恢复', 'Backup & restore')

  function message(err: unknown, saving = false) {
    if (err instanceof BackupError) {
      if (err.code === 'large')
        return t('备份超过 4 MB，无法处理。', 'Backups are limited to 4 MB.')
      if (err.code === 'profile')
        return t(
          '这是单份审美档案。请在原设备的「备份与恢复」中下载完整备份。',
          'This is a single profile. Use Backup & restore on the original device to download a full backup.',
        )
    }
    return saving
      ? t('备份失败，当前记录已保留。', 'Backup failed. Your records are unchanged.')
      : t(
          '无法读取这份备份。请使用完整的 TasteDNA 备份文件。',
          'Choose a valid TasteDNA backup file. No changes were made.',
        )
  }

  function download() {
    report('')
    try {
      const backup = exportBackup(state)
      const link = document.createElement('a')
      const url = URL.createObjectURL(new Blob([backup], { type: 'application/json' }))
      link.href = url
      link.download = 'TasteDNA-backup-' + new Date().toISOString().slice(0, 10) + '.json'
      setTimeout(() => URL.revokeObjectURL(url), 3000)
      link.click()
    } catch (err) {
      report(message(err, true))
    }
  }

  async function choose(file: File) {
    loading(true)
    report('')
    try {
      if (file.size > BACKUP_LIMIT) throw new BackupError('large')
      setReview(readBackup(await file.text(), state))
    } catch (err) {
      report(message(err))
    } finally {
      loading(false)
    }
  }

  function values(s: AppState) {
    return [
      s.done ? t('有', 'Yes') : t('无', 'No'),
      s.draft ? s.draft.votes.length + '/20' : '—',
      s.history.length,
      s.boards.find((b) => b.id === 'main')?.ids.length ?? 0,
      s.boards.length - 1,
      s.hidden.length,
      s.shortlist?.length ?? 0,
      s.boards.filter((b) => b.book).length,
      s.showcase?.folios.length ?? 0,
      s.calendar?.length ?? 0,
    ]
  }
  const rows = z
    ? [
        '已完成的测试',
        '测试进度',
        '历史记录',
        '收藏图片',
        '自建灵感板',
        '已隐藏图片',
        '灵感夹选图',
        '画册草稿',
        '已存作品集',
        '日历记录',
      ]
    : [
        'Completed test',
        'Test in progress',
        'History entries',
        'Saved photos',
        'Custom boards',
        'Hidden photos',
        'Shortlisted photos',
        'Photo books',
        'Saved portfolios',
        'Calendar entries',
      ]
  const before = values(state)
  const after = review ? values(review.state) : null
  return (
    <Dialog name="td-transfer" title={title} close={close}>
      <h2>{title}</h2>
      {review ? (
        <p>
          {t('备份时间', 'Backed up')} · {new Date(review.at).toLocaleString(z ? 'zh-CN' : 'en')}
        </p>
      ) : (
        <p>
          {t(
            '换设备或更新离线版前，先将记录下载到本机。在新版本中选择同一份备份文件即可恢复。',
            'Download your records before switching devices or updating the offline app. Open the backup in the new version to restore them.',
          )}
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th scope="col">{t('记录', 'Records')}</th>
            <th scope="col">{t('本机', 'Current')}</th>
            {after && <th scope="col">{t('备份', 'Backup')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((name, i) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{before[i]}</td>
              {after && <td>{after[i]}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {review ? (
        <>
          <p role="alert">
            {t(
              '恢复将替换本机的全部记录，保留当前语言和主题。此操作无法撤销。',
              'Restoring replaces all records on this device. Language and theme stay the same. This cannot be undone.',
            )}
          </p>
          <button className="textBtn" onClick={download}>
            <Download />
            {t('先备份本机记录', 'Back up current records first')}
          </button>
          <div className="actions">
            <button
              className="outline"
              onClick={() => {
                setReview(null)
                report('')
              }}
            >
              {t('取消', 'Cancel')}
            </button>
            <button
              className="primary"
              onClick={() => {
                if (!onRestore(review.state))
                  report(
                    t(
                      '浏览器无法保存备份，当前数据未被替换。请检查存储空间。',
                      'The backup could not be saved. Check your browser storage. Your records are unchanged.',
                    ),
                  )
              }}
            >
              {t('确认替换并恢复', 'Replace & restore')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            {t(
              '文件包含测试选择、主页资料、作品集及历史版本、日历选图和随笔、灵感夹、灵感板备注、画册文字和实验配方，不含参考图、好友码、审美反馈和个人图库。评价可在「审美反馈」单独备份。照片与混合展览请在「个人图库」单独备份。请妥善保管，仅用完整备份恢复。',
              'A backup includes test choices, profile, portfolios and their previous versions, calendar entries and notes, shortlist, board notes, photo book text and studio recipes. Reference photos, match codes, ratings and the photo library are excluded. Export ratings under Taste feedback. Back up your photos and mixed shows separately in My photos. Keep it private.',
            )}
          </p>
          <input
            ref={input}
            type="file"
            hidden
            accept=".json,application/json"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void choose(file)
            }}
          />
          <div className="actions">
            <button className="primary" onClick={download} disabled={busy}>
              <Download />
              {t('下载备份', 'Download backup')}
            </button>
            <button className="outline" onClick={() => input.current?.click()} disabled={busy}>
              <FolderOpen />
              {busy ? t('读取中…', 'Reading…') : t('选择备份文件', 'Open backup')}
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="td-transfer-error" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}
