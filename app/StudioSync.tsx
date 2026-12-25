'use client'
import { useState } from 'react'
import { Cloud, Download, Upload } from 'lucide-react'
import { Dialog } from './ui'
import { ApiError } from '../lib/api'
import {
  backup,
  compareShelves,
  fromFile,
  measure,
  studioRequest,
  limit,
  type Vault,
} from '../lib/studioSync'
import { moodKey, readShelf, type StudioShelf } from '../lib/moodProject'
import './studioSync.css'

function download(data: StudioShelf) {
  const url = URL.createObjectURL(new Blob([backup(data)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'TasteDNA-studio-' + Date.now() + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
type Props = {
  zh: boolean
  owner?: string
  name?: string
  server?: boolean
  login?: () => void
  shelf: StudioShelf
  save: (s: StudioShelf) => boolean
  close: () => void
}
export default function StudioSync({ zh, owner, name, server, login, shelf, save, close }: Props) {
  const t = (a: string, b: string) => (zh ? a : b)
  const [vault, set] = useState<Vault>()
  const [file, load] = useState<StudioShelf>()
  const [prior, select] = useState(false)
  const [busy, wait] = useState(false)
  const [note, say] = useState('')
  const [pass, password] = useState('')
  const [action, ask] = useState('')
  const incoming = file || (prior ? vault?.previous : vault?.current)
  const diff = incoming && compareShelves(shelf, incoming)
  const title = t('作品同步与备份', 'Design sync & backup')
  const stats = (s: StudioShelf) =>
    [
      s.list.length + t(' 件作品', ' designs'),
      s.list.reduce((n, p) => n + (p.versions?.length ?? 0), 0) + t(' 个历史版本', ' versions'),
      (measure(s) / 1024).toFixed(1) + ' KiB',
    ].join(' · ')
  function reset() {
    ask('')
    password('')
    say('')
  }
  function fresh() {
    if (JSON.stringify(readShelf(localStorage.getItem(moodKey))) !== JSON.stringify(shelf))
      throw Error('changed')
  }
  async function run(kind: string) {
    if (busy) return
    wait(true)
    reset()
    try {
      if (kind === 'merge' || kind === 'replace') {
        if (!incoming || !diff) throw Error()
        fresh()
        if (!save(kind === 'merge' ? diff.merged : incoming)) throw Error('changed')
        say(t('已写入本机。云端未更改。', 'Saved locally. Cloud unchanged.'))
        return
      }
      if (!owner || !server) return
      if (kind === 'upload') fresh()
      const next = await studioRequest(
        owner,
        kind === 'read'
          ? undefined
          : kind === 'upload'
            ? { revision: vault!.revision, data: shelf }
            : { revision: vault!.revision, password: pass },
      )
      set(next)
      select(false)
      load(undefined)
      say(
        kind === 'read'
          ? t('已读取云端，本机未更改。', 'Cloud checked. Local unchanged.')
          : kind === 'upload'
            ? t('已保存到账号。', 'Saved to account.')
            : t('已清除云端作品与上一版。', 'Both cloud copies removed.'),
      )
    } catch (e) {
      const code = e instanceof ApiError ? e.code : ''
      if (code !== 'invalid_password') {
        set(undefined)
        select(false)
      }
      say(
        code === 'revision_conflict'
          ? t('云端已变化，请重新读取后比较。', 'Cloud changed. Check again.')
          : code === 'invalid_password'
            ? t('当前密码不正确。', 'Incorrect password.')
            : e instanceof ApiError && [401, 403].includes(e.status)
              ? t(
                  '账号已变更或会话已过期，请重新登录。',
                  'Account changed or expired. Sign in again.',
                )
              : e instanceof Error && e.message === 'changed'
                ? t(
                    '无法写入或本机已变化，请关闭后重新载入。',
                    'Storage unavailable or local changes. Reload first.',
                  )
                : t(
                    '操作未确认。请检查网络、版本与存储空间，再读取核对。',
                    'Operation unconfirmed. Check connection, catalog and storage, then refresh.',
                  ),
      )
    } finally {
      wait(false)
    }
  }
  const warning: Record<string, string> = {
    upload: t(
      '用本机全部作品替换云端，当前云端将成为上一版。',
      'Replace the cloud library with this device. Only the current cloud copy is retained as previous.',
    ),
    merge: t(
      '合并到本机，已删除的作品可能重新出现。',
      'Merge locally. Deleted designs may return.',
    ),
    replace: t(
      '将替换全部本机作品。请先下载备份。',
      'Replace all local designs. Download a backup first.',
    ),
    erase: t(
      '永久清除云端两版作品。本机保留。请输入当前密码。',
      'Erase both cloud copies permanently. Local designs stay. Enter current password.',
    ),
  }
  return (
    <Dialog name="studio46" title={title} close={busy ? () => {} : close}>
      <h2>{title}</h2>
      <p>
        {t(
          '包含本浏览器全部已保存画布、系列、文字和历史，包括隐藏素材所在的作品。备份为明文，请妥善保管。',
          'All saved canvases, series, text and versions on this browser, even with hidden images. Keep plain-text backups private.',
        )}
      </p>
      <fieldset disabled={busy}>
        <section>
          <h3>{t('本机作品', 'On this device')}</h3>
          <p>{stats(shelf)}</p>
          <div className="cc-actions">
            <button
              className="cc-button"
              disabled={!shelf.list.length}
              onClick={() => download(shelf)}
            >
              <Download />
              {t('导出完整作品库', 'Export designs')}
            </button>
            <label className="cc-button">
              <Upload />
              {t('读取备份', 'Open backup')}
              <input
                type="file"
                accept=".json"
                aria-label={t('读取备份', 'Open backup')}
                onChange={async (e) => {
                  const f = e.currentTarget.files?.[0]
                  e.currentTarget.value = ''
                  if (!f) return
                  wait(true)
                  reset()
                  load(undefined)
                  set(undefined)
                  select(false)
                  try {
                    if (f.size > 32 * 1024 * 1024) throw Error()
                    load(fromFile(await f.text()))
                  } catch {
                    say(
                      t(
                        '无法读取，检查备份格式、素材版本或文件大小。',
                        'Check the backup format, asset version or file size.',
                      ),
                    )
                  } finally {
                    wait(false)
                  }
                }}
              />
            </label>
          </div>
        </section>
        {server ? (
          <section>
            <h3>
              <Cloud /> {name || t('云端作品', 'Cloud designs')}
            </h3>
            <p>
              {t(
                '手动同步，每个账号最多 500 件、每版 4 MiB。退出后本机副本仍在。',
                'Manual sync, up to 500 designs and 4 MiB per version. Local copies remain after sign-out.',
              )}
            </p>
            {!owner ? (
              <button
                className="cc-button"
                onClick={() => {
                  close()
                  login?.()
                }}
              >
                {t('登录或注册', 'Sign in or register')}
              </button>
            ) : (
              <div className="cc-actions">
                <button className="cc-button" onClick={() => run('read')}>
                  {t('读取云端并比较', 'Check cloud')}
                </button>
                {vault && (
                  <>
                    <button
                      className="cc-primary"
                      disabled={
                        !shelf.list.length ||
                        shelf.list.length > 500 ||
                        measure(shelf) > limit ||
                        prior
                      }
                      onClick={() => {
                        reset()
                        ask('upload')
                      }}
                    >
                      {t('上传本机全部作品', 'Upload all designs')}
                    </button>
                    {vault.current && (
                      <button
                        className="cc-button"
                        onClick={() => {
                          reset()
                          ask('erase')
                        }}
                      >
                        {t('清除云端作品', 'Erase cloud designs')}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
            {vault && (
              <p>
                v{vault.revision} ·{' '}
                {vault.current ? stats(vault.current) : t('云端为空', 'Empty cloud')}{' '}
                {vault.changed_at && new Date(vault.changed_at).toLocaleString()}
              </p>
            )}
            {vault?.previous && (
              <button
                className="cc-button"
                onClick={() => {
                  reset()
                  select(!prior)
                }}
              >
                {prior ? t('查看当前版', 'View current') : t('查看上一版', 'View previous')}
              </button>
            )}
          </section>
        ) : (
          <p>
            {t(
              '此版本可通过备份迁移。账号同步需使用自托管服务。',
              'Use a file to transfer designs. Cloud sync requires a self-hosted server.',
            )}
          </p>
        )}
        {incoming && diff && (
          <section>
            <h3>
              {file
                ? t('备份文件', 'Backup')
                : prior
                  ? t('云端上一版', 'Previous cloud copy')
                  : t('云端当前版', 'Current cloud copy')}
            </h3>
            <p>{stats(incoming)}</p>
            <p>
              {t('仅本机', 'Local only')} {diff.localOnly} · {t('新增', 'New')} {diff.added} ·{' '}
              {t('相同', 'Same')} {diff.same} · {t('冲突将另存副本', 'Conflicts kept as copies')}{' '}
              {diff.conflicts.length}
            </p>
            {diff.conflicts.length > 0 && <p>{diff.conflicts.slice(0, 10).join(' · ')}</p>}
            <div className="cc-actions">
              <button
                className="cc-primary"
                disabled={!diff.added && !diff.conflicts.length}
                onClick={() => {
                  reset()
                  ask('merge')
                }}
              >
                {t('合并到本机', 'Merge locally')}
              </button>
              <button
                className="cc-button"
                onClick={() => {
                  reset()
                  ask('replace')
                }}
              >
                {t('替换本机', 'Replace local')}
              </button>
              <button className="cc-button" onClick={() => download(incoming)}>
                {t('下载此版', 'Download copy')}
              </button>
            </div>
          </section>
        )}
        {action && (
          <section>
            <p>{warning[action]}</p>
            {action === 'erase' && (
              <input
                type="password"
                autoComplete="current-password"
                maxLength={128}
                aria-label={t('当前密码', 'Current password')}
                value={pass}
                onChange={(e) => password(e.target.value)}
              />
            )}
            <div className="cc-actions">
              <button
                className="cc-primary"
                disabled={action === 'erase' && pass.length < 10}
                onClick={() => run(action)}
              >
                {t('确认', 'Confirm')}
              </button>
              <button className="cc-button" onClick={reset}>
                {t('取消', 'Cancel')}
              </button>
            </div>
          </section>
        )}
      </fieldset>
      <p role="status">{busy ? t('处理中…', 'Working…') : note}</p>
    </Dialog>
  )
}
