'use client'
import release from '../lib/release.json'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  ChartNoAxesCombined,
  Download,
  ImageDown,
  FlaskConical,
  UsersRound,
  Monitor,
  Settings2,
  MessageCircle,
  RefreshCw,
  LockKeyhole,
  Check,
  Pause,
  Trash2,
  Globe2,
} from 'lucide-react'
import { pulseDate, reasons, type Reason } from '../lib/pulseTypes'
import {
  configurePulse,
  configureRanking,
  trialArm,
  readPulse,
  feedbackPulse,
  stepPulse,
  subscribePulse,
} from '../lib/pulseRecorder'
import {
  scheduleStudy,
  studyAvailable,
  groupReport,
  stopStudy,
  syncPulse,
  syncState,
  onSync,
  owesWithdrawal,
} from '../lib/pulseSync'
import { rankingCSV, sampleSubjects, summarize, type PulseSummary } from '../lib/pulseStats'
import { Dialog } from './ui'
import PulseDashboard from './PulseDashboard'
import PulsePrint from './PulsePrint'
import './pulse.css'

type Source = 'demo' | 'mine' | 'group'
const say = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const snap = () => undefined
const useRecords = () => useSyncExternalStore(subscribePulse, readPulse, snap)

export function useStudyVisits(loaded: boolean, page: string) {
  useEffect(() => {
    if (!loaded) return
    const heartbeat = () => {
      if (document.visibilityState === 'visible') stepPulse('visit')
    }
    heartbeat()
    const off = scheduleStudy()
    document.addEventListener('visibilitychange', heartbeat)
    return () => {
      off?.()
      document.removeEventListener('visibilitychange', heartbeat)
    }
  }, [loaded])
  useEffect(() => {
    if (!loaded) return
    if (page === 'camp' || page === 'advisor' || page === 'practice') stepPulse(page)
    else stepPulse('visit')
  }, [page, loaded])
}

function Feedback({ zh, done }: { zh: boolean; done: () => void }) {
  const t = say(zh)
  const row = useRecords()
  const today = row?.subject.days.find((d) => d.date === pulseDate())
  const labels = zh
    ? ['合我口味', '有新发现', '过于重复', '不合口味', '其他']
    : ['Good match', 'New discoveries', 'Repetitive', 'Poor match', 'Other']
  const [error, warn] = useState(false)
  const [choice, choose] = useState<Reason | undefined>(today?.feedback)
  function apply(value?: Reason) {
    feedbackPulse(value)
    if (readPulse()?.subject.days.find((d) => d.date === pulseDate())?.feedback === value) done()
    else warn(true)
  }
  return (
    <Dialog name="pl28-dialog" title={t('推荐反馈', 'Feedback')} close={done}>
      <h2>{t('这批推荐怎么样？', 'How did these picks feel?')}</h2>
      <p>
        {t(
          '每天保留一条反馈，可以修改或撤回。反馈不影响收藏或推荐排序。',
          'One response per day. Edit or remove it anytime today. Your favorites and ranking stay unchanged.',
        )}
      </p>
      <div className="pl28-options">
        {reasons.map((item, i) => (
          <button
            key={item}
            aria-pressed={choice === item}
            className="outline"
            onClick={() => choose(item)}
          >
            {labels[i]}
          </button>
        ))}
      </div>
      <p>
        {row?.share
          ? t('这项反馈会计入线上汇总。', 'This response contributes to the shared report.')
          : t('反馈仅保存在本机。', 'This response stays on this device.')}
      </p>
      {error && (
        <p role="alert">
          {t('无法保存，请检查浏览器存储权限。', 'Check browser storage access and retry.')}
        </p>
      )}
      <div className="pl28-options">
        <button
          className="primary"
          disabled={!choice || !row?.enabled}
          onClick={() => apply(choice)}
        >
          {t('保存反馈', 'Save response')}
        </button>
        {today?.feedback && (
          <button className="outline" onClick={() => apply()}>
            {t('撤回今天的反馈', 'Remove response')}
          </button>
        )}
      </div>
    </Dialog>
  )
}
export function PulseStrip({
  zh,
  show,
  eligible,
}: {
  zh: boolean
  show: () => void
  eligible: boolean
}) {
  const t = say(zh)
  const local = useRecords()
  const arm = trialArm()
  const [respond, open] = useState(false)
  const replied = local?.subject.days.find((d) => d.date === pulseDate())?.feedback
  return (
    <div className="pl28-strip">
      <button onClick={show}>
        <ChartNoAxesCombined />
        {t('推荐表现', 'Recommendation insights')}
      </button>
      <span>
        {local?.enabled
          ? (local.share
              ? t('参与线上汇总', 'Sharing daily totals')
              : t('仅本机记录', 'Local only')) +
            (eligible && arm
              ? ' · ' +
                (arm === 'A'
                  ? t('A 组 · 旧版精选', 'A · Original')
                  : t('B 组 · 多路融合', 'B · Multi-source'))
              : t(' · 不计入实验', ' · Outside experiment'))
          : t('记录已关闭，可查看演示或自愿参与。', 'Recording off. Explore the demo or opt in.')}
      </span>
      {local?.enabled && (
        <button onClick={() => open(true)}>
          <MessageCircle />
          {replied ? t('修改反馈', 'Edit feedback') : t('评价这批推荐', 'Rate recommendations')}
        </button>
      )}
      {respond && <Feedback zh={zh} done={() => open(false)} />}
    </div>
  )
}
type Props = {
  zh: boolean
  registered: boolean
  feed: () => void
  practice: () => void
  test: () => void
  evaluate: () => void
}
function DataFiles({
  zh,
  source,
  stats,
  close,
  print,
}: {
  zh: boolean
  source: Source
  stats: PulseSummary
  close: () => void
  print: () => void
}) {
  const t = say(zh)
  const [urls, set] = useState<string[]>([])
  const title =
    source === 'demo'
      ? t('模拟样本', 'Simulation')
      : source === 'mine'
        ? t('本机记录', 'This browser')
        : t('参与者汇总', 'Opt-in group')
  const base = 'TasteDNA-' + source + '-' + stats.from + '-' + stats.to
  useEffect(() => {
    const json = JSON.stringify(
      {
        version: release.version,
        source,
        simulated: source === 'demo',
        timezone: 'Asia/Shanghai',
        minimum: source === 'group' ? 5 : 1,
        scope: 'Feed grid, 50% visible for 1s or direct action',
        ranking: {
          armA: 'legacy',
          armB: 'multi-source',
          variety: 0.35,
          eligibility: 'Opt-in, full profile, default For you, all categories, no tuning',
          metric: 'Saving browsers divided by exposed browsers within each arm',
          interval: 'B minus A, 95% Newcombe interval, exploratory',
        },
        ...stats,
      },
      null,
      2,
    )
    const rate = (n: number, d: number) => (d ? (n / d).toFixed(6) : '')
    const csv = [
      'source,date,people,exposed_browsers,views,opens,saves,opened_then_saved,open_rate,save_rate',
      ...stats.trend.map((d) =>
        [
          source,
          d.date,
          d.people,
          d.exposed,
          d.views,
          d.opens,
          d.saves,
          d.both,
          rate(d.opens, d.views),
          rate(d.saves, d.views),
        ].join(','),
      ),
    ].join('\r\n')
    const ranking = rankingCSV(stats, source)
    const links = [
      new Blob([json], { type: 'application/json' }),
      new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
      ...(ranking ? [new Blob(['\uFEFF' + ranking], { type: 'text/csv;charset=utf-8' })] : []),
    ].map((b) => URL.createObjectURL(b))
    set(links)
    return () => links.forEach((u) => URL.revokeObjectURL(u))
  }, [source, stats])
  return (
    <Dialog name="pl28-dialog" title={t('导出数据', 'Export')} close={close}>
      <h2>{t('导出分析', 'Export insights')}</h2>
      <p>
        {title} · {stats.from} – {stats.to}
      </p>
      <p>
        {t(
          'JSON 包含本期全部汇总。CSV 分别提供每日趋势和符合展示条件的排序实验数据，不含浏览器标识或作品明细。',
          'JSON covers the full report. Separate CSVs contain daily totals and visible trial groups. Browser keys and artwork details are excluded.',
        )}
      </p>
      {source === 'demo' && (
        <p>
          <b>{t('当前导出的是模拟数据。', 'These are simulated results.')}</b>
        </p>
      )}
      <div className="pl28-options">
        <button className="primary" onClick={print}>
          <ImageDown />
          {t('预览分析卡', 'Preview report card')}
        </button>
        {urls.map((url, i) => (
          <a
            key={url}
            download={base + ['.json', '.csv', '-ranking-v3.csv'][i]}
            className="outline"
            href={url}
          >
            <Download />
            {
              [
                t('完整报告 JSON', 'Full JSON'),
                t('每日趋势 CSV', 'Daily CSV'),
                t('排序实验 CSV', 'Ranking trial CSV'),
              ][i]
            }
          </a>
        ))}
      </div>
    </Dialog>
  )
}

export default function Pulse({ zh, registered, feed, practice, test, evaluate }: Props) {
  const t = say(zh)
  const local = useRecords()
  const arm = trialArm()
  const sync = useSyncExternalStore(onSync, syncState, () => 'local' as const)
  const online = studyAvailable()
  const [source, choose] = useState<Source>(local?.subject.days.length ? 'mine' : 'demo')
  const [span, period] = useState(90)
  const [modal, open] = useState<'settings' | 'share' | 'clear' | 'data' | 'print'>()
  const [busy, working] = useState(false)
  const [warning, warn] = useState(false)
  const [remote, set] = useState<{ span: number; stats: PulseSummary | null; asOf: string }>()
  const [error, fail] = useState(false)
  const [tick, poll] = useState(0)
  const [feedback, ask] = useState(false)
  const [asOf, date] = useState(() => pulseDate())
  const demo = useMemo(() => (source === 'demo' ? sampleSubjects(asOf) : []), [source, asOf])
  const [saved, showSaved] = useState(false)
  const stats = useMemo(() => {
    if (source === 'group') return remote?.span === span ? remote.stats : null
    return summarize(source === 'demo' ? demo : local ? [local.subject] : [], asOf, span)
  }, [source, demo, asOf, local, span, remote])
  useEffect(() => {
    const update = () => date(pulseDate())
    const timer = setInterval(update, 60000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (source !== 'group' || !online) return
    const run = new AbortController()
    const timer = setTimeout(() => {
      run.abort()
      fail(true)
    }, 12000)
    fail(false)
    set(undefined)
    groupReport(span, run.signal)
      .then((data) => {
        if (!run.signal.aborted) set({ ...data, span })
      })
      .catch(() => {
        if (!run.signal.aborted) fail(true)
      })
      .finally(() => clearTimeout(timer))
    return () => {
      clearTimeout(timer)
      run.abort()
    }
  }, [online, source, span, tick])
  const waitDelete = sync === 'withdraw' || (owesWithdrawal() && !local?.share)
  async function act(which: 'start' | 'pause' | 'local' | 'share' | 'clear') {
    working(true)
    warn(false)
    showSaved(false)
    const ok =
      which === 'start' || which === 'share'
        ? configurePulse(true, which === 'share')
        : await stopStudy(which)
    working(false)
    if (!ok) {
      warn(true)
      return
    }
    choose('mine')
    open(undefined)
    showSaved(true)
    set(undefined)
  }
  const close = () => {
    if (!busy) {
      open(undefined)
      warn(false)
    }
  }
  const settings = () => {
    warn(false)
    open('settings')
  }
  const badge = local?.enabled
    ? local.share
      ? t('线上汇总已开启', 'Sharing enabled')
      : t('仅本机记录', 'Local recording')
    : local
      ? t('已暂停', 'Paused')
      : t('记录未开启', 'Recording off')
  const syncLine =
    sync === 'synced'
      ? t('每日汇总已同步', 'Daily counts synced')
      : sync === 'error'
        ? t('同步失败，记录仍保留在本机。', 'Sync failed. Records remain on this device.')
        : t('正在同步每日汇总…', 'Syncing daily totals…')
  return (
    <main className="wrap pl28">
      <div className="pl28-head">
        <div>
          <h1>{t('推荐表现', 'Recommendation insights')}</h1>
          <p>
            {t(
              '看看哪些推荐被看到、被打开，又有哪些值得收藏。',
              'Follow the path from first view to a saved favorite.',
            )}
          </p>
        </div>
        <button className="outline" onClick={settings}>
          <Settings2 />
          {badge}
        </button>
      </div>
      <div className="pl28-filters">
        <div role="group" className="pl28-sources" aria-label={t('数据来源', 'Source')}>
          {(['mine', 'group', 'demo'] as const).map((s, i) => {
            const Icon = [Monitor, UsersRound, FlaskConical][i]
            return (
              <button
                key={s}
                aria-pressed={s === source}
                onClick={() => {
                  choose(s)
                  showSaved(false)
                }}
              >
                <Icon />
                {[t('本机', 'Mine'), t('线上汇总', 'Group'), t('模拟演示', 'Demo')][i]}
              </button>
            )
          })}
        </div>
        <div className="pl28-days" role="group" aria-label={t('统计时段', 'Window')}>
          {[7, 30, 90].map((n) => (
            <button key={n} aria-pressed={span === n} onClick={() => period(n)}>
              {n}
              {t(' 天', 'd')}
            </button>
          ))}
        </div>
      </div>
      {waitDelete && (
        <div role="status" className="pl28-status">
          {t(
            '撤回待完成。请联网重试，先不要清除浏览器存储。',
            'Withdrawal pending. Reconnect before clearing site storage.',
          )}
          <button disabled={busy} onClick={() => act(local?.enabled ? 'local' : 'pause')}>
            {t('重试撤回', 'Retry withdrawal')}
          </button>
        </div>
      )}
      {local?.share && (
        <div className="pl28-status" role="status">
          {syncLine}
          {sync === 'error' && (
            <button onClick={() => void syncPulse()}>{t('重试同步', 'Retry')}</button>
          )}
        </div>
      )}
      {source === 'demo' && !local?.enabled && (
        <div className="pl28-banner">
          <span>
            <LockKeyhole />
            {t(
              '想看自己的数据？先开启本机记录。',
              'Want your own results? Enable local recording.',
            )}
          </span>
          <button onClick={settings}>{t('设置记录', 'Set up recording')}</button>
        </div>
      )}
      {source === 'mine' && stats && (
        <div className="pl28-banner">
          <span>
            {saved ? <Check /> : <Monitor />}
            {local?.enabled
              ? arm
                ? (arm === 'A'
                    ? t('A 组 · 旧版精选', 'A · Original')
                    : t('B 组 · 多路融合', 'B · Multi-source')) +
                  t(' · 探索度 35%', ' · 35% variety')
                : t('未参加 v3.0 排序实验', 'Not enrolled in the v3.0 ranking trial')
              : t(
                  '记录已暂停，可查看已有数据。',
                  'Recording paused. Past data is still available.',
                )}
          </span>
          <div>
            {local?.enabled && !arm && (
              <button onClick={settings}>{t('了解排序实验', 'About the trial')}</button>
            )}
            {local?.enabled && (
              <button onClick={() => ask(true)}>{t('推荐反馈', 'Feedback')}</button>
            )}
            <button onClick={feed}>{t('去看推荐', 'Open feed')}</button>
          </div>
        </div>
      )}
      {source === 'group' && online && (
        <div className="pl28-banner">
          <span>
            <Globe2 />
            {t('仅统计已同意分享的浏览器。', 'Only browsers that opted into sharing are counted.')}
          </span>
          <div>
            {!local?.share && <button onClick={settings}>{t('参与研究', 'Participate')}</button>}
            <button onClick={() => poll((x) => x + 1)}>
              <RefreshCw />
              {t('刷新', 'Refresh')}
            </button>
          </div>
        </div>
      )}
      {stats ? (
        <PulseDashboard
          {...{ zh, source, stats, span, feed, practice, test, registered }}
          download={() => open('data')}
        />
      ) : (
        <section className="pl28-empty">
          {source === 'group' ? (
            <>
              <UsersRound />
              <h2>
                {!online
                  ? t('线上汇总仅在公开站点提供', 'Group results are available on the public site')
                  : error
                    ? t('暂时无法读取汇总', 'Report unavailable')
                    : !remote
                      ? t('正在读取汇总…', 'Loading…')
                      : t(
                          '本期参与者还不足 5 个浏览器',
                          'Fewer than five participants this period',
                        )}
              </h2>
              <p>
                {!online
                  ? t(
                      '离线版和自托管版只会统计本机操作。',
                      'Offline and self-hosted builds measure this device only.',
                    )
                  : error
                    ? t(
                        '请检查网络后刷新。不会用模拟值填充缺失结果。',
                        'Check your connection and refresh. Missing results stay empty.',
                      )
                    : t(
                        '达到展示门槛后才能查看真实汇总。清除记录或换设备会影响人数统计。',
                        'Group results appear after the minimum is reached. Clearing records or changing devices affects counts.',
                      )}
              </p>
              {!online && (
                <a
                  className="outline"
                  target="_blank"
                  rel="noreferrer"
                  href="https://tastedna-production-2c31cc60.up.railway.app/#pulse"
                >
                  {t('打开官网推荐表现', 'Open recommendation metrics')}
                </a>
              )}
            </>
          ) : (
            <>
              <Monitor />
              <h2>{t('从一次真实浏览开始', 'Start with your own visit')}</h2>
              <p>
                {t(
                  '开启后浏览「为你推荐」，再回来查看作品曝光、打开和收藏的变化。之前的浏览不会补记。',
                  'Enable tracking, browse For you, then return to see impressions, opens and saves. Earlier visits stay uncounted.',
                )}
              </p>
              <button className="primary" onClick={local?.enabled ? feed : settings}>
                {local?.enabled ? t('去看推荐', 'Open feed') : t('设置记录', 'Set up recording')}
              </button>
            </>
          )}
        </section>
      )}
      <div className="pl28-foot">
        <span>
          {t(
            '统计日按北京时间划分，每个浏览器单独计数。',
            'Days use UTC+8. Each browser counts separately.',
          )}
        </span>
        <button onClick={evaluate}>{t('查看算法评测', 'Offline evaluation')}</button>
      </div>

      {modal === 'settings' && (
        <Dialog title={t('行为记录设置', 'Recording settings')} name="pl28-dialog" close={close}>
          <h2>{t('行为记录设置', 'Recording settings')}</h2>
          <p>
            <b>{badge}</b>
          </p>
          <p>
            {t(
              '开启后，按日汇总本浏览器的访问、测评、推荐互动、训练步骤与主动反馈。只保留近 90 天，不保存照片、作品编号或搜索内容。',
              'Track daily visits, quiz steps, feed interactions, training steps and voluntary feedback in this browser for up to 90 days. Photos, artwork IDs and searches are excluded.',
            )}
          </p>
          <p>
            {t(
              '开启记录后可单独参加 v3.0 排序实验。浏览器随机固定到 A 组旧版精选或 B 组多路融合。两组探索度均为 35%，仅统计完整画像、全部领域、未经调整的默认精选。启用反馈学习或探索方案的排序不纳入实验。',
              'With recording on, you can opt into the v3.0 ranking trial. This browser is randomly assigned to A (original) or B (multi-source). Both use 35% variety. Only the untuned, full-profile For you feed across all categories counts. Learned rankings and active exploration plans are excluded.',
            )}
          </p>
          {local?.enabled && (
            <p>
              {t(
                '仅在已同意线上汇总时分享分组和实验计数。退出实验会停止后续计数，保留已有记录。暂停记录会退出实验并撤回线上数据。',
                'Assignment and trial totals are shared only if sharing is enabled. Leaving the trial keeps prior results. Pausing recording leaves the trial and withdraws shared data.',
              )}
            </p>
          )}
          <div className="pl28-options">
            {local?.enabled && (
              <button
                className={arm ? 'outline' : 'primary'}
                disabled={busy}
                onClick={() => {
                  if (!configureRanking(!arm)) {
                    warn(true)
                    return
                  }
                  choose('mine')
                  close()
                  showSaved(true)
                }}
              >
                <FlaskConical />
                {arm
                  ? t('退出排序实验', 'Leave ranking trial')
                  : t('参加排序实验', 'Join ranking trial')}
              </button>
            )}
            {!local?.enabled ? (
              <button
                disabled={busy || waitDelete}
                className="primary"
                onClick={() => act('start')}
              >
                <Monitor />
                {t('仅开启本机记录', 'Enable local only')}
              </button>
            ) : (
              <button className="outline" disabled={busy} onClick={() => act('pause')}>
                <Pause />
                {t('暂停记录', 'Pause recording')}
              </button>
            )}
            {online && !local?.share && !waitDelete && (
              <button className="outline" onClick={() => open('share')}>
                <UsersRound />
                {t('了解线上研究', 'About the group study')}
              </button>
            )}
            {(local?.share || waitDelete) && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => act(local?.enabled ? 'local' : 'pause')}
              >
                {t('撤回线上数据', 'Withdraw shared data')}
              </button>
            )}
            {local && (
              <button className="outline" disabled={busy} onClick={() => open('clear')}>
                <Trash2 />
                {t('清除记录', 'Clear history')}
              </button>
            )}
          </div>
          {(local?.share || waitDelete) && (
            <p>
              {t(
                '暂停或清除时会一并撤回已分享的汇总，需要联网。',
                'Pausing or clearing also withdraws shared totals and requires a connection.',
              )}
            </p>
          )}
          {warning && (
            <p role="alert">
              {t(
                '操作未完成，请检查网络和本机存储后重试。',
                'Check connectivity and browser storage, then retry.',
              )}
            </p>
          )}
        </Dialog>
      )}
      {modal === 'share' && (
        <Dialog title={t('参与线上研究', 'Join the study')} name="pl28-dialog" close={close}>
          <h2>{t('参与线上研究', 'Join the study')}</h2>
          <p>
            {t(
              '同意后会开启行为记录，向本站发送近 90 天及后续的每日汇总、历史分组、已参加的排序实验分组与计数，以及本浏览器随机识别码，用于去重、统计留存和撤回。服务端仅存识别码摘要。',
              'Opting in enables recording and sends up to 90 days of existing and future daily totals, historical assignment, any ranking trial group and counts, and a random browser key to this site. The server keeps only its digest for counting, retention and withdrawal.',
            )}
          </p>
          <p>
            {t(
              '公开报告展示至少 5 个参与浏览器的汇总。只统计近 90 天，每次写入时清理过期数据。请先在此撤回再清理浏览器，否则会丢失撤回凭据。',
              'The public report requires five contributing browsers. Only the last 90 days count. Expired records are purged on writes. Withdraw before deleting browser data to keep access to your removal key.',
            )}
          </p>
          <div className="pl28-options">
            <button disabled={busy} className="primary" onClick={() => act('share')}>
              {t('同意并参与', 'Agree and join')}
            </button>
            <button className="outline" onClick={() => open('settings')}>
              {t('返回设置', 'Back to settings')}
            </button>
          </div>
          {warning && <p role="alert">{t('无法保存参与设置。', 'Could not save settings.')}</p>}
        </Dialog>
      )}
      {modal === 'clear' && (
        <Dialog title={t('清除行为记录', 'Clear activity')} name="pl28-dialog" close={close}>
          <h2>{t('清除行为记录？', 'Clear activity?')}</h2>
          <p>
            {t(
              '将删除本机行为记录和分组，撤回已分享的统计。收藏、测试与作业不受影响。',
              'Removes activity and assignment and withdraws shared totals. Favorites, quizzes and practice stay intact.',
            )}
          </p>
          <div className="pl28-options">
            <button disabled={busy} className="primary" onClick={() => act('clear')}>
              {t('确认清除', 'Confirm removal')}
            </button>
            <button className="outline" onClick={close}>
              {t('取消', 'Cancel')}
            </button>
          </div>
          {warning && (
            <p role="alert">
              {t('清除未完成，请联网后重试。', 'Reconnect and retry to complete removal.')}
            </p>
          )}
        </Dialog>
      )}
      {modal === 'data' && stats && (
        <DataFiles {...{ zh, source, stats, close }} print={() => open('print')} />
      )}
      {modal === 'print' && stats && <PulsePrint {...{ zh, source, stats, close }} />}
      {feedback && <Feedback zh={zh} done={() => ask(false)} />}
    </main>
  )
}
