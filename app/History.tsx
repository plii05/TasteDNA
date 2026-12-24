'use client'
import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookmarkPlus, RotateCcw, Trash2, Check } from 'lucide-react'
import { historyLimit, differences, type Entry } from '../lib/archive'
import { byId, axes, style, categories, category, desc, path } from '../lib/gallery'
import { match } from '../lib/engine'
import { boardColors } from '../lib/poster'
import { type Tools, Dialog, Palette } from './ui'
import YearInColor from './YearInColor'
import './history.css'
import TasteTrend from './TasteTrend'
import { sameLocalDate, tasteTrend } from '../lib/tasteTrend'

type Props = {
  tools: Tools
  history: Entry[]
  canSave: boolean
  hasProfile: boolean
  save: () => void
  remove: (index: number) => void
  retake: () => void
  resume: boolean
  onBack: () => void
  explore: () => void
}

const labelNo = (i: number) => String(i + 1).padStart(2, '0')
function when(entry: Entry, z: boolean) {
  if (entry.at === null) return z ? '旧版档案 · 日期未知' : 'Earlier profile · Date unknown'
  return new Date(entry.at).toLocaleString(z ? 'zh-CN' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}
function RecordView({
  entry,
  index,
  tools,
  remove,
}: {
  entry: Entry
  index: number
  tools: Tools
  remove: () => void
}) {
  const z = tools.zh
  const t = (cn: string, en: string) => (z ? cn : en)
  const works = entry.ids.map((id) => byId[id]).filter(Boolean)
  // Sort thumbnails separately. The palette uses the original profile order for ties.
  const shots = works.slice().sort((a, b) => match(b, entry.target) - match(a, entry.target))
  const [name, cn] = style(entry.target)
  const kind =
    entry.kind === 'manual'
      ? t('手动保存', 'Saved')
      : entry.kind === 'previous'
        ? t('旧版', 'Previous')
        : t('测试', 'Test')
  const scope =
    entry.cats.length === categories.length
      ? t('综合', 'All categories')
      : entry.cats.map((c) => category(c, z)).join(' / ')
  return (
    <article className="ht-record">
      <div className="ht-date">
        <span>
          {labelNo(index)}　{when(entry, z)}
        </span>
        <button
          className="icon"
          onClick={remove}
          aria-label={t('删除第 ' + (index + 1) + ' 条记录', 'Delete record ' + (index + 1))}
        >
          <Trash2 />
        </button>
      </div>
      <div className={'ht-shots ht-n' + Math.min(3, works.length)}>
        {shots.slice(0, 3).map((a) => (
          <button key={a.id} onClick={() => tools.open(a)}>
            <img src={path(a)} alt={desc(a, z)} />
          </button>
        ))}
      </div>
      <h3>{name}</h3>
      <p>
        {z ? cn + ' · ' : ''}
        {scope} · {kind} ·{' '}
        {t('有效选择 ' + entry.effective + ' 组', entry.effective + ' responses')}
      </p>
      <Palette zh={z} colors={boardColors(works)} />
    </article>
  )
}

export default function History(props: Props) {
  if (props.history.length) return <RecordedHistory {...props} />
  return (
    <main className="wrap inner ht">
      <h1>{props.tools.zh ? '审美轨迹' : 'Taste history'}</h1>
      <p className="note">
        {props.tools.zh
          ? '还没有记录。完成测试后就能回顾偏好变化。'
          : 'Complete a test to start your history.'}
      </p>
      <button className="primary" onClick={props.retake}>
        {props.tools.zh ? '开始测试' : 'Take the test'}
      </button>
    </main>
  )
}

function RecordedHistory({
  tools,
  history,
  canSave,
  hasProfile,
  save,
  remove,
  retake,
  resume,
  onBack,
  explore,
}: Props) {
  const z = tools.zh
  const t = (cn: string, en: string) => (z ? cn : en)
  const last = history.length - 1
  const [mode, showMode] = useState<'compare' | 'trend' | 'annual'>(() =>
    tasteTrend(history).days.length > 1 ? 'trend' : 'compare',
  )
  const firstPicker = useRef<HTMLSelectElement>(null)
  const [range, setRange] = useState<[number, number] | null>(null)
  const [chosen, setAxis] = useState<number | null>(null)
  const [deleting, ask] = useState<number | null>(null)
  const [first, second] = range ?? [Math.max(0, last - 1), last]
  const a = history[first],
    b = history[second]
  const rows = differences(a, b)
  const labels = axes(z)
  const biggest = rows[0]
  const toward = labels[biggest.index][Number(biggest.delta > 0)]
  const step = Math.abs(biggest.delta)
  const axis = chosen ?? biggest.index
  const changes = history.map((entry, i) => ({
    x: (i / Math.max(1, last)) * 100,
    y: Math.round(entry.target[axis] * 100),
  }))
  const baseline = last > 0
  const select = (i: number, early: boolean) => {
    setRange(early ? [i, Math.max(i + 1, second)] : [Math.min(first, i - 1), i])
    setAxis(null)
  }
  function picker(early: boolean) {
    const title = early ? t('较早记录', 'Earlier') : t('较新记录', 'Later')
    return (
      <label>
        <span>{title}</span>
        <span className="select">
          <select
            ref={early ? firstPicker : undefined}
            aria-label={title}
            value={early ? first : second}
            onChange={(e) => select(Number(e.target.value), early)}
          >
            {history.map((entry, i) => (
              <option key={i} value={i} disabled={early ? i === last : !i}>
                {labelNo(i)} · {entry.at === null ? t('日期未知', 'Date unknown') : when(entry, z)}
              </option>
            ))}
          </select>
        </span>
      </label>
    )
  }
  const compare = (
    <div className="ht-compare">
      <h2>{t('偏好变化', 'What shifted')}</h2>
      <p aria-live="polite">
        {!step
          ? t('两次记录的八项偏好在取整后相同。', 'The two records have the same rounded scores.')
          : t(
              '变化最大的是「' +
                labels[biggest.index].join(' / ') +
                '」，向「' +
                toward +
                '」移动了 ' +
                step +
                ' 点。',
              'The biggest change was ' + step + ' points toward ' + toward.toLowerCase() + '.',
            )}
      </p>
      <div className="ht-key">
        <span>
          {t('记录 ', 'Record ')}
          {labelNo(first)}
        </span>
        <span>
          {t('记录 ', 'Record ')}
          {labelNo(second)}
        </span>
      </div>
      <div className="ht-rows">
        {[...rows]
          .sort((l, r) => l.index - r.index)
          .map(({ index: i, start, end }) => (
            <button
              key={i}
              className="ht-line"
              aria-pressed={axis === i}
              onClick={() => setAxis(i)}
              aria-label={labels[i].join(' / ') + ' · ' + start + ' → ' + end}
            >
              <span>{labels[i][0]}</span>
              <span className="ht-track">
                <i
                  style={{ left: Math.min(start, end) + '%', width: Math.abs(end - start) + '%' }}
                />
                <b style={{ left: start + '%' }} />
                <b style={{ left: end + '%' }} />
              </span>
              <span>{labels[i][1]}</span>
              <small>
                {start} → {end}
              </small>
            </button>
          ))}
      </div>
      <p className="note">
        {t(
          '分数越高，越靠近右侧的描述。选图、收藏和隐藏都会影响结果。旧版分数可能基于不同的图库。',
          'Higher scores lean toward the right label. Choices, saves and hidden works affect these scores. Earlier scores may use a different gallery.',
        )}
      </p>
      {sameLocalDate(a, b) && (
        <p className="note">
          {t(
            '这两条记录来自同一天，可用来查看当天的调整。',
            'Both records are from the same day. These changes reflect that day’s edits.',
          )}
        </p>
      )}
      {(a.at === null || b.at === null) && (
        <p className="note">
          {t(
            '有记录缺少日期，无法判断时间间隔。',
            'A missing date prevents measuring elapsed time.',
          )}
        </p>
      )}
      {[...a.cats].sort().join() !== [...b.cats].sort().join() && (
        <p className="note">
          {t(
            '这两次测试的领域不同，建议在相同领域复测。',
            'These tests cover different categories. Try the same scope next time.',
          )}
        </p>
      )}
    </div>
  )
  return (
    <main className="wrap inner ht">
      <button className="textBtn ht-back" onClick={onBack}>
        <ArrowLeft />
        {t('我的 DNA', 'My DNA')}
      </button>
      <div className="between intro">
        <h1>{t('审美轨迹', 'Taste history')}</h1>
        <div className="actions">
          <button className="outline" onClick={retake}>
            <RotateCcw />
            {resume ? t('继续测试', 'Resume test') : t('重新测试', 'Retake test')}
          </button>
          {hasProfile && (
            <button
              className="primary"
              disabled={!canSave}
              onClick={() => {
                save()
                setRange(null)
                setAxis(null)
              }}
            >
              {canSave ? <BookmarkPlus /> : <Check />}
              {canSave
                ? t('保存当前偏好', 'Save current taste')
                : t('已记录当前偏好', 'Up to date')}
            </button>
          )}
        </div>
      </div>
      <p className="note ht-help">
        {t(
          '完成测试后自动记录。收藏或隐藏作品后，可以手动保存变化。最近 ' +
            historyLimit +
            ' 条记录可供回顾。',
          'Tests are saved automatically. After saving or hiding images, you can capture a new snapshot. The latest ' +
            historyLimit +
            ' records are available for review.',
        )}
      </p>
      <div className="switch ht-mode" role="group" aria-label={t('轨迹视图', 'History view')}>
        {(
          [
            ['compare', t('记录对比', 'Compare')],
            ['trend', t('变化分析', 'Trends')],
            ['annual', t('年度回顾', 'Year in color')],
          ] as const
        ).map(([kind, label]) => (
          <button
            key={kind}
            aria-pressed={mode === kind}
            className={mode === kind ? 'selected' : ''}
            onClick={() => showMode(kind)}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'trend' ? (
        <TasteTrend
          tools={tools}
          history={history}
          compare={(earlier, later, axis) => {
            setRange([earlier, later])
            setAxis(axis)
            showMode('compare')
            requestAnimationFrame(() => firstPicker.current?.focus())
          }}
        />
      ) : mode === 'annual' ? (
        <YearInColor history={history} tools={tools} />
      ) : baseline ? (
        <>
          <div className="ht-pickers">
            {picker(true)}
            <ArrowRight />
            {picker(false)}
          </div>
          <div className="ht-pair">
            <RecordView tools={tools} entry={a} index={first} remove={() => ask(first)} />
            <RecordView tools={tools} entry={b} index={second} remove={() => ask(second)} />
          </div>
          <div className="ht-details">
            {compare}
            <section className="ht-trend">
              <h2>{t('历次走势', 'Over time')}</h2>
              <p>
                {t(
                  '点选维度，查看每次记录的偏好值。',
                  'Select a trait to see its value across all records.',
                )}
              </p>
              <label className="ht-axis">
                {t('维度', 'Trait')}
                <span className="select">
                  <select
                    aria-label={t('查看维度', 'View trait')}
                    value={axis}
                    onChange={(e) => setAxis(+e.target.value)}
                  >
                    {labels.map((l, i) => (
                      <option key={i} value={i}>
                        {l.join(' / ')}
                      </option>
                    ))}
                  </select>
                </span>
              </label>
              <div className="ht-chart">
                <span>{labels[axis][1]} · 100</span>
                <div className="ht-plot">
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                    <polyline
                      vectorEffect="non-scaling-stroke"
                      fill="none"
                      stroke="var(--red)"
                      strokeWidth="2"
                      points={changes.map((p) => p.x + ',' + (100 - p.y)).join(' ')}
                    />
                  </svg>
                  {changes.map(({ x, y }, i) => (
                    <i
                      key={i}
                      style={{ left: x + '%', bottom: y + '%' }}
                      data-focus={i === first || i === second}
                      title={when(history[i], z) + ' · ' + y}
                    >
                      {(i === first || i === second) && (
                        <em style={y > 85 ? { top: 14 } : undefined}>{y}</em>
                      )}
                    </i>
                  ))}
                </div>
                <span>{labels[axis][0]} · 0</span>
              </div>
              <div className="ht-list" aria-label={t('历次偏好值', 'Past values')}>
                {changes.map(({ y }, i) => (
                  <button
                    key={i}
                    aria-pressed={i === first || i === second}
                    onClick={() => select(i, i < second)}
                    title={when(history[i], z)}
                  >
                    <small>#{labelNo(i)}</small>
                    {y}
                  </button>
                ))}
              </div>
              <p className="note">
                {t(
                  '横轴按保存顺序排列。点击编号可切换对比记录。',
                  'Records are evenly spaced in save order. Select a number to compare.',
                )}
              </p>
            </section>
          </div>
        </>
      ) : (
        <div className="ht-single">
          <RecordView tools={tools} entry={b} index={second} remove={() => ask(second)} />
          <div>
            <h2>{t('从这次选择开始', 'Your starting point')}</h2>
            <p>
              {t(
                '这是你的第一条记录。下次完成测试，或收藏新作品后回来保存偏好，就能对比两次的色卡和八项审美维度。',
                'This is your first entry. Retake the test or save a new snapshot after collecting more works to compare palettes and all eight traits.',
              )}
            </p>
            <button className="textBtn" onClick={explore}>
              {t('去发现喜欢的作品', 'Discover more images')}
              <ArrowRight />
            </button>
          </div>
        </div>
      )}
      {deleting !== null && (
        <Dialog close={() => ask(null)} title={t('删除记录', 'Delete record')} name="reset">
          <h2>{t('删除这条记录？', 'Delete this record?')}</h2>
          <p>
            {when(history[deleting], z)}
            <br />
            {t(
              '仅删除这条历史记录。当前档案、收藏和灵感板都会保留。',
              'Your current profile, saved works and boards will stay intact.',
            )}
          </p>
          <div className="actions">
            <button className="outline" onClick={() => ask(null)}>
              {t('取消', 'Cancel')}
            </button>
            <button
              className="primary"
              onClick={() => {
                remove(deleting)
                ask(null)
                setRange(null)
                setAxis(null)
              }}
            >
              {t('删除记录', 'Delete record')}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
