'use client'
import { useEffect, useState, useRef } from 'react'
import type { Art } from '../lib/engine'
import { category, desc, path, workTitle, attribution } from '../lib/gallery'
import {
  nextBatch,
  record,
  report,
  roundLimit,
  schedule,
  reward,
  type Act,
  type Round,
} from '../lib/sessionRank'
import { Dialog, type Tools } from './ui'
import { observePulseGrid } from './usePulseGrid'
import './sessions.css'

const percent = (x: number | null) => (x === null ? '—' : (x * 100).toFixed(1) + '%')
type Stats = ReturnType<typeof report>
function download(stats: Stats) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(stats, null, 2)], { type: 'application/json' }),
  )
  link.download = 'TasteDNA-session.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
export function SessionReport({ stats, zh }: { stats: Stats; zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const s = stats.total
  return (
    <section className="session-data">
      <header>
        <h2>{t('本次表现', 'Session results')}</h2>
        <button onClick={() => download(stats)}>
          {t('导出汇总 JSON', 'Export totals · JSON')}
        </button>
      </header>
      <div className="session-kpis">
        {[
          [t('有效曝光', 'Views'), s.views],
          [t('打开率', 'Open rate'), percent(s.openRate)],
          [t('收藏率', 'Save rate'), percent(s.saveRate)],
          [t('少看率', 'Negative rate'), percent(s.negativeRate)],
        ].map(([name, value]) => (
          <div key={name}>
            <small>{name}</small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <p>
        {t('候选覆盖', 'Coverage')} {percent(stats.coverage)} · {t('领域', 'Categories')}{' '}
        {s.categories}/8 · {t('画面差异', 'Visual diversity')} {s.diversity?.toFixed(3) ?? '—'} ·{' '}
        {t('打开作品中有收藏的比例', 'Also saved among opened')} {percent(s.openAndSaveRate)}
      </p>
      <div
        className="session-table"
        tabIndex={0}
        role="region"
        aria-label={t('分组和每轮数据', 'Arm and batch results')}
      >
        <table>
          <thead>
            <tr>
              {(zh
                ? ['轮次', '曝光', '打开', '收藏', '多看', '跳过', '少看', '打开率', '收藏率']
                : ['Batch', 'Views', 'Opens', 'Saves', 'More', 'Skip', 'Less', 'Open %', 'Save %']
              ).map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              [t('A · 原序', 'A · Base'), stats.A],
              [t('B · 自适应', 'B · Adaptive'), stats.B],
              ...stats.batches.map(
                (r) =>
                  [
                    r.number + ' · ' + (r.arm === 'warmup' ? t('预热', 'Warm-up') : r.arm),
                    r,
                  ] as const,
              ),
            ].map(([label, n]) => {
              const row = n as Stats['total']
              return (
                <tr key={String(label)}>
                  <th scope="row">{String(label)}</th>
                  {[
                    row.views,
                    row.opens,
                    row.saves,
                    row.positives,
                    row.skips,
                    row.negatives,
                    percent(row.openRate),
                    percent(row.saveRate),
                  ].map((n, i) => (
                    <td key={i}>{n}</td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <small>
        {t(
          '图片至少一半可见满 1 秒或主动操作计 1 次曝光。打开和收藏各计一次，取消收藏会扣除。画面差异为已曝光作品间八维特征的平均距离。预热仅计入总数。',
          'Views count once after a second at 50% visibility or an action. Opens and net saves count once. Diversity is mean pairwise distance over eight traits. Warm-up only affects totals.',
        )}
      </small>
      <details className="session-replay">
        <summary>
          {t('同批作品回放', 'Replay the same works')} · NDCG · {stats.replay.compared}{' '}
          {t('轮', 'batches')}
        </summary>
        <p>
          {t('原序', 'Base')} {stats.replay.base?.toFixed(3) ?? '—'}　{t('自适应', 'Adaptive')}{' '}
          {stats.replay.adaptive?.toFixed(3) ?? '—'}
        </p>
        <small>
          {t(
            '只比较 B 轮已看作品在两种顺序中的位置。多看或未标记跳过、少看的收藏计 1 分，其他计 0 分。只含两类分值都出现的轮次，越靠前得分越高。',
            'Compare only viewed works in B batches. More or saves without Skip/Less score 1, others 0. Only batches with both scores count. Earlier positives earn more credit.',
          )}
        </small>
      </details>
      <small>
        {t(
          '单人交替体验，作品会随轮次变化。两组数据仅供观察，无法证明哪种算法更好。',
          'One person, changing candidates. Descriptive results only, not evidence of a treatment effect.',
        )}
      </small>
    </section>
  )
}

type Props = { pool: Art[]; tools: Tools; exit: () => void }
export default function SessionLab({ pool, tools, exit }: Props) {
  const { zh } = tools
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [order] = useState(() => schedule())
  const [rounds, setRounds] = useState<Round[]>(() => [nextBatch(pool, [], order[0])])
  const [detail, show] = useState<Art>()
  const [finished, finish] = useState(false)
  const grid = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const index = rounds.length - 1,
    current = rounds[index]
  const stats = report(rounds, pool.length)
  function event(id: string, act: Act) {
    setRounds((old) => {
      if (old.length !== index + 1) return old
      const changed = record(old[index], id, act)
      return changed === old[index] ? old : [...old.slice(0, index), changed]
    })
  }
  useEffect(() => {
    if (!grid.current || finished) return
    return observePulseGrid(grid.current, (id) => event(id, 'view'))
  }, [index, finished])
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'start' })
  }, [index, finished])
  const canNext =
    rounds.length < roundLimit && rounds.reduce((n, r) => n + r.picks.length, 0) < pool.length
  function advance() {
    if (!canNext) {
      finish(true)
      return
    }
    const next = nextBatch(pool, rounds, order[index + 1])
    if (!next.picks.length) finish(true)
    else setRounds([...rounds, next])
  }
  const name =
    current.arm === 'warmup'
      ? t('预热', 'Warm-up')
      : current.arm === 'A'
        ? t('A · 原序', 'A · Base')
        : t('B · 自适应', 'B · Adaptive')
  const active =
    current.arm === 'B' && rounds.slice(0, index).some((r) => r.picks.some((p) => reward(p)))
  const save = (a: Art) => {
    const saved = tools.saved.includes(a.id)
    return (
      <button
        aria-pressed={saved}
        onClick={() => {
          if (!saved) tools.toggle(a, () => event(a.id, 'save'))
          else tools.toggle(a, undefined, () => event(a.id, 'unsave'))
        }}
      >
        {saved ? t('已收藏', 'Saved') : t('收藏', 'Save')}
      </button>
    )
  }
  return (
    <main className="wrap inner">
      <section className="td43">
        <header>
          <h1 tabIndex={-1} ref={heading}>
            {t('即时推荐实验', 'Live recommendations')}
          </h1>
          <button onClick={exit}>{t('退出并清空实验', 'Exit and clear session')}</button>
        </header>
        {!finished && (
          <>
            <h2 aria-live="polite">
              {String(index + 1).padStart(2, '0')} / 0{roundLimit}　{name}
            </h2>
            <p>
              {active
                ? t(
                    '结合本次反馈，优先呈现合意作品，也保留探索空间。',
                    'Feedback changes this batch, with room for discovery.',
                  )
                : t(
                    '按开始时的本机推荐顺序出图，跳过往轮作品。',
                    'Using the starting local order, excluding previous batches.',
                  )}
            </p>
            <p>
              {t(
                '选择后可再次点击撤销，翻到下一轮才更新排序。离开页面会清空实验，收藏会保留。',
                'Click again to undo. Ranking updates between batches. Leaving clears this session but keeps saves.',
              )}
            </p>
            <div className="session-grid" ref={grid} key={index}>
              {current.picks.map((row, i) => {
                const a = row.art,
                  title = workTitle(a, zh)
                return (
                  <article key={a.id} data-pulse-id={a.id} aria-label={title}>
                    <button
                      className="session-photo"
                      onClick={() => {
                        event(a.id, 'open')
                        show(a)
                      }}
                    >
                      <img src={path(a)} alt={desc(a, zh)} />
                      <span>0{i + 1}</span>
                    </button>
                    <strong>{title}</strong>
                    <small>
                      {category(a.cat, zh)} · {t('候选原位', 'Base position')} #{row.before}
                    </small>
                    <div role="group" aria-label={title} className="session-controls">
                      {(['more', 'skip', 'less'] as const).map((action, k) => (
                        <button
                          key={action}
                          aria-pressed={row.response === action}
                          onClick={() => event(a.id, action)}
                        >
                          {(zh ? ['多看', '跳过', '少看'] : ['More', 'Skip', 'Less'])[k]}
                        </button>
                      ))}
                      {save(a)}
                    </div>
                    {active && (
                      <details>
                        <summary>{t('排序依据', 'Score details')}</summary>
                        <small>
                          {t('反馈预测', 'Predicted reward')} {row.prediction.toFixed(2)} ·{' '}
                          {t('探索加分', 'Exploration')} +{row.exploration.toFixed(2)} ·{' '}
                          {t('相似扣分', 'Repetition')} −{row.penalty.toFixed(2)}
                        </small>
                      </details>
                    )}
                  </article>
                )
              })}
            </div>
            <div className="session-actions">
              <button
                className="session-start"
                disabled={!current.picks.some((p) => p.seen)}
                onClick={advance}
              >
                {canNext ? t('下一轮', 'Next batch') : t('完成并查看汇总', 'Finish and review')}
              </button>
              {canNext && (
                <button onClick={() => finish(true)}>{t('提前结束', 'End early')}</button>
              )}
              <small aria-live="polite">
                {t('本轮已看', 'Viewed')} {current.picks.filter((p) => p.seen).length} /{' '}
                {current.picks.length}
              </small>
            </div>
          </>
        )}
        <SessionReport stats={stats} zh={zh} />
        {detail && (
          <Dialog title={workTitle(detail, zh)} name="session-dialog" close={() => show(undefined)}>
            <img src={path(detail)} alt={desc(detail, zh)} />
            <strong>{workTitle(detail, zh)}</strong>
            <small>{attribution(detail)}</small>
            {save(detail)}
          </Dialog>
        )}
      </section>
    </main>
  )
}
