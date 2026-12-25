'use client'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'

type Props = {
  zh: boolean
  user: { username: string; id: string }
  revision?: number
  backup: () => void
  back: () => void
  logout: (message: string) => void
  erased: (revision: number) => void
}
type Panel = 'sessions' | 'password' | 'clear' | 'revoke'

export default function AccountPanel({ zh, user, revision, backup, back, logout, erased }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [mode, set] = useState<Panel>('sessions')
  const [busy, wait] = useState(false)
  const [active, count] = useState<number | null>(null)
  const [error, fail] = useState(''),
    [notice, report] = useState('')
  const req = useRef<AbortController | null>(null)
  const headers = { 'X-Profile-Owner': user.id }
  function go(next: Panel) {
    set(next)
    fail('')
    report('')
  }
  function handle(e: unknown) {
    if (e instanceof ApiError) {
      if (e.status === 401 || e.code === 'account_changed')
        return logout(
          t('登录状态已改变，请重新打开账号与同步。', 'Session changed. Reopen Account & sync.'),
        )
      if (e.code === 'invalid_password') return fail(t('当前密码不正确。', 'Incorrect current password.'))
      if (e.code === 'unchanged_password')
        return fail(t('请输入不同的新密码。', 'Choose a different password.'))
      if (e.status === 409 || e.status === 404)
        return fail(t('档案已变化，请返回并刷新。', 'The profile changed. Go back and refresh.'))
      if (e.status === 429)
        return fail(t('尝试次数过多，请稍后再试。', 'Too many attempts. Try again later.'))
      if (e.status === 422) return fail(t('请检查密码长度。', 'Check the password length.'))
    }
    fail(t('无法确认结果，请返回并刷新。', 'Unable to verify the result. Go back and refresh.'))
  }
  useEffect(() => () => req.current?.abort(), [])
  useEffect(() => {
    if (mode !== 'sessions') return
    const ctl = new AbortController()
    req.current = ctl
    api<{ active: number }>('/sessions', { headers, signal: ctl.signal })
      .then((result) => {
        if (!ctl.signal.aborted) count(result.active)
      })
      .catch((e) => {
        if (!ctl.signal.aborted) handle(e)
      })
    return () => ctl.abort()
  }, [user.id, mode])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const current_password = String(form.get('current') ?? '')
    const new_password = String(form.get('next') ?? '')
    fail('')
    if (mode === 'password') {
      if ([...new_password].length < 10 || [...new_password].length > 128)
        return fail(t('新密码需为 10–128 个字符。', 'Choose 10–128 characters.'))
      if (form.get('repeat') !== new_password)
        return fail(t('两次新密码不一致。', 'The new passwords do not match.'))
    }
    req.current?.abort()
    const ctl = new AbortController()
    req.current = ctl
    const opts = { headers, method: 'POST', signal: ctl.signal }
    wait(true)
    try {
      if (mode === 'revoke') {
        const r = await api<{ active: number; revoked: number }>('/sessions/revoke-others', {
          ...opts,
          body: '{}',
        })
        if (ctl.signal.aborted) return
        count(r.active)
        go('sessions')
        report(
          t('已退出其他会话，共 ' + r.revoked + ' 个。', 'Signed out ' + r.revoked + ' other sessions.'),
        )
      } else if (mode === 'password') {
        await api('/password', { ...opts, body: JSON.stringify({ current_password, new_password }) })
        if (!ctl.signal.aborted)
          logout(
            t(
              '密码已修改，所有会话已退出。请重新登录。',
              'Password changed. All sessions signed out. Sign in again.',
            ),
          )
      } else if (mode === 'clear' && revision) {
        const r = await api<{ revision: number }>('/profile', {
          ...opts,
          method: 'DELETE',
          body: JSON.stringify({ current_password, expected_revision: revision }),
        })
        if (!ctl.signal.aborted) erased(r.revision)
      }
    } catch (e) {
      if (!ctl.signal.aborted) handle(e)
    } finally {
      if (!ctl.signal.aborted) wait(false)
    }
  }
  const labels = {
    password: t('修改密码', 'Change password'),
    revoke: t('退出其他会话', 'Sign out other sessions'),
    clear: t('清除服务端档案', 'Erase server profile'),
    sessions: t('账号管理', 'Account settings'),
  }
  return (
    <div className="account-panel">
      <button className="textBtn" disabled={busy} onClick={back}>
        {t('返回同步', 'Back to sync')}
      </button>
      <h3>{user.username}</h3>
      {mode === 'sessions' ? (
        <>
          <p>
            {active === null
              ? t('正在读取会话…', 'Checking sessions…')
              : t(
                  '共有 ' + active + ' 个有效会话，含当前浏览器。',
                  active + ' active session(s), including this browser.',
                )}
          </p>
          <div className="account-options">
            <button className="outline" disabled={!active || active < 2} onClick={() => go('revoke')}>
              {labels.revoke}
            </button>
            <button className="outline" onClick={() => go('password')}>
              {labels.password}
            </button>
            {!!revision && (
              <button className="textBtn danger" onClick={() => go('clear')}>
                {labels.clear}
              </button>
            )}
          </div>
        </>
      ) : (
        <form onSubmit={submit} key={mode}>
          <h3>{labels[mode]}</h3>
          {mode === 'clear' ? (
            <>
              <p>
                {t(
                  '将永久删除服务端版本 ' +
                    revision +
                    ' 的测试、历史、收藏、灵感板和推荐互动。保留账号、本机记录和独立的云端创作工程。',
                  'Permanently delete server profile v' +
                    revision +
                    ', including tests, history, saves, boards and interactions. Keep the account, local records and independent cloud designs.',
                )}
              </p>
              <button type="button" className="textBtn td-copy" onClick={backup}>
                {t('先下载服务端备份', 'Back up server profile')}
              </button>
            </>
          ) : mode === 'revoke' ? (
            <p>
              {t(
                '其他浏览器需要重新登录，设备上的本机记录会保留。',
                'Other browsers will need to sign in again. Local records will remain.',
              )}
            </p>
          ) : (
            <p>
              {t(
                '修改后所有会话都会退出，包括当前浏览器。',
                'Changing your password signs you out everywhere, including here.',
              )}
            </p>
          )}
          {mode !== 'revoke' && (
            <>
              <input type="hidden" name="username" value={user.username} autoComplete="username" />
              <label>
                {t('当前密码', 'Current password')}
                <input required type="password" name="current" autoComplete="current-password" />
              </label>
              {mode === 'password' && (
                <>
                  <label>
                    {t('新密码（10–128 个字符）', 'New password (10–128 characters)')}
                    <input required type="password" name="next" autoComplete="new-password" />
                  </label>
                  <label>
                    {t('再次输入新密码', 'Repeat new password')}
                    <input required type="password" name="repeat" autoComplete="new-password" />
                  </label>
                </>
              )}
            </>
          )}
          <div className="actions">
            <button disabled={busy} type="button" className="outline" onClick={() => go('sessions')}>
              {t('取消', 'Cancel')}
            </button>
            <button disabled={busy} className="primary" type="submit">
              {busy
                ? t('处理中…', 'Working…')
                : mode === 'clear'
                  ? t('确认永久删除', 'Permanently erase')
                  : labels[mode]}
            </button>
          </div>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="td-sync-error">
          {error}
        </p>
      )}
    </div>
  )
}
