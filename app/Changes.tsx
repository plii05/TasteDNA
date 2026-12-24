'use client'
import { useState } from 'react'
import {
  ChevronDown,
  GalleryHorizontal,
  Images,
  Layers,
  RefreshCw,
  Save,
  ZoomIn,
} from 'lucide-react'
import {
  compareShifts,
  shiftBounds,
  shiftPair,
  shiftRecords,
  workScore,
  type ShiftMode,
  type ShiftRecord,
} from '../lib/changes'
import type { Entry } from '../lib/archive'
import { axes, category, desc, path, workTitle } from '../lib/gallery'
import { metricNames } from '../lib/tasteReport'
import type { Tools } from './ui'
import './changes.css'

type Props = {
  tools: Tools
  history: Entry[]
  current: Entry | null
  hidden: string[]
  muted: string[]
  canSave: boolean
  save: () => void
  start: () => void
  translate: (id: string) => void
  curate: (ids: string[]) => void
}
type Selection = 'added' | 'retained' | 'prior'

function recordLabel(r: ShiftRecord, zh: boolean) {
  if (r.sample) return r.sample[zh ? 0 : 1]
  if (!r.entry) return ''
  const { kind, at } = r.entry
  if (r.id === 'live') return zh ? '当前偏好' : 'Current profile'
  if (at === null) return zh ? '早期记录 · 日期未知' : 'Undated record'
  const date = new Date(at).toLocaleString(zh ? 'zh-CN' : 'en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  return (
    date +
    ' · ' +
    (r.live
      ? zh
        ? '当前'
        : 'Current'
      : kind === 'test'
        ? zh
          ? '测试'
          : 'Test'
        : zh
          ? '手动'
          : 'Saved')
  )
}
const signed = (n: number) => (n > 0 ? '+' + n : String(n))

export default function Changes(p: Props) {
  const { tools, history, current, hidden, muted, canSave, save, start, translate, curate } = p
  const z = tools.zh,
    t = (cn: string, en: string) => (z ? cn : en)
  const { visible, samples, omitted } = shiftRecords(history, current, hidden, muted)
  const demo = visible.length < 2
  const records = demo ? samples : visible
  const [range, choose] = useState<{ from?: string; to?: string }>({})
  const [requested, mode] = useState<ShiftMode>('profile')
  const [focused, focus] = useState<number>()
  const [tab, filter] = useState<Selection>()
  const [limit, expand] = useState(6)
  const [page, cycle] = useState(0)
  const bounds = shiftBounds(records, range.from, range.to)
  const result = bounds && compareShifts(bounds.a, bounds.b, requested)
  function reset() {
    filter(undefined)
    focus(undefined)
    expand(6)
    cycle(0)
  }
  const title = (
    <div className="cx18-head">
      <div>
        <h1>{t('审美变化', 'Taste shifts')}</h1>
        <div className="cx18-context">
          {demo ? (
            <>
              <strong>{t('示例对比', 'Example comparison')}</strong>
              <span>
                {visible.length
                  ? t(
                      '已有一份可用记录，当前展示图库示例。再存一份即可比较。',
                      'Gallery examples shown. Save a second record for your comparison.',
                    )
                  : t(
                      '以下为图库选集，完成两次测试后可查看自己的变化。',
                      'These are gallery selections. Take two tests to compare your own records.',
                    )}
              </span>
            </>
          ) : (
            <span>
              {t(
                '选择两份记录，比较偏好和选图。',
                'Choose two records to compare tastes and selections.',
              )}
            </span>
          )}
        </div>
      </div>
      <div className="cx18-actions">
        {canSave && current && (
          <button
            className="outline"
            onClick={() => {
              save()
              reset()
              choose({})
            }}
          >
            <Save />
            {t('保存当前偏好', 'Save current profile')}
          </button>
        )}
        <button className={demo ? 'primary' : 'outline'} onClick={start}>
          {visible.length ? t('重新测试', 'Retake test') : t('开始测试', 'Take the test')}
        </button>
      </div>
    </div>
  )
  if (!result || !bounds)
    return (
      <main className="wrap cx18">
        {title}
        <p>
          {t(
            '筛选后没有两组可比较的作品。请调整隐藏和风格筛选，或重新测试。',
            'There are fewer than two visible selections. Adjust your filters or retake the test.',
          )}
        </p>
      </main>
    )
  const { before, after, largest, smallest, rows, shared } = result
  const chosen = rows[focused ?? largest.axis]
  const axis = chosen.axis
  const pair = shiftPair(result, chosen, page)
  const names = metricNames(z)
  const ends = axes(z)[axis]
  const direction = ends[Number(chosen.delta > 0)]
  const count = Math.abs(chosen.delta)
  const groupLabels: Record<Selection, string> = {
    added: t('仅后组', 'Second only'),
    retained: t('两组共有', 'In both'),
    prior: t('仅前组', 'First only'),
  }
  const keys = Object.keys(groupLabels) as Selection[]
  const group = tab && result[tab].length ? tab : keys.find((k) => result[k].length)!
  const pool = result[group]
  const pairList = [...new Set(pair)]
  const resetMode = (key: ShiftMode) => {
    reset()
    focus(axis)
    mode(key)
  }
  const alternateMode = result.mode === 'matched' ? 'picks' : 'matched'
  const alternate =
    shared.length && (result.mode === 'picks' || result.mode === 'matched')
      ? compareShifts(bounds.a, bounds.b, alternateMode)?.rows[axis]
      : undefined
  const labelA = t('前组', 'First'),
    labelB = t('后组', 'Second')
  const pickLabels = records.map((r) => recordLabel(r, z))
  const maxPairs = Math.max(
    result.prior.length || before.length,
    result.added.length || after.length,
  )
  const movement =
    chosen.delta === 0
      ? t('两组分数相同', 'Matching scores')
      : t(
          '向「' + direction + '」移动 ' + count + ' 点',
          count + ' ' + (count === 1 ? 'point' : 'points') + ' toward ' + direction.toLowerCase(),
        )
  const scopes = (r: ShiftRecord) =>
    r.entry
      ? r.entry.cats.length === 8
        ? t('全部领域', 'All categories')
        : r.entry.cats.map((c) => category(c, z)).join(' · ')
      : ''
  const selectedNote =
    result.mode === 'profile'
      ? t(
          '画像分数结合测试与反馈，隐藏选图不会重算旧分数。',
          'Profile scores include test answers and feedback. Filtering works keeps past scores intact.',
        )
      : result.mode === 'matched'
        ? t(
            '只比较两组都有的领域。先算各领域平均值，再给每个领域相同权重。',
            'Each shared category has equal weight, regardless of its number of works.',
          )
        : t(
            '按当前范围内可见作品的视觉特征取平均，每张图权重相同。',
            'Each visible work in this view counts equally toward the average.',
          )
  return (
    <main className="wrap cx18">
      {title}
      <div className="cx18-spread">
        <section className="cx18-examples" aria-label={t('对照作品', 'Visual comparison')}>
          <div className="cx18-duo">
            {pair.map((work, side) => {
              const value = side ? bounds.end : bounds.start
              const mark = side ? labelB : labelA
              const list = side ? after : before
              return (
                <div key={side} className="cx18-print">
                  <label className="cx18-select">
                    <span className={side ? 'cx18-filled' : 'cx18-outline'} aria-hidden />
                    {mark}
                    <select
                      aria-label={t('选择' + mark, 'Choose ' + mark.toLowerCase() + ' selection')}
                      value={records[value].id}
                      onChange={(e) => {
                        const idx = records.findIndex((r) => r.id === e.target.value)
                        const i = side ? (idx <= bounds.start ? 0 : bounds.start) : idx
                        const j = side ? idx : idx >= bounds.end ? records.length - 1 : bounds.end
                        choose({ from: records[i].id, to: records[j].id })
                        reset()
                      }}
                    >
                      {records.map((r, i) => (
                        <option
                          key={r.id}
                          value={r.id}
                          disabled={side ? i === 0 : i === records.length - 1}
                        >
                          {pickLabels[i]}
                          {pickLabels.filter((x) => x === pickLabels[i]).length > 1
                            ? ' · ' + (1 + i)
                            : ''}
                        </option>
                      ))}
                    </select>
                    <ChevronDown aria-hidden />
                  </label>
                  <button
                    className="cx18-image"
                    onClick={() => tools.open(work, list)}
                    aria-label={t('查看', 'Open') + ' · ' + desc(work, z)}
                  >
                    <img
                      src={path(work)}
                      alt={desc(work, z)}
                      style={{ objectPosition: work.cat === 'fashion' ? '50% 20%' : 'center' }}
                    />
                    <span>
                      <ZoomIn />
                    </span>
                  </button>
                  <div className="cx18-swatches" aria-hidden>
                    {work.palette.map((hex, i) => (
                      <i key={i} style={{ backgroundColor: hex }} />
                    ))}
                  </div>
                  <div className="cx18-title" title={workTitle(work, z)}>
                    {workTitle(work, z)}
                  </div>
                  <p>
                    {names[axis]} {workScore(work, axis)} ·{' '}
                    {result.retained.includes(work)
                      ? groupLabels.retained
                      : side
                        ? groupLabels.added
                        : groupLabels.prior}
                  </p>
                </div>
              )
            })}
          </div>
          <div className="cx18-next">
            {maxPairs > 1 && (
              <button className="textBtn" onClick={() => cycle((page + 1) % maxPairs)}>
                <RefreshCw />
                {t('换一对', 'Next pair')}
              </button>
            )}
            <button
              className="textBtn"
              title={t('以后组作品为参考', 'Use the second work as a reference')}
              onClick={() => translate(pair[1].id)}
            >
              <Layers />
              {t('风格迁移', 'Style transfer')}
            </button>
            {pairList.length > 1 && (
              <button className="textBtn" onClick={() => curate(pairList.map((a) => a.id))}>
                <Images />
                {t('智能策展', 'Smart curation')}
              </button>
            )}
          </div>
        </section>
        <section className="cx18-analysis">
          <div className="cx18-basis">
            <label className="cx18-select">
              <select
                aria-label={t('比较方式', 'Comparison basis')}
                value={result.mode}
                onChange={(e) => resetMode(e.target.value as ShiftMode)}
              >
                {!demo && <option value="profile">{t('画像分数', 'Profile scores')}</option>}
                <option value="picks">{t('全部选图', 'All selections')}</option>
                {shared.length > 0 && (
                  <option value="matched">
                    {t('共同领域等权', 'Shared categories, balanced')}
                  </option>
                )}
                {shared.map((c) => (
                  <option key={c} value={c}>
                    {category(c, z)}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden />
            </label>
            <span>
              {labelA} {before.length} · {labelB} {after.length}
            </span>
          </div>
          <div className="cx18-summary" aria-live="polite">
            <h2>{movement}</h2>
            <p>
              {names[axis]} · {ends[0]} {0} &nbsp; {ends[1]} {100}
            </p>
          </div>
          <div className="cx18-hdr" aria-hidden>
            <span>{t('选择维度', 'Choose an axis')}</span>
            <span />
            <span>{labelA}</span>
            <span>{labelB}</span>
            <span>{t('变化', 'Shift')}</span>
          </div>
          {rows.map((row) => {
            const same = row.from === row.to
            return (
              <button
                key={row.axis}
                className="cx18-row"
                aria-pressed={row.axis === axis}
                aria-label={[
                  names[row.axis],
                  labelA + ' ' + row.from,
                  labelB + ' ' + row.to,
                  t('变化 ', 'Shift ') + signed(row.delta),
                ].join(' · ')}
                onClick={() => {
                  focus(row.axis)
                  cycle(0)
                }}
              >
                <span>{names[row.axis]}</span>
                <span className="cx18-rail" aria-hidden>
                  <i
                    style={{
                      left: Math.min(row.from, row.to) + '%',
                      width: Math.abs(row.delta) + '%',
                    }}
                  />
                  <b className="cx18-outline" style={{ left: row.from + '%' }} />
                  <b
                    className="cx18-filled"
                    style={{ left: row.to + '%', transform: same ? 'scale(.55)' : '' }}
                  />
                </span>
                <span>{row.from}</span>
                <span>{row.to}</span>
                <strong>{signed(row.delta)}</strong>
              </button>
            )
          })}
          <div className="cx18-stable">
            <button
              onClick={() => {
                focus(smallest.axis)
                cycle(0)
              }}
            >
              {t('变化最小', 'Smallest shift')} · {names[smallest.axis]} {signed(smallest.delta)}
            </button>
            {alternate && (
              <button onClick={() => resetMode(alternateMode)}>
                {alternateMode === 'picks'
                  ? t('全部选图', 'All picks')
                  : t('共同领域等权', 'Balanced by category')}{' '}
                · {names[axis]} {signed(alternate.delta)}
              </button>
            )}
          </div>
        </section>
      </div>
      <div className="cx18-method">
        <p>
          {selectedNote}{' '}
          {t(
            '图下注明单张作品的分数，切换维度可更换对照作品。',
            'Each caption gives the individual work’s score. Choose an axis to see examples.',
          )}
        </p>
        {result.scopeChanged && (
          <p>
            <strong>
              {t(
                '测试领域有变化，选题也会影响分数。',
                'Test categories differ, which can affect scores.',
              )}
            </strong>{' '}
            {labelA} · {scopes(bounds.a)}　{labelB} · {scopes(bounds.b)}
          </p>
        )}
        {result.filtered && (
          <p>{t('已略过隐藏或屏蔽的作品。', 'Hidden and muted works are excluded.')}</p>
        )}
        {omitted > 0 && (
          <p>
            {t(
              '已跳过 ' + omitted + ' 份没有可见作品的记录。',
              'Skipped records with no visible works · ' + omitted,
            )}
          </p>
        )}
        {!shared.length && (
          <p>
            {t(
              '两组没有共同领域，无法按同一领域比较。',
              'The groups have no categories in common.',
            )}
          </p>
        )}
      </div>
      <section className="cx18-evidence">
        <div className="cx18-groups">
          <h2>{t('选图对照', 'Selection details')}</h2>
          <div>
            {keys.map((k) => (
              <button
                key={k}
                disabled={!result[k].length}
                aria-pressed={group === k}
                onClick={() => {
                  filter(k)
                  expand(6)
                }}
              >
                {groupLabels[k]} <strong>{result[k].length}</strong>
              </button>
            ))}
          </div>
        </div>
        <div className="cx18-gallery">
          {pool.slice(0, limit).map((work) => (
            <button key={work.id} onClick={() => tools.open(work, pool)}>
              <img src={path(work)} alt={desc(work, z)} loading="lazy" />
              <span>{workTitle(work, z)}</span>
              <small>
                {names[axis]} {workScore(work, axis)}
              </small>
            </button>
          ))}
        </div>
        <div className="cx18-actions">
          {pool.length > limit && (
            <button className="outline" onClick={() => expand(limit + 12)}>
              {t('查看更多', 'Show more')}
            </button>
          )}
          {tools.immerse && (
            <button
              className="outline"
              onClick={() => tools.immerse?.(pool, pool[0], groupLabels[group])}
            >
              <GalleryHorizontal />
              {t('沉浸看展', 'Immersive view')}
            </button>
          )}
          <button className="primary" onClick={() => curate(pool.slice(0, 6).map((a) => a.id))}>
            <Images />
            {pool.length > 6
              ? t('用前 6 张策展', 'Curate first six')
              : t('用这组策展', 'Curate selection')}
          </button>
        </div>
      </section>
    </main>
  )
}
