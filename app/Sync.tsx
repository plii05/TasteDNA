'use client'

import { stepPulse } from '../lib/pulseRecorder'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, CloudDownload, CloudUpload, Download, Eye, EyeOff, RefreshCw } from 'lucide-react'
import { Dialog } from './ui'
import { api, ApiError } from '../lib/api'
import { type AppState } from '../lib/archive'
import { BackupError, exportBackup, readBackup } from '../lib/transfer'
import AccountPanel from './AccountPanel'
import './sync.css'

type Props = {
  state: AppState
  close: () => void
  onRestore: (s: AppState) => boolean
  onSynced: (user: string | null, revision: number | null, ownerId: string | null) => void
}
type User = { id: string; username: string }
type Session = { user: User | null }
type Profile = { revision: number; updated_at: string | null; data: unknown }
type Remote = { revision: number; updatedAt: number | null; state: AppState | null }
type Direction = 'save' | 'restore'
type Action = 'session' | 'login' | 'register' | 'logout' | 'profile' | Direction

// The local backup format is also the allowlist for data crossing the account boundary.
function parseRemote(raw: Profile, prefs: AppState): Remote {
  const { revision, updated_at, data } = raw
  if (Number.isSafeInteger(revision) && revision >= 0 && data === null && updated_at === null)
    return { revision, updatedAt: null, state: null }
  const updatedAt = updated_at ? Date.parse(updated_at) : NaN
  if (!Number.isSafeInteger(revision) || revision < 1 || !Number.isFinite(updatedAt))
    throw new BackupError('invalid')
  const backup = JSON.stringify({ format: 'TasteDNA/backup', version: 1, at: updatedAt, data })
  return { revision, updatedAt, state: readBackup(backup, prefs).state }
}

function matches(local: AppState, remote: Remote) {
  return !!remote.state && exportBackup(local, 0) === exportBackup(remote.state, 0)
}

function Comparison({ state, other }: { state: AppState; other: AppState | null }) {
  const z = state.zh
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
  const counts = (s: AppState) => [
    s.done ? (z ? '有' : 'Yes') : z ? '无' : 'No',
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
  const local = counts(state)
  const remote = other && counts(other)
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">{z ? '记录' : 'Records'}</th>
          <th scope="col">{z ? '本机' : 'Device'}</th>
          <th scope="col">{z ? '服务端' : 'Server'}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={row}>
            <th scope="row">{row}</th>
            <td>{local[i]}</td>
            <td>{remote?.[i] ?? '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function Sync({ state, close, onRestore, onSynced }: Props) {
  const z = state.zh
  const t = (cn: string, en: string) => (z ? cn : en)
  const [user, setUser] = useState<User | null>()
  const [remote, setRemote] = useState<Remote | null>(null)
  const [settings, manage] = useState(false)
  const [notice, notify] = useState('')
  const [signup, setSignup] = useState(false)
  const [visible, reveal] = useState(false)
  const [review, setReview] = useState<Direction | null>(null)
  const [busy, setBusy] = useState<Action | null>('session')
  const [error, report] = useState('')
  const [synced, setSynced] = useState(false)
  const [saved, setSaved] = useState(false)
  const request = useRef<AbortController | null>(null)
  const title = t('账号与同步', 'Account & sync')
  const saving = review === 'save'
  const conflict = t(
    '其他设备已更新记录或切换了账号。请重新获取并对比两端记录，再决定如何同步。',
    'The server records or account changed. Refresh and compare both copies before syncing again.',
  )

  function message(err: unknown, action: Action) {
    if (err instanceof BackupError)
      return err.code === 'large'
        ? t('记录超过 4 MB，无法同步。', 'Records exceed the 4 MB limit.')
        : t('记录格式不兼容。请检查两端的版本。', 'Incompatible records. Check both app versions.')
    if (err instanceof ApiError) {
      if (err.code === 'account_changed') return conflict
      if (err.code === 'registration_closed')
        return t(
          '此站点已关闭注册，请登录已有账号。',
          'Registration is closed. Sign in with an existing account.',
        )
      if (err.status === 409)
        return action === 'register'
          ? t('用户名已被使用，请换一个。', 'That username is taken. Choose another.')
          : conflict
      if (err.status === 401)
        return action === 'login'
          ? t('用户名或密码有误。', 'Incorrect username or password.')
          : t('登录已失效，请重新登录。', 'Your session expired. Sign in again.')
      if (err.status === 403)
        return t(
          '当前账号没有操作权限。请重新登录或联系站点管理员。',
          'Access denied. Sign in again or contact the site owner.',
        )
      if (err.status === 429)
        return t('尝试次数过多，请稍后再试。', 'Too many attempts. Please try again later.')
      if (err.status === 413)
        return t('记录过大，无法同步。', 'These records are too large to sync.')
      if (err.status === 422)
        return action === 'register' || action === 'login'
          ? t('请检查用户名和密码格式。', 'Check the username and password requirements.')
          : t(
              '记录未通过校验，请检查两端的版本。',
              'Record validation failed. Check both app versions.',
            )
    }
    return action === 'save'
      ? t(
          '未能确认是否保存成功，请重新获取服务端记录。',
          'Could not confirm the save. Refresh to check the server copy.',
        )
      : t('无法连接同步服务，请稍后重试。', 'Could not reach the sync service. Please try again.')
  }

  async function run(action: Action, credentials?: { username: string; password: string }) {
    notify('')
    request.current?.abort()
    const controller = new AbortController()
    const { signal } = controller
    request.current = controller
    setBusy(action)
    report('')
    setSaved(false)
    let owner = user
    try {
      if (action === 'logout') {
        if (!owner) return
        await api('/logout', {
          method: 'POST',
          headers: { 'X-Profile-Owner': owner.id },
          signal,
        })
        if (signal.aborted) return
        setRemote(null)
        setUser(null)
        setSignup(false)
        onSynced(null, null, null)
        return
      }
      if (action === 'session' || action === 'login' || action === 'register') {
        const { user: account } = await api<Session>('/' + action, {
          signal,
          ...(credentials && { method: 'POST', body: JSON.stringify(credentials) }),
        })
        if (signal.aborted) return
        if (action === 'register' && account) stepPulse('register')
        owner = account
        setUser(owner)
        setRemote(null)
        reveal(false)
        if (!owner) {
          onSynced(null, null, null)
          return
        }
        action = 'profile'
      }
      if (!owner) return
      const raw = await api<Profile>('/profile', {
        signal,
        headers: { 'X-Profile-Owner': owner.id },
        ...(action === 'save' &&
          remote && {
            method: 'PUT',
            body: JSON.stringify({
              expected_revision: remote.revision,
              data: JSON.parse(exportBackup(state)).data,
            }),
          }),
      })
      if (signal.aborted) return
      const latest = parseRemote(raw, state)
      if (action === 'restore') {
        // Re-read the exact revision the user saw. Never apply an unreviewed change.
        if (
          !remote?.state ||
          !latest.state ||
          remote.revision !== latest.revision ||
          !matches(remote.state, latest)
        ) {
          setRemote(null)
          setReview(null)
          onSynced(owner.username, null, owner.id)
          report(conflict)
          return
        }
        if (onRestore(latest.state)) {
          onSynced(owner.username, latest.revision, owner.id)
        } else {
          report(
            t(
              '本机无法保存记录，请检查浏览器存储空间。',
              'Could not save on this device. Check your browser storage.',
            ),
          )
        }
        return
      }
      const same = matches(state, latest)
      setReview(null)
      setRemote(latest)
      setSynced(same)
      setSaved(action === 'save' && same)
      onSynced(owner.username, same ? latest.revision : null, owner.id)
    } catch (err) {
      if (signal.aborted) return
      setReview(null)
      setRemote(null)
      if (err instanceof ApiError && err.status === 401) {
        setUser(null)
        setSignup(false)
        reveal(false)
        onSynced(null, null, null)
      } else if (err instanceof ApiError && err.code === 'account_changed') {
        setUser(undefined)
        onSynced(null, null, null)
      } else if (action !== 'login' && action !== 'register') {
        setUser(owner)
        onSynced(owner?.username ?? null, null, owner?.id ?? null)
      }
      report(message(err, action))
    } finally {
      if (!signal.aborted) setBusy(null)
    }
  }
  useEffect(() => {
    void run('session')
    return () => request.current?.abort()
  }, [])

  function authenticate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    const username = String(form.get('username')).trim()
    const password = String(form.get('password'))
    if (
      !/^[A-Za-z0-9_]{3,32}$/.test(username) ||
      [...password].length < 10 ||
      [...password].length > 128
    ) {
      report(
        t(
          '用户名需为 3–32 位英文字母、数字或下划线，密码需为 10–128 个字符。',
          'Use 3–32 letters, numbers or underscores for your username and 10–128 characters for your password.',
        ),
      )
      return
    }
    void run(signup ? 'register' : 'login', { username, password })
  }

  function download(copy: AppState, server = saving) {
    try {
      const blob = new Blob([exportBackup(copy)], { type: 'application/json' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = 'TasteDNA-' + (server ? 'server' : 'device') + '-' + Date.now() + '.json'
      setTimeout(() => URL.revokeObjectURL(link.href), 3000)
      link.click()
    } catch {
      report(t('备份下载失败，请重试。', 'Backup download failed. Please retry.'))
    }
  }

  function choose(next: Direction | null) {
    report('')
    setReview(next)
  }

  function setTransient() {
    manage(false)
    setSignup(false)
    setRemote(null)
    setReview(null)
    setSaved(false)
    setSynced(false)
    report('')
    reveal(false)
  }
  const replaced = saving ? remote?.state : state
  const refresh = (
    <button className="outline" onClick={() => run('session')}>
      <RefreshCw />
      {t('重新获取', 'Refresh')}
    </button>
  )
  return (
    <Dialog title={title} name="td-sync" close={close}>
      <h2>{settings ? t('账号管理', 'Account settings') : title}</h2>
      {notice && <p role="status">{notice}</p>}
      {settings && user ? (
        <AccountPanel
          zh={z}
          user={user}
          revision={remote?.state ? remote.revision : undefined}
          backup={() => {
            if (remote?.state) download(remote.state, true)
          }}
          back={() => {
            manage(false)
            void run('session')
          }}
          logout={(msg) => {
            setUser(null)
            setTransient()
            onSynced(null, null, null)
            notify(msg)
          }}
          erased={(revision) => {
            setTransient()
            setRemote({ revision, updatedAt: null, state: null })
            onSynced(user.username, null, user.id)
            notify(
              t(
                '服务端档案已清除。本机记录和账号仍保留。',
                'Server profile erased. Local records and account kept.',
              ),
            )
          }}
        />
      ) : user === undefined ? (
        busy ? (
          <p role="status">{t('正在连接…', 'Connecting…')}</p>
        ) : (
          refresh
        )
      ) : user === null ? (
        <>
          <p>
            {t(
              '登录后可对比本机与服务端的记录。只有确认保存时，才会上传档案。',
              'Compare your records across devices. Your profile is uploaded only when you confirm a save.',
            )}
          </p>
          <div className="switch" role="group" aria-label={t('账号操作', 'Account action')}>
            {[t('登录', 'Sign in'), t('注册', 'Register')].map((label, i) => (
              <button
                key={label}
                disabled={!!busy}
                aria-pressed={signup === !!i}
                className={signup === !!i ? 'selected' : ''}
                onClick={() => {
                  setSignup(!!i)
                  report('')
                  reveal(false)
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <form onSubmit={authenticate}>
            <label htmlFor="td-username">{t('用户名', 'Username')}</label>
            <input
              id="td-username"
              name="username"
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={32}
              aria-describedby={signup ? 'td-user-help' : undefined}
              readOnly={!!busy}
            />
            {signup && (
              <small id="td-user-help">
                {t('3–32 位英文字母、数字或下划线', '3–32 letters, numbers or underscores')}
              </small>
            )}
            <label htmlFor="td-password">{t('密码', 'Password')}</label>
            <div className="td-password">
              <input
                key={String(signup)}
                id="td-password"
                name="password"
                type={visible ? 'text' : 'password'}
                required
                autoComplete={signup ? 'new-password' : 'current-password'}
                aria-describedby={signup ? 'td-pass-help' : undefined}
                readOnly={!!busy}
              />
              <button
                type="button"
                className="icon"
                aria-label={
                  visible ? t('隐藏密码', 'Hide password') : t('显示密码', 'Show password')
                }
                onClick={() => reveal(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
            {signup && <small id="td-pass-help">{t('10–128 个字符', '10–128 characters')}</small>}
            <button type="submit" className="primary" disabled={!!busy}>
              {busy
                ? t('正在连接…', 'Connecting…')
                : signup
                  ? t('创建账号', 'Create account')
                  : t('登录账号', 'Sign in to account')}
            </button>
          </form>
        </>
      ) : (
        <>
          <div className="td-account">
            <strong>{user.username}</strong>
            <button
              className="textBtn"
              disabled={!!busy}
              onClick={() => {
                manage(true)
                notify('')
                report('')
                setReview(null)
              }}
            >
              {t('账号管理', 'Settings')}
            </button>
            <button disabled={!!busy} className="textBtn" onClick={() => run('logout')}>
              {t('退出登录', 'Sign out')}
            </button>
          </div>
          {remote ? (
            <>
              <div className="td-version">
                <span>
                  {remote.updatedAt === null
                    ? t('服务端暂无记录', 'No server copy yet')
                    : t('服务端版本 ', 'Server version ') +
                      remote.revision +
                      ' · ' +
                      new Date(remote.updatedAt).toLocaleString(z ? 'zh-CN' : 'en-GB', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                </span>
                {!review && (
                  <button className="textBtn" disabled={!!busy} onClick={() => run('profile')}>
                    <RefreshCw />
                    {t('刷新', 'Refresh')}
                  </button>
                )}
              </div>
              <Comparison state={state} other={remote.state} />
              {review ? (
                <>
                  <p className="td-review" role="status">
                    {saving
                      ? remote.state
                        ? t(
                            '确认用本机记录替换此账号的全部服务端记录？此操作无法撤销。',
                            'Replace all server records for this account with this device’s records? This cannot be undone.',
                          )
                        : t(
                            '确认将本机的测试、历史、收藏、主页资料、作品集及历史版本、日历选图和随笔、灵感夹、灵感板、画册和隐藏记录保存到此账号？',
                            'Save your tests, history, saved photos, boards, profile, portfolios and their previous versions, calendar entries and notes, photo books, shortlist and hidden items to this account?',
                          )
                      : t(
                          '确认用服务端记录替换本机全部记录？语言和主题会保留。此操作无法撤销。',
                          'Replace this device’s records with the server copy? Your language and theme stay the same. This cannot be undone.',
                        )}
                  </p>
                  {replaced && (
                    <button className="textBtn td-copy" onClick={() => download(replaced)}>
                      <Download />
                      {saving
                        ? t('先下载服务端备份', 'Back up server copy first')
                        : t('先下载本机备份', 'Back up this device first')}
                    </button>
                  )}
                  <div className="actions">
                    <button className="outline" disabled={!!busy} onClick={() => choose(null)}>
                      {t('取消', 'Cancel')}
                    </button>
                    <button className="primary" disabled={!!busy} onClick={() => run(review)}>
                      {busy
                        ? t('同步中…', 'Syncing…')
                        : saving
                          ? t('确认保存', 'Confirm save')
                          : t('确认恢复', 'Confirm restore')}
                    </button>
                  </div>
                </>
              ) : synced ? (
                <p className="td-equal" role="status">
                  <Check />
                  {saved
                    ? t(
                        '已保存到服务端。之后的更改需要手动同步。',
                        'Saved to the server. Sync future changes manually.',
                      )
                    : t(
                        '两端记录一致。之后的更改需要手动同步。',
                        'Both copies match. Sync future changes manually.',
                      )}
                </p>
              ) : (
                <>
                  <p>
                    {remote.state && t('两端记录不同。', 'Your copies differ. ')}
                    {t(
                      '同步会替换目标端的记录，包含主页资料、作品集及历史版本、日历选图和随笔、灵感夹、灵感板备注、画册草稿、布局和实验配方，不含个人图库、混合展览、参考图、好友码和本机风格筛选。创作工程请前往创作中心单独同步。退出登录后，本机记录仍会保留。',
                      'Sync includes your profile, portfolios and their previous versions, calendar entries and notes, shortlist, board notes, photo books, layouts and studio recipes. Personal photos, mixed shows, reference images, friend codes and style filters stay local. Sync design projects separately in Creative studio. Signing out keeps local records.',
                    )}
                  </p>
                  <div className="actions">
                    <button className="primary" disabled={!!busy} onClick={() => choose('save')}>
                      <CloudUpload />
                      {t('保存到服务端', 'Save to server')}
                    </button>
                    <button
                      className="outline"
                      disabled={!!busy || !remote.state}
                      onClick={() => choose('restore')}
                    >
                      <CloudDownload />
                      {t('恢复到本机', 'Restore here')}
                    </button>
                  </div>
                </>
              )}
            </>
          ) : busy ? (
            <p role="status">{t('正在读取服务端记录…', 'Loading server records…')}</p>
          ) : (
            refresh
          )}
        </>
      )}
      {error && (
        <p role="alert" className="td-sync-error">
          {error}
        </p>
      )}
    </Dialog>
  )
}
