'use client'

import { useEffect, useRef, useState } from 'react'
import { ChartNoAxesColumn, RefreshCw } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import './activityReport.css'

type Props = { zh: boolean; owner: string; revision: number }
type Rank = { rank: number; returned: number; opened: number; saved: number }
type Counts = {
  revision: number | null
  recorded: number
  nonempty: number
  opened_lists: number
  saved_lists: number
  ranks: Rank[]
}

const rate = (n: number, total: number) => Math.round((n / total) * 1000) / 10 + '%'

/** Never retain a previous account's metrics after a login or version switch. */
export default function ActivityReport(props: Props) {
  return <AccountActivity key={props.owner + '/' + props.revision} {...props} />
}

function AccountActivity({ zh, owner, revision }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [all, chooseAll] = useState(true)
  const [report, setReport] = useState<Counts>()
  const [error, fail] = useState<number>()
  const [busy, loading] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function load() {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    setReport(undefined)
    fail(undefined)
    loading(true)
    try {
      const value = await api<Counts>('/activity' + (all ? '' : '?revision=' + revision), {
        signal,
        headers: { 'X-Profile-Owner': owner },
      })
      if (value?.revision !== (all ? null : revision)) throw new Error('Unexpected scope')
      if (!signal.aborted) setReport(value)
    } catch (e) {
      if (!signal.aborted) fail(e instanceof ApiError ? e.status : 0)
    } finally {
      if (!signal.aborted) loading(false)
    }
  }

  const title = t('我的推荐互动', 'My recommendation activity')
  return (
    <section className="personal-activity" aria-label={title} aria-busy={busy}>
      <h2>{title}</h2>
      <p>
        {t(
          '仅统计此账号主动记录的最近 100 份推荐列表，每份只看前 10 位。查看统计不会开启记录。',
          'Uses only the first ten positions of up to 100 recent lists you opted to log. Viewing this report does not enable logging.',
        )}
      </p>
      <div className="pa-choices">
        <span className="select">
          <select
            value={all ? 'all' : 'current'}
            aria-label={t('互动统计范围', 'Activity scope')}
            disabled={busy}
            onChange={(e) => {
              chooseAll(e.target.value === 'all')
              setReport(undefined)
              fail(undefined)
            }}
          >
            <option value="all">{t('全部已记录版本', 'All logged versions')}</option>
            <option value="current">{t('上次同步 · 版本 ', 'Last sync · v') + revision}</option>
          </select>
        </span>
        <button type="button" className="outline" disabled={busy} onClick={load}>
          {report ? <RefreshCw aria-hidden /> : <ChartNoAxesColumn aria-hidden />}
          {busy
            ? t('读取中', 'Loading')
            : report
              ? t('刷新统计', 'Refresh')
              : t('查看统计', 'Load activity')}
        </button>
      </div>
      {error !== undefined && (
        <p role="alert">
          {error === 401 || error === 403
            ? t(
                '登录状态已变化，请在「账号与同步」重新核对此账号。',
                'Your session has changed. Check Account & sync before trying again.',
              )
            : error === 409
              ? t(
                  '服务端的版本已变化。请重新同步，或改查全部已记录版本。',
                  'The server version has changed. Sync again or choose all logged versions.',
                )
              : error === 404
                ? t('此服务端未开启互动统计。', 'Activity reporting is unavailable on this server.')
                : t(
                    '暂时无法读取互动统计，请稍后重试。',
                    'Could not load activity. Try again later.',
                  )}
        </p>
      )}
      {report && !report.recorded && (
        <p role="status">
          {t(
            '这个范围内没有记录。同步档案后，可在「为你推荐」的「精选」中勾选记录本次推荐。',
            'No lists recorded in this scope. After syncing, you can opt in from the default For you feed.',
          )}
        </p>
      )}
      {report && report.recorded > 0 && (
        <>
          <p role="status">
            {t(
              '已记录 ' +
                report.recorded +
                ' 份，排除 ' +
                (report.recorded - report.nonempty) +
                ' 份空列表。',
              report.recorded +
                ' lists logged, excluding ' +
                (report.recorded - report.nonempty) +
                ' empty lists.',
            )}
          </p>
          {report.nonempty > 0 && (
            <>
              <dl className="pa-totals">
                {[
                  [t('至少打开一张的列表', 'Lists with an open'), report.opened_lists],
                  [t('至少收藏一张的列表', 'Lists with a save'), report.saved_lists],
                ].map(([label, n]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      {rate(Number(n), report.nonempty)}{' '}
                      <small>
                        {n} / {report.nonempty}
                      </small>
                    </dd>
                  </div>
                ))}
              </dl>
              <table aria-label={t('前十位的互动分布', 'Activity by top-ten position')}>
                <thead>
                  <tr>
                    <th scope="col">{t('名次', 'Rank')}</th>
                    <th scope="col">{t('有该位的列表', 'Returned')}</th>
                    <th scope="col">{t('打开', 'Opened')}</th>
                    <th scope="col">{t('收藏', 'Saved')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.ranks.map(({ rank, returned, opened, saved }) => (
                    <tr key={rank}>
                      <th scope="row">{rank}</th>
                      <td>{returned}</td>
                      {[opened, saved].map((n, i) => (
                        <td key={i}>
                          <div className="pa-count">
                            <span aria-hidden>
                              <i style={{ width: rate(n, returned) }} />
                            </span>
                            {n}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                {t(
                  '按服务端返回的原始名次统计，色条表示该位有操作的列表占比。同一列表内对同一张图的打开和收藏各计一次，可直接收藏。',
                  'Ranks follow the original server order. Bars show the share of lists containing that position with each action. Opens and saves count separately, once per photo per list. A save can happen without an open.',
                )}
              </p>
              <p>
                {t(
                  '返回列表并不代表你看过每张图。没有操作的图片也可能未被看到，无法据此推断喜好。',
                  'Lists can contain photos you never saw. Missing actions do not indicate dislike.',
                )}
              </p>
            </>
          )}
        </>
      )}
    </section>
  )
}
