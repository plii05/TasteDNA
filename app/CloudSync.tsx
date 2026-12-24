'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  Check,
  CircleAlert,
  Cloud,
  CloudCheck,
  CloudDownload,
  CloudUpload,
  CopyCheck,
  Download,
  FileUp,
  FolderHeart,
  History,
  Layers,
  LockKeyhole,
  LogOut,
  Monitor,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { Dialog, Mark } from './ui'
import { type AppState } from '../lib/archive'
import { byId, path } from '../lib/gallery'
import { counts, parts, type CloudData, type Part } from '../lib/cloudData'
import { captureLocal, assertCurrent, restoreLocal, type LocalView } from '../lib/cloudLocal'
import {
  type Vault,
  fetchVault,
  hasCloud,
  hostedSync,
  sameVersion,
  signIn,
  signOut,
} from '../lib/cloudClient'
import {
  type Choice,
  type Picks,
  type Plan,
  backupName,
  bundle,
  bytes,
  differences,
  fileLimit,
  makePlan,
  unpack,
} from '../lib/cloudPlan'
import { BackupError } from '../lib/transfer'
import './cloud.css'

type Word = (cn: string, en: string) => string
type Source = 'cloud' | 'previous' | 'file'
const icons = { profile: FolderHeart, camp: Layers, practice: Camera }
const receipt = 'tastedna.sync.receipt.v1'
const names = (t: Word) => ({
  profile: t('审美档案', 'Taste profile'),
  camp: t('训练营', 'Training camp'),
  practice: t('拍摄作业', 'Assignments'),
})
const caption = (t: Word) => ({
  profile: t(
    '测试与历史、收藏、灵感板、画册、主页、作品集及日历',
    'Quiz, history, saves, boards, books, profile, portfolios and calendar',
  ),
  camp: t('训练计划、答题进度、练习日期和笔记', 'Plans, answers, practice dates and notes'),
  practice: t(
    '课次、难度、时间和前后测量值，不含原图',
    'Lesson, level, time and measurements. No photos.',
  ),
})
function format(at: number | null, z: boolean) {
  return at
    ? new Date(at).toLocaleString(z ? 'zh-CN' : 'en-GB', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—'
}
function message(e: unknown, t: Word) {
  const code = e instanceof BackupError ? e.code : e instanceof Error ? e.message : ''
  return (
    (
      {
        anonymous: t('登录已失效，请重新登录。', 'Your session expired. Please sign in again.'),
        large: t(
          '记录超出容量。云端总计最多 768 KiB，本机备份文件最多 6 MiB。请减少同步项目或分项备份。',
          'Size limit reached. Cloud storage allows 768 KiB and backup files 6 MiB. Select fewer sections or use separate backups.',
        ),
        invalid: t(
          '无法验证记录。请检查文件格式与版本，原有数据仍保留。',
          'Could not verify the records. Check the file and version. Your records are unchanged.',
        ),
        conflict: t(
          '账号或云端版本已变化。请刷新后重新比较。',
          'The account or cloud version changed. Refresh to compare again.',
        ),
        stale: t(
          '本机记录已变化，请重新载入后比较。',
          'Device records changed. Reload to compare again.',
        ),
        rollback: t(
          '写入被中断，部分本机记录可能已变化。请先核对各项记录再操作。',
          'Writing was interrupted. Some device records may have changed. Check each section before continuing.',
        ),
        storage: t(
          '无法保存到本机，请检查浏览器的可用空间或存储权限。',
          'Check free space and browser storage permissions.',
        ),
        denied: t(
          '请求未通过验证，请在公开站点重新登录。',
          'Request denied. Sign in again on the public site.',
        ),
        response: t(
          '未能核实云端版本。请刷新后查看最新记录。',
          'Could not verify the cloud version. Refresh to check the latest copy.',
        ),
      } as Record<string, string>
    )[code] ??
    t(
      '暂时无法连接云端。请检查网络并刷新，确认最新版本后再试。',
      'Cloud unavailable. Check the connection and refresh before trying again.',
    )
  )
}

function Figures({ part, values, t }: { part: Part; values: number[]; t: Word }) {
  const labels = {
    profile: [
      t('收藏', 'saved'),
      t('灵感板', 'boards'),
      t('历史', 'history'),
      t('测试', 'quiz'),
      t('作品集', 'folios'),
      t('日历', 'calendar'),
    ],
    camp: [t('轮次', 'rounds'), t('作答', 'answers'), t('练习天数', 'days')],
    practice: [t('作业', 'attempts'), t('达标', 'passed')],
  }
  return (
    <div className="cs-figures">
      {values.map((n, i) => (
        <span key={i}>
          <b>
            {n}
            {part === 'profile' && i === 3 ? '/20' : ''}
          </b>
          {labels[part][i]}
        </span>
      ))}
    </div>
  )
}

function Artwork({ state }: { state: AppState }) {
  const picks = state.boards.find((b) => b.id === 'main')?.ids ?? []
  const works = Array.from(
    new Set([
      ...picks.filter((id) => byId[id] && !state.hidden.includes(id)),
      'a24917',
      'n61002',
      'f13795',
    ]),
  ).slice(0, 3)
  return (
    <div className="cs-gallery" aria-hidden="true">
      {works.map((id) => (
        <div key={id}>
          <img alt="" src={path(byId[id])} />
        </div>
      ))}
      <div>
        <Mark size={38} />
      </div>
    </div>
  )
}

type Props = {
  state: AppState
  account?: () => void
  visit: (p: 'profile' | 'camp' | 'practice') => void
}
export default function CloudSync({ state, account, visit }: Props) {
  const z = state.zh
  const t: Word = (a, b) => (z ? a : b)
  const enabled = hasCloud()
  const [mode, setMode] = useState<Source>('cloud')
  const [local, setLocal] = useState<LocalView>()
  const [localError, setLocalError] = useState('')
  const [current, setCurrent] = useState<Vault>()
  const [prior, setPrior] = useState<Vault>()
  const [file, setFile] = useState<ReturnType<typeof unpack>>()
  const [fetching, setFetching] = useState(enabled)
  const [busy, setBusy] = useState(false)
  const [picks, choose] = useState<Picks>({})
  const [review, confirm] = useState<Plan | 'erase'>()
  const [agreed, agree] = useState(false)
  const [error, warn] = useState('')
  const [ok, tell] = useState('')
  const [unavailable, failed] = useState(false)
  const uploader = useRef<HTMLInputElement>(null)
  const active = useRef<AbortController | undefined>(undefined)
  const alive = useRef(false)
  const focus = useRef<HTMLDivElement>(null)
  const submitting = useRef(false)
  const label = names(t),
    info = caption(t)
  const previous = mode === 'previous',
    imported = mode === 'file'
  const writing = mode === 'cloud' && !!current
  const source = imported ? file : previous ? prior : current
  const other = source?.data ?? undefined
  const comparing = !!(local && source)
  const remoteTitle = imported
    ? t('备份文件', 'Backup file')
    : previous
      ? t('上一版', 'Previous')
      : t('云端', 'Cloud')
  const mine = useMemo(() => local && counts(local.data), [local])
  const theirs = useMemo(() => counts(other ?? {}), [other])
  const diff = useMemo(
    () => (local && source ? differences(local.data, other ?? {}, writing) : null),
    [local, source, other, writing],
  )
  const selected = parts.filter((p) => picks[p] && picks[p] !== 'skip')
  const labels = (items: Part[]) => items.map((p) => label[p]).join(z ? '、' : ', ')
  const cloudKB = Math.ceil(bytes(JSON.stringify(current?.data ?? {})) / 1024)
  const available = parts.filter((p) => diff && !diff[p].same && (writing || !diff[p].remoteEmpty))
  const choices: Record<Choice, string> = {
    skip: t('跳过', 'Skip'),
    upload: t('用本机', 'Use device'),
    restore: imported
      ? t('用文件', 'Use file')
      : previous
        ? t('用上一版', 'Use previous')
        : t('用云端', 'Use cloud'),
    merge: t('合并', 'Merge'),
  }

  function reset() {
    choose({})
    confirm(undefined)
    agree(false)
    warn('')
    tell('')
  }
  function switchMode(next: Source) {
    reset()
    setMode(next)
  }
  function revoke() {
    setCurrent(undefined)
    setPrior(undefined)
    setMode('cloud')
    choose({})
    confirm(undefined)
  }
  async function load(old = false, quiet = false) {
    if (!enabled || submitting.current) return
    active.current?.abort()
    const ctrl = new AbortController()
    active.current = ctrl
    setFetching(true)
    if (!quiet) reset()
    try {
      const next = await fetchVault({ previous: old }, ctrl.signal)
      if (ctrl.signal.aborted) return
      if (old) {
        if (
          !current ||
          next.owner !== current.owner ||
          next.revision !== current.revision ||
          next.updatedAt !== current.previousAt ||
          !next.data
        )
          throw Error('conflict')
        setPrior(next)
        setMode('previous')
      } else {
        setCurrent(next)
        setPrior(undefined)
        setMode('cloud')
      }
      failed(false)
    } catch (e) {
      if (ctrl.signal.aborted) return
      revoke()
      const anonymous = e instanceof Error && e.message === 'anonymous'
      failed(!anonymous)
      if (!anonymous) warn(message(e, t))
    } finally {
      if (!ctrl.signal.aborted) setFetching(false)
    }
  }

  useEffect(() => {
    alive.current = true
    try {
      if (sessionStorage.getItem(receipt) === 'restored')
        tell(t('本机记录已更新。', 'Device records updated.'))
      sessionStorage.removeItem(receipt)
    } catch {}
    void load(false, true)
    function resume(e: PageTransitionEvent) {
      if (e.persisted) {
        revoke()
        void load()
      }
    }
    window.addEventListener('pageshow', resume)
    return () => {
      alive.current = false
      active.current?.abort()
      window.removeEventListener('pageshow', resume)
    }
  }, [])
  useEffect(() => {
    let cancelled = false
    function read() {
      if (cancelled) return
      try {
        const snapshot = captureLocal(localStorage, state)
        setLocal(snapshot)
        setLocalError('')
      } catch (e) {
        setLocal(undefined)
        setLocalError(message(e, t))
      }
    }
    queueMicrotask(read)
    function changed(e: StorageEvent) {
      if (
        e.key !== null &&
        !['tastedna.v1', 'tastedna.camp.v1', 'tastedna.practice.v1'].includes(e.key)
      )
        return
      reset()
      read()
      warn(message(Error('stale'), t))
    }
    window.addEventListener('storage', changed)
    return () => {
      cancelled = true
      window.removeEventListener('storage', changed)
    }
  }, [state])

  function download(data: CloudData, origin: 'device' | 'previous' | 'cloud', at = Date.now()) {
    try {
      const link = document.createElement('a')
      const url = URL.createObjectURL(new Blob([bundle(data, at)], { type: 'application/json' }))
      link.href = url
      link.download = backupName(at, origin)
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
    } catch (e) {
      warn(message(e, t))
    }
  }
  // A cached comparison can outlive a session (e.g. sign-out in another tab).
  // Verify authorization and the exact revision before exporting either copy.
  async function downloadRemote() {
    const expected = previous ? prior : current
    if (!expected?.data || busy || fetching || submitting.current) return
    const ctrl = new AbortController()
    active.current = ctrl
    setBusy(true)
    try {
      const fresh = await fetchVault({ previous }, ctrl.signal)
      if (ctrl.signal.aborted) return
      sameVersion(fresh, expected)
      if (!fresh.data || !fresh.updatedAt) throw Error('conflict')
      download(fresh.data, previous ? 'previous' : 'cloud', fresh.updatedAt)
    } catch (e) {
      if (ctrl.signal.aborted) return
      confirm(undefined)
      if (e instanceof Error && ['anonymous', 'conflict'].includes(e.message)) {
        revoke()
        failed(e.message === 'conflict')
      }
      warn(message(e, t))
    } finally {
      setBusy(false)
    }
  }
  async function readFile(f: File) {
    if (busy || fetching) return
    reset()
    setBusy(true)
    try {
      if (f.size > fileLimit) throw new BackupError('large')
      const parsed = unpack(await f.text())
      if (!alive.current) return
      setFile(parsed)
      setMode('file')
      requestAnimationFrame(() => focus.current?.focus())
    } catch (e) {
      warn(message(e, t))
    } finally {
      setBusy(false)
    }
  }
  function preview() {
    if (!local || !source) return
    warn('')
    tell('')
    try {
      assertCurrent(localStorage, local)
      const result = makePlan(local.data, other ?? {}, writing, picks)
      if (result.selected.length) {
        confirm(result)
        agree(false)
      }
    } catch (e) {
      warn(message(e, t))
    }
  }

  async function apply() {
    if (!review || submitting.current || !agreed || (!local && review !== 'erase')) return
    submitting.current = true
    const ctrl = new AbortController()
    active.current = ctrl
    let committed = false
    setBusy(true)
    warn('')
    tell('')
    try {
      if (review === 'erase') {
        if (!current || !current.data) throw Error('conflict')
        const saved = await fetchVault({ write: { base: current, data: null } }, ctrl.signal)
        setCurrent(saved)
        setPrior(undefined)
        setMode('cloud')
        reset()
        tell(
          t(
            '云端的当前版和上一版均已清除。本机记录未改动。',
            'Both cloud copies were removed. Device records are unchanged.',
          ),
        )
        return
      }
      if (!local) return
      assertCurrent(localStorage, local)
      if (!imported) {
        const expected = previous ? prior : current
        if (!expected) throw Error('conflict')
        if (review.upload) {
          const updated = await fetchVault(
            { write: { base: expected, data: review.upload } },
            ctrl.signal,
          )
          committed = true
          setCurrent(updated)
          setPrior(undefined)
        } else {
          const fresh = await fetchVault({ previous }, ctrl.signal)
          sameVersion(fresh, expected)
        }
      }
      if (!alive.current || ctrl.signal.aborted) return
      if (review.down.length) {
        restoreLocal(localStorage, local, review.patch)
        try {
          sessionStorage.setItem(receipt, 'restored')
        } catch {}
        location.reload()
        return
      }
      assertCurrent(localStorage, local)
      reset()
      tell(
        t(
          '已保存到云端。其他设备登录同一账号即可取回。',
          'Saved to the cloud. Sign in with the same account on another device to restore.',
        ),
      )
    } catch (e) {
      if (ctrl.signal.aborted) return
      confirm(undefined)
      choose({})
      if (e instanceof Error && ['anonymous', 'conflict'].includes(e.message)) {
        revoke()
        failed(e.message === 'conflict')
      }
      warn(
        (committed
          ? t('云端已更新，请重新核对本机记录。', 'Cloud saved. Recheck your device. ')
          : '') + message(e, t),
      )
    } finally {
      setBusy(false)
      submitting.current = false
    }
  }
  const frozen = busy || fetching
  const signed = !!current
  const heading = account ? t('跨设备备份', 'Transfer records') : t('账号与同步', 'Account & sync')
  const sources = [current?.name, current?.data ? t('版本 ', 'Version ') + current.revision : '']
    .filter(Boolean)
    .join(' · ')
  const status = error || ok
  const feedbackRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (status && !review) feedbackRef.current?.scrollIntoView({ block: 'nearest' })
  }, [status, review])
  const reviewTitle =
    review === 'erase'
      ? t('清除云端档案？', 'Clear cloud copies?')
      : t('确认这次更改', 'Review changes')
  const buttonText =
    imported || previous ? t('预览恢复', 'Review restore') : t('预览同步', 'Review sync')

  return (
    <main className="wrap cs29">
      <div className="cs-heading">
        <h1>{heading}</h1>
        {signed && (
          <div className="cs-person">
            <span>
              <CloudCheck />
              {current.name}
            </span>
            <a target="_top" href={signOut}>
              <LogOut />
              {t('退出登录', 'Sign out')}
            </a>
          </div>
        )}
      </div>
      {!signed ? (
        <section className="cs-hero">
          <div className="cs-intro">
            <div className="cs-kicker">
              <Cloud />
              {t('跨设备同步', 'Across devices')}
            </div>
            <h2>
              {z ? (
                <>
                  <span>换一台设备，</span>
                  <span>接着上次的进度。</span>
                </>
              ) : (
                'Pick up where you left off.'
              )}
            </h2>
            <p>
              {account
                ? t(
                    '自托管账号可以同步主档案。想带上训练和作业记录，请使用下方的备份文件。',
                    'Self-hosted accounts sync your profile. Use a file below to move training and assignments too.',
                  )
                : t(
                    '用同一个账号取回收藏、训练笔记和拍摄进度。登录后先对比记录，只有确认的内容才会同步。',
                    'Bring favorites, notes and assignments to a new device. Compare both copies first and confirm exactly what to sync.',
                  )}
            </p>
            <div className="cs-actions">
              {enabled ? (
                fetching ? (
                  <span role="status">{t('正在核对登录状态…', 'Checking your account…')}</span>
                ) : unavailable ? (
                  <button className="primary" onClick={() => load()}>
                    <RefreshCw />
                    {t('重新连接', 'Reconnect')}
                  </button>
                ) : (
                  <a className="primary" target="_top" href={signIn}>
                    <Mark size={22} />
                    {t('使用 ChatGPT 登录', 'Sign in with ChatGPT')}
                  </a>
                )
              ) : account ? (
                <button className="primary" onClick={account}>
                  <Cloud />
                  {t('管理自托管账号', 'Manage local account')}
                </button>
              ) : (
                <a href={hostedSync} target="_blank" rel="noopener noreferrer" className="primary">
                  <Cloud />
                  {t('打开公开版登录', 'Sign in on the website')}
                </a>
              )}
              <button
                className="outline"
                onClick={() => uploader.current?.click()}
                disabled={frozen}
              >
                <FileUp />
                {t('导入备份', 'Import backup')}
              </button>
            </div>
            {!enabled && !account && (
              <small>
                {t(
                  '离线版仅支持文件迁移。请先下载本机备份，再到公开版导入。',
                  'Offline transfer uses files. Download a backup first, then import it on the website.',
                )}
              </small>
            )}
          </div>
          <Artwork state={state} />
        </section>
      ) : (
        <section className="cs-account">
          <div>
            <div className="cs-kicker">
              <Cloud />
              {t('我的云端档案', 'My cloud records')}
            </div>
            <h2>
              {current.data
                ? t('版本 ', 'Version ') + current.revision
                : t('还没有云端档案', 'No cloud copy yet')}
            </h2>
            <p>
              {current.data
                ? format(current.updatedAt, z) + '  ·  ' + cloudKB + ' / 768 KiB'
                : t(
                    '选择想保留的项目，再预览并确认。本机记录不会自动上传。',
                    'Choose what to save, then review and confirm. Uploads are manual.',
                  )}
            </p>
          </div>
          <div className="cs-actions">
            <button className="outline" onClick={() => load()} disabled={frozen}>
              <RefreshCw />
              {fetching ? t('正在刷新', 'Refreshing') : t('刷新', 'Refresh')}
            </button>
            {!!current.previousAt && (
              <button
                className="outline"
                disabled={frozen}
                onClick={() => (previous ? switchMode('cloud') : load(true))}
              >
                <History />
                {previous ? t('返回当前版', 'Current copy') : t('查看上一版', 'Previous copy')}
              </button>
            )}
          </div>
        </section>
      )}
      <input
        type="file"
        hidden
        ref={uploader}
        accept="application/json,.json"
        aria-label={t('选择备份文件', 'Choose backup file')}
        onChange={(e) => {
          const next = e.target.files?.[0]
          e.target.value = ''
          if (next) void readFile(next)
        }}
      />
      {localError && (
        <div role="alert" className="cs-notice bad">
          <CircleAlert />
          {localError}
          <button onClick={() => location.reload()}>{t('重新载入', 'Reload')}</button>
        </div>
      )}
      {status && (
        <div
          ref={feedbackRef}
          role={error ? 'alert' : 'status'}
          className={'cs-notice' + (error ? ' bad' : '')}
        >
          {error ? <CircleAlert /> : <Check />}
          {status}
          <button
            onClick={() => {
              warn('')
              tell('')
            }}
          >
            {t('知道了', 'Dismiss')}
          </button>
        </div>
      )}
      <div className="cs-section" ref={focus} tabIndex={-1}>
        <div>
          <h2>
            {imported
              ? t('从文件恢复', 'Restore a backup')
              : previous
                ? t('从上一版恢复', 'Restore a previous copy')
                : signed
                  ? t('对比两端记录', 'Compare records')
                  : t('本机记录', 'On this device')}
          </h2>
          <p>
            {previous || imported
              ? format((imported ? file?.at : prior?.updatedAt) ?? null, z) +
                (z ? ' · 仅更新本机，不改动云端。' : ' · Only this device will change.')
              : signed
                ? t(
                    '逐项选择保留哪一端。跳过的项目不变。',
                    'Choose which copy to keep for each section. Skipped items stay as they are.',
                  )
                : t(
                    '不用登录，也可以下载文件带到另一台设备。',
                    'Move your records with a file, even without an account.',
                  )}
          </p>
        </div>
        <div className="cs-actions">
          {previous || imported ? (
            <button
              className="outline"
              disabled={frozen}
              onClick={() => {
                switchMode('cloud')
                setFile(undefined)
              }}
            >
              {t('取消恢复', 'Cancel restore')}
            </button>
          ) : (
            <>
              {signed && (
                <button
                  className="outline"
                  disabled={frozen}
                  onClick={() => uploader.current?.click()}
                >
                  <FileUp />
                  {t('导入备份', 'Import backup')}
                </button>
              )}
              {local && (
                <button className="outline" onClick={() => download(local.data, 'device')}>
                  <Download />
                  {t('下载本机备份', 'Download backup')}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {local && mine && (
        <div className={'cs-items' + (comparing ? ' is-comparing' : '')}>
          {parts.map((p) => {
            const Icon = icons[p],
              d = diff?.[p]
            const alternatives: Choice[] = ['skip']
            if (d && !d.same) {
              if (writing && !d.localEmpty) alternatives.push('upload')
              if (!d.remoteEmpty) alternatives.push('restore')
              if (d.combined && (writing || d.combined !== local.data[p]))
                alternatives.push('merge')
            }
            const choice = picks[p] ?? 'skip'
            return (
              <section key={p} className={'cs-item' + (choice !== 'skip' ? ' active' : '')}>
                <div className="cs-topic">
                  <span>
                    <Icon />
                  </span>
                  <div>
                    <h3>{label[p]}</h3>
                    <p>{info[p]}</p>
                  </div>
                </div>
                <div className="cs-record">
                  {comparing && (
                    <strong>
                      <Monitor />
                      {t('本机', 'Device')}
                    </strong>
                  )}
                  <Figures part={p} values={mine[p]} t={t} />
                </div>
                {comparing && d ? (
                  <>
                    <div className="cs-record">
                      <strong>
                        {imported ? <FileUp /> : previous ? <History /> : <Cloud />}
                        {remoteTitle}
                      </strong>
                      {other?.[p] ? (
                        <Figures part={p} values={theirs[p]} t={t} />
                      ) : (
                        <p>{t('暂无记录', 'No records')}</p>
                      )}
                    </div>
                    <div className="cs-select">
                      {alternatives.length === 1 ? (
                        <span className="cs-fixed">
                          {d.same ? (
                            <>
                              <Check />
                              {d.localEmpty
                                ? t('两端均为空', 'Both empty')
                                : t('内容一致', 'Identical')}
                            </>
                          ) : (
                            t('无可恢复记录', 'Nothing to restore')
                          )}
                        </span>
                      ) : (
                        <>
                          <div className="cs-choices" role="group" aria-label={label[p]}>
                            {alternatives.map((op) => (
                              <button
                                key={op}
                                aria-pressed={op === choice}
                                disabled={frozen}
                                onClick={() => {
                                  warn('')
                                  tell('')
                                  choose((old) => ({ ...old, [p]: op }))
                                }}
                              >
                                {choices[op]}
                              </button>
                            ))}
                          </div>
                          {!d.localEmpty && !d.remoteEmpty && !d.combined && (
                            <small>
                              {t(
                                '内容有冲突或超出合并上限，请手动选择。',
                                'Conflicting changes or size limit. Choose a copy.',
                              )}
                            </small>
                          )}
                          {choice === 'merge' && (
                            <small>
                              {t(
                                '去重后保留双方内容，可能找回曾删除的记录。',
                                'Combining both copies may bring back deleted items.',
                              )}
                            </small>
                          )}
                        </>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="cs-links">
                    <button onClick={() => visit(p)}>{t('查看记录', 'Open')}</button>
                    <button
                      aria-label={t('下载', 'Download ') + label[p]}
                      title={t('下载', 'Download ') + label[p]}
                      onClick={() => download({ [p]: local.data[p] }, 'device')}
                    >
                      <Download />
                    </button>
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
      {comparing && diff && (
        <div className="cs-commit">
          {available.length ? (
            <>
              <span>
                {t('已选 ', 'Selected ')}
                {selected.length} / {available.length}
              </span>
              {available.some(
                (p) =>
                  diff[p].suggestion !== 'skip' &&
                  (writing ||
                    diff[p].suggestion !== 'merge' ||
                    diff[p].combined !== local?.data[p]),
              ) && (
                <button
                  className="cs-suggest"
                  disabled={frozen}
                  onClick={() => {
                    const next: Picks = {}
                    for (const p of available)
                      if (
                        writing ||
                        diff[p].suggestion !== 'merge' ||
                        diff[p].combined !== local?.data[p]
                      )
                        next[p] = diff[p].suggestion
                    choose(next)
                    warn('')
                    tell('')
                  }}
                >
                  {t('选择可合并或补齐的项', 'Select compatible changes')}
                </button>
              )}
              <button disabled={!selected.length || frozen} className="primary" onClick={preview}>
                <CopyCheck />
                {buttonText}
              </button>
            </>
          ) : (
            <p>
              {imported || previous
                ? t('没有需要恢复的记录。', 'No changes to restore.')
                : parts.every((p) => diff[p].localEmpty)
                  ? t(
                      '先收藏喜欢的作品或完成一次练习，就可以在这里同步。',
                      'Save a work or complete a lesson to start syncing.',
                    )
                  : t('已保存的内容与本机一致。', 'All records match this device.')}
            </p>
          )}
        </div>
      )}
      <div className="cs-foot">
        <LockKeyhole />
        <div>
          <h3>{t('哪些内容留在本机？', 'What stays on this device?')}</h3>
          <p>
            {t(
              '个人图库与原图、地图足迹、审美反馈、推荐行为记录、语言和主题不会同步。审美反馈请在「审美反馈」单独备份。档案可能含主页资料和笔记，备份文件请妥善保管。',
              'Personal photos, map activity, taste feedback, recommendation research, language and theme stay on this device. Back up ratings under Taste feedback. Keep backup files private as they can include profile details and notes.',
            )}
          </p>
          {enabled && (
            <p>
              {t(
                '手动保存时，云端只保留当前版和上一版。退出账号后本机仍保留记录，共用设备请另行清除。',
                'Cloud storage keeps the latest two manual saves. Signing out leaves records in this browser. Clear them separately on shared devices.',
              )}
            </p>
          )}
        </div>
        {signed && current.data && !imported && (
          <div className="cs-tools">
            {other && (
              <button disabled={frozen} onClick={downloadRemote}>
                <CloudDownload />
                {previous
                  ? t('下载上一版', 'Download previous')
                  : t('下载云端备份', 'Download cloud copy')}
              </button>
            )}
            {!previous && (
              <button
                disabled={frozen}
                className="cs-danger"
                onClick={() => {
                  agree(false)
                  confirm('erase')
                }}
              >
                <Trash2 />
                {t('清除云端记录', 'Clear cloud copies')}
              </button>
            )}
          </div>
        )}
      </div>
      {review && (
        <Dialog
          name="cs-review"
          title={reviewTitle}
          close={() => {
            if (!busy) confirm(undefined)
          }}
        >
          <h2>{reviewTitle}</h2>
          {!imported && <p>{sources}</p>}
          {review === 'erase' ? (
            <>
              <p>
                {t(
                  '将永久删除这个账号的当前版和上一版，不能撤销。本机记录和个人图库不受影响。',
                  'Both cloud copies will be permanently deleted. Device records and personal photos are unaffected.',
                )}
              </p>
              {current?.data && (
                <button className="outline" disabled={busy} onClick={downloadRemote}>
                  <CloudDownload />
                  {t('先下载当前版', 'Download current copy')}
                </button>
              )}
            </>
          ) : (
            <>
              {review.up.length > 0 && (
                <div className="cs-direction">
                  <CloudUpload />
                  <div>
                    <b>{t('保存到云端', 'Save to cloud')}</b>
                    <p>{labels(review.up)}</p>
                  </div>
                </div>
              )}
              {review.down.length > 0 && (
                <div className="cs-direction">
                  <Monitor />
                  <div>
                    <b>{t('更新本机', 'Update this device')}</b>
                    <p>{labels(review.down)}</p>
                  </div>
                </div>
              )}
              {review.selected.map((p) => {
                const value = review.patch[p] ?? review.upload?.[p]
                return value ? (
                  <div className="cs-result" key={p}>
                    <b>
                      {label[p]} · {choices[picks[p]!]}
                    </b>
                    <Figures part={p} values={counts({ [p]: value })[p]} t={t} />
                  </div>
                ) : null
              })}
              {review.up.length > 0 && (
                <p>
                  {t(
                    '保存后，当前云端档案将成为上一版。更早版本不会保留。',
                    'The current cloud copy becomes the previous one. Older versions will no longer be available.',
                  )}
                </p>
              )}
              {review.down.length > 0 && local && (
                <>
                  <p>
                    {t(
                      '确认后将替换所选本机记录并重新载入页面。建议先下载备份。',
                      'Selected device records will be replaced and the page will reload. Download a backup first.',
                    )}
                  </p>
                  <button className="outline" onClick={() => download(local.data, 'device')}>
                    <Download />
                    {t('下载本机备份', 'Download device backup')}
                  </button>
                </>
              )}
              {review.selected.some((p) => picks[p] === 'merge') && (
                <p>
                  {t(
                    '合并保留双方不重复的记录，曾删除的内容可能重新出现。',
                    'Merging keeps unique records from both sides and may restore deleted content.',
                  )}
                </p>
              )}
            </>
          )}
          <label>
            <input
              type="checkbox"
              checked={agreed}
              disabled={busy}
              onChange={(e) => agree(e.target.checked)}
            />
            {review === 'erase'
              ? t('我了解清除后无法恢复', 'I understand this cannot be undone')
              : t('已核对内容和更新方向', 'I checked the records and destinations')}
          </label>
          <div className="cs-actions">
            <button className="outline" disabled={busy} onClick={() => confirm(undefined)}>
              {t('取消', 'Cancel')}
            </button>
            <button className="primary" disabled={!agreed || busy} onClick={apply}>
              {busy
                ? t('正在处理…', 'Working…')
                : review === 'erase'
                  ? t('永久清除', 'Delete permanently')
                  : writing
                    ? t('确认同步', 'Confirm sync')
                    : t('确认恢复', 'Confirm restore')}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
