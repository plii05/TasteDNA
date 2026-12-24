'use client'
import { useRef } from 'react'
import { Download, LockKeyhole, Upload } from 'lucide-react'
import { Dialog } from './ui'
import type { usePhotoVault } from './usePhotoVault'
import { styleLimit } from '../lib/styleArchive'
import { photoLimit, showLimit } from '../lib/photoVault'

export default function PhotoBackup({
  zh,
  vault: v,
  close,
  restored,
}: {
  zh: boolean
  vault: ReturnType<typeof usePhotoVault>
  close: () => void
  restored: () => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const input = useRef<HTMLInputElement>(null)
  if (!v.data) return null
  const current = v.data
  const title = t('图库备份与恢复', 'Photo backup & restore')
  return (
    <Dialog
      name="pg-modal"
      title={title}
      close={() => {
        if (!v.busy) close()
      }}
    >
      <h2>{title}</h2>
      <p>
        {t('当前浏览器', 'This browser')} · {current.photos.length} / {photoLimit}{' '}
        {t('张照片', 'photos')} · {current.shows.length} / {showLimit} {t('份展览', 'shows')} ·{' '}
        {current.styles?.length ?? 0} / {styleLimit} {t('份风格档案', 'style records')}
      </p>
      <p className="pg-private">
        <LockKeyhole size={18} />
        {t(
          '个人图库单独保存在本浏览器，不随普通档案或账号同步。备份为未加密的 JSON 文件，包含照片副本、相册、混合展览、风格档案和探索计划，请妥善保管。',
          'Photos stay in this browser, separate from profile backups and account sync. The unencrypted JSON contains photo copies, albums, mixed shows, style records and exploration plans. Keep it private.',
        )}
      </p>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label={t('选择图库备份', 'Choose photo backup')}
        onChange={(e) => {
          const f = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (f) void v.inspect(f)
        }}
      />
      {v.task === 'restore' && (
        <p role="status">{t('正在逐张检查备份…', 'Checking each photo…')}</p>
      )}
      {v.failure && <p role="alert">{v.failure}</p>}
      {v.pending ? (
        <>
          <p>
            {t(
              '将用备份中的 ' +
                v.pending.photos.length +
                ' 张照片、' +
                v.pending.shows.length +
                ' 份展览和 ' +
                (v.pending.styles?.length ?? 0) +
                ' 份风格档案替换现有图库。原有风格档案与探索计划也会被替换，此操作无法撤销。',
              'Replace this library with ' +
                v.pending.photos.length +
                ' photos, ' +
                v.pending.shows.length +
                ' shows and ' +
                (v.pending.styles?.length ?? 0) +
                ' style records? This also replaces your style history and exploration plans and cannot be undone.',
            )}
          </p>
          <div className="pg-backpics">
            {v.pending.photos.slice(0, 5).map((p) => (
              <img src={p.src} key={p.id} alt="" />
            ))}
          </div>
          <div className="actions">
            <button disabled={v.busy} className="outline" onClick={() => v.preview(undefined)}>
              {t('返回', 'Back')}
            </button>
            <button
              className="primary"
              disabled={v.busy}
              onClick={async () => {
                if (v.pending && (await v.persist(v.pending))) restored()
              }}
            >
              {t('确认替换图库', 'Replace library')}
            </button>
          </div>
        </>
      ) : (
        <div className="actions">
          <button
            className="primary"
            onClick={v.download}
            disabled={v.busy || (!current.photos.length && !current.styles?.length)}
          >
            <Download />
            {t('下载图库备份', 'Download backup')}
          </button>
          <button className="outline" disabled={v.busy} onClick={() => input.current?.click()}>
            <Upload />
            {t('从文件恢复', 'Restore from file')}
          </button>
        </div>
      )}
    </Dialog>
  )
}
