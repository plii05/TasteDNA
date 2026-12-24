'use client'
import { useMemo, useRef, useState } from 'react'
import {
  Check,
  Download,
  EyeOff,
  Pause,
  Play,
  RefreshCw,
  SlidersHorizontal,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react'
import type { Art } from '../lib/engine'
import type { Entry } from '../lib/archive'
import { all, axes, byId, category, desc, path, workTitle } from '../lib/gallery'
import { firstRound } from '../lib/firstPicks'
import { eligible } from '../lib/recipes'
import { rankV3 } from '../lib/rankV3'
import { comparePicks, withoutRatedViews } from '../lib/feedbackView'
import { learnFeed, timeWeight, type FeedbackEvidence } from '../lib/feedbackRank'
import {
  withFeedback,
  withoutFeedback,
  encodeFeedback,
  decodeFeedback,
  feedbackFileLimit,
  type FeedbackEntry,
  type FeedbackMemory,
  type Reason,
} from '../lib/feedbackMemory'
import type { FeedbackStore } from './useFeedbackMemory'
import { Dialog } from './ui'
import './feedback.css'

const words = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const reasonNames = (zh: boolean) =>
  zh
    ? {
        overall: '整体风格',
        color: '配色',
        light: '光影',
        layout: '构图',
        mood: '氛围',
        subject: '题材',
      }
    : {
        overall: 'Overall',
        color: 'Palette',
        light: 'Lighting',
        layout: 'Composition',
        mood: 'Mood',
        subject: 'Subject',
      }
const order: Reason[] = ['overall', 'color', 'light', 'layout', 'mood', 'subject']
const directions = [1, -1] as const
function describe(a: Art, k: Reason, z: boolean) {
  const ax = axes(z)
  const side = (i: number) => ax[i][a.v[i] >= 0.5 ? 1 : 0]
  switch (k) {
    case 'color':
      return side(0) + ' · ' + side(1)
    case 'light':
      return side(2)
    case 'layout':
      return side(3) + ' · ' + side(4)
    case 'mood':
      return side(5) + ' · ' + side(7)
    case 'subject':
      return category(a.cat, z)
    default:
      return z ? '综合画面特征' : 'Image as a whole'
  }
}
export type FeedbackActions = {
  store: FeedbackStore
  available: FeedbackEntry[]
  edit: (a: Art) => void
  manage: () => void
  notify: (s: string) => void
}
const conflict = (zh: boolean) =>
  words(zh)('记录已变化，请重新打开后再试。', 'Records have changed. Reopen and try again.')
function MarkTags({ row, zh }: { row: FeedbackEntry; zh: boolean }) {
  return (
    <span className="fb31-tags">
      {order.map(
        (k) =>
          row.marks[k] && (
            <span key={k} data-mark={row.marks[k]}>
              {row.marks[k] === 1 ? '+ ' : '− '}
              {reasonNames(zh)[k]}
            </span>
          ),
      )}
    </span>
  )
}
function OnlySession({ zh }: { zh: boolean }) {
  return (
    <p className="fb31-alert" role="alert">
      {words(zh)(
        '本机存储不可用或记录异常。新反馈仅在本页会话有效，请在离开前导出。',
        'Local storage is unavailable or invalid. Export this session’s feedback before leaving.',
      )}
    </p>
  )
}

export function FeedbackEditor({
  zh: z,
  art,
  actions,
  close,
}: {
  zh: boolean
  art: Art
  actions: FeedbackActions
  close: () => void
}) {
  const { store, notify } = actions
  const t = words(z),
    title = t('这张图，哪里打动了你？', 'What stands out to you?')
  const [initial] = useState(store.memory)
  const existing = initial.entries.find((x) => x.id === art.id)
  const [marks, set] = useState<FeedbackEntry['marks']>(existing?.marks ?? {})
  const [error, fail] = useState(false)
  const stale = initial !== store.memory
  const total = Object.keys(marks).length
  function save(remove = false) {
    if (stale) return
    const next = remove
      ? withoutFeedback(initial, art.id)
      : withFeedback(initial, { id: art.id, at: Date.now(), marks })
    if (!store.update(next)) {
      fail(true)
      return
    }
    close()
    notify(
      remove
        ? t('已移除这条反馈', 'Feedback removed')
        : initial.enabled
          ? t('已记录反馈 · 用于本机精选', 'Rating saved for local picks')
          : t('已记录 · 反馈学习已暂停', 'Saved · Learning paused'),
    )
  }
  return (
    <Dialog name="fb31-editor" title={title} close={close}>
      <h2>{title}</h2>
      <p className="fb31-note">
        {t(
          '每项可单独选喜欢或不喜欢，再点一次取消。',
          'Choose a direction for each detail. Tap again to clear it.',
        )}
      </p>
      <div className="fb31-editgrid">
        <figure>
          <img src={path(art)} alt={desc(art, z)} />
          <div className="fb31-colors" aria-hidden="true">
            {art.palette.map((color, i) => (
              <i key={i} style={{ background: color }} />
            ))}
          </div>
          <figcaption>{workTitle(art, z)}</figcaption>
        </figure>
        <div className="fb31-marks">
          {order.map((k) => (
            <div role="group" aria-label={reasonNames(z)[k]} key={k} className="fb31-mark">
              <div>
                <strong>{reasonNames(z)[k]}</strong>
                <small>{describe(art, k, z)}</small>
              </div>
              {directions.map((d) => {
                const Icon = d === 1 ? ThumbsUp : ThumbsDown
                const name =
                  (d === 1 ? t('喜欢', 'Like') : t('不喜欢', 'Dislike')) + ' · ' + reasonNames(z)[k]
                return (
                  <button
                    key={d}
                    type="button"
                    title={name}
                    aria-label={name}
                    data-mark={d}
                    aria-pressed={marks[k] === d}
                    onClick={() =>
                      set((old) => {
                        const next = { ...old }
                        if (next[k] === d) delete next[k]
                        else next[k] = d
                        return next
                      })
                    }
                  >
                    <Icon size={18} />
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>
      {total > 0 && <MarkTags zh={z} row={{ id: art.id, at: 0, marks }} />}
      <p className="fb31-note">
        {initial.enabled
          ? t(
              '只调整本机精选，已评作品会暂时移出推荐。不会加入收藏或改写测试画像。',
              'Only local picks change. Rated works leave this feed for a while. Your favorites and quiz profile stay intact.',
            )
          : t(
              '学习已暂停。这条反馈会保留，恢复学习后生效。',
              'Learning is paused. This rating will take effect when you resume.',
            )}
      </p>
      {!store.writable && <OnlySession zh={z} />}
      {(error || stale) && <p role="alert">{conflict(z)}</p>}
      <div className="fb31-tools">
        {existing ? (
          <button className="textBtn" disabled={stale} onClick={() => save(true)}>
            <Trash2 />
            {t('移除反馈', 'Remove')}
          </button>
        ) : (
          <button className="textBtn" onClick={close}>
            {t('取消', 'Cancel')}
          </button>
        )}
        <button className="primary" disabled={!total || stale} onClick={() => save()}>
          <Check size={16} />
          {existing ? t('更新反馈', 'Update feedback') : t('保存反馈', 'Save feedback')}
          {total ? ' · ' + total : ''}
        </button>
      </div>
    </Dialog>
  )
}

function Undo({ actions, zh }: { actions: FeedbackActions; zh: boolean }) {
  const t = words(zh)
  return actions.store.canUndo ? (
    <button
      className="textBtn"
      onClick={() =>
        actions.notify(
          actions.store.undo() ? t('已撤销上一步', 'Last change undone') : conflict(zh),
        )
      }
    >
      <Undo2 />
      {t('撤销上一步', 'Undo last change')}
    </button>
  ) : null
}
export function FeedbackStrip({
  actions,
  zh: z,
  local,
}: {
  actions: FeedbackActions
  zh: boolean
  local: boolean
}) {
  const t = words(z),
    { store, available } = actions
  const size = store.memory.entries.length
  return (
    <div className="fb31-strip">
      <button onClick={actions.manage}>
        <SlidersHorizontal size={16} />
        {t('审美反馈', 'Taste feedback')}
        {size ? ' · ' + size : ''}
      </button>
      <button className="fb31-detail" onClick={actions.manage}>
        {!local
          ? t('仅用于本机完整画像的精选排序', 'Applies to local full-profile picks')
          : !store.memory.enabled
            ? t('学习已暂停', 'Learning paused')
            : available.length
              ? t(
                  available.length + ' 条生效 · 查看排序变化',
                  available.length + ' active · Compare order',
                )
              : t('告诉我哪些想多看，哪些想少看', 'Rate what you want to see more or less of')}
      </button>
      <Undo actions={actions} zh={z} />
      {!store.writable && <OnlySession zh={z} />}
    </div>
  )
}

export function FeedbackClue({ evidence, zh: z }: { evidence: FeedbackEvidence; zh: boolean }) {
  const t = words(z)
  const signal = evidence.drivers[0]
  return (
    <div className="fb31-clue">
      <strong>
        {t('反馈学习', 'Feedback')} · #{evidence.before} → #{evidence.after}
      </strong>
      {signal ? (
        <div>
          <img alt={workTitle(byId[signal.id], z)} src={path(byId[signal.id])} />
          <p>
            {t(
              '影响最大的是你对《' + workTitle(byId[signal.id], z) + '》的反馈。',
              'The strongest signal comes from ' + workTitle(byId[signal.id], z) + '. ',
            )}
            {signal.value > 0
              ? t('偏好相近的', 'You favored similar ')
              : t('想少看相近的', 'You wanted less of this ')}
            {reasonNames(z)[signal.reason]}
            {t('。', '.')}
          </p>
        </div>
      ) : (
        <p>
          {t(
            '没有直接匹配的反馈。其他作品的位置也会影响名次。',
            'No direct match. Changes to other works can also shift this rank.',
          )}
        </p>
      )}
    </div>
  )
}

type HubProps = {
  actions: FeedbackActions
  zh: boolean
  positive: Art[]
  target: number[]
  hidden: string[]
  muted: string[]
  seen: string[]
  history: Entry[]
  recentIds: string[]
  feed: () => void
  inspect: (a: Art) => void
  evaluate: () => void
}
function TasteChanges({
  actions,
  zh: z,
  positive,
  target,
  hidden,
  muted,
  seen,
  history,
  recentIds,
  inspect,
}: HubProps) {
  const t = words(z)
  const [variant, switchTo] = useState<'before' | 'after'>('after')
  const entries = actions.available
  const { comparison, evidence } = useMemo(() => {
    const now = Date.now()
    const original = rankV3({
      pool: all,
      target,
      positive: eligible(positive, hidden, muted),
      exclude: [...hidden, ...seen, ...positive.map((a) => a.id)],
      muted,
      history,
      recentIds: withoutRatedViews(recentIds, entries),
      diversity: 0.35,
      now,
    }).items
    const learned = learnFeed(original, entries, now)
    return { comparison: comparePicks(original, learned), evidence: learned.evidence }
  }, [
    entries,
    positive.map((a) => a.id).join(','),
    target.join(','),
    hidden.join(','),
    muted.join(','),
    seen.join(','),
    history,
    recentIds,
  ])
  const { before, after, changed, moved } = comparison
  const shown = variant === 'before' ? before : after
  if (!shown.length)
    return (
      <p className="fb31-note">
        {t(
          '暂无可比较的候选作品。可移除部分反馈或调整隐藏设置。',
          'No eligible works left. Remove a rating or adjust hidden styles.',
        )}
      </p>
    )
  return (
    <section className="fb31-panel fb31-shift">
      <div className="fb31-tools">
        <div>
          <h2>{t('反馈改变了什么', 'What changed')}</h2>
          <p className="fb31-note">
            {t(
              '仅对比反馈学习前后，未加入跨领域探索和重复抑制。',
              'Feedback only, before exploration and repeat suppression.',
            )}
          </p>
          <p className="fb31-note" role="status">
            {t(
              '前 ' +
                shown.length +
                ' 张中，' +
                changed +
                ' 张新入选，' +
                moved +
                ' 个位置有变化。',
              changed +
                ' newcomers and ' +
                moved +
                ' changed slots in the first ' +
                shown.length +
                '.',
            )}
          </p>
        </div>
        <div className="fb31-switch">
          {(['before', 'after'] as const).map((k) => (
            <button aria-pressed={variant === k} key={k} onClick={() => switchTo(k)}>
              {k === 'before' ? t('学习前', 'Before') : t('学习后', 'After')}
            </button>
          ))}
        </div>
      </div>
      <div className="fb31-gallery">
        {shown.map((a, i) => {
          const row = evidence.get(a.id)
          const shift = variant === 'after' && row ? row.before - row.after : 0
          return (
            <button
              key={a.id}
              onClick={() => inspect(a)}
              aria-label={
                '#' +
                (i + 1) +
                ' · ' +
                workTitle(a, z) +
                (row ? ' · ' + row.before + ' → ' + row.after : '')
              }
            >
              <img src={path(a)} alt={desc(a, z)} />
              <span>
                #{i + 1}
                {!!shift && (
                  <b data-negative={shift < 0}>
                    {shift > 0 ? '+' : '−'}
                    {Math.abs(shift)}
                  </b>
                )}
              </span>
            </button>
          )
        })}
      </div>
      <p className="fb31-note">
        {t(
          '在同一批未评价作品里比较，固定探索度 35%，不含手动微调。数字表示名次变化。',
          'Same unrated candidates at 35% variety, without manual tuning. Numbers show rank changes.',
        )}
      </p>
    </section>
  )
}

function exportFile(memory: FeedbackMemory) {
  const a = document.createElement('a')
  a.download = 'TasteDNA-feedback.json'
  a.href = URL.createObjectURL(new Blob([encodeFeedback(memory)], { type: 'application/json' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}

function Backup({ actions, zh: z }: { actions: FeedbackActions; zh: boolean }) {
  const t = words(z)
  const { store, notify } = actions
  const [pending, stage] = useState<{
    owner: FeedbackMemory
    incoming: FeedbackMemory
    clear: boolean
  } | null>(null)
  const [error, warn] = useState('')
  const ticket = useRef(0)
  const memory = store.memory
  const stale = pending && pending.owner !== memory
  return (
    <details className="fb31-backup">
      <summary>{t('备份与清除反馈', 'Back up or clear feedback')}</summary>
      <p className="fb31-note">
        {t(
          '反馈单独保存在当前浏览器，不随账号或主档案同步。导出文件包含作品编号、评价、时间和学习开关。导入后替换当前反馈，可以撤销一步。',
          'Feedback stays in this browser, separate from account sync and main backups. Exports include work IDs, ratings, times and the learning switch. Import replaces your feedback and can be undone once.',
        )}
      </p>
      <div className="fb31-inline">
        <button className="outline" onClick={() => exportFile(memory)}>
          <Download />
          {t('导出反馈', 'Export JSON')}
        </button>
        <label className="outline">
          <Upload />
          {t('导入反馈', 'Import JSON')}
          <input
            type="file"
            accept=".json,application/json"
            aria-label={t('导入反馈', 'Import JSON')}
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (!file) return
              const id = ++ticket.current
              stage(null)
              warn('')
              let incoming = null
              try {
                if (file.size <= feedbackFileLimit) incoming = decodeFeedback(await file.text())
              } catch {}
              if (ticket.current !== id) return
              if (!incoming)
                warn(
                  t(
                    '请选择有效的 TasteDNA 反馈 JSON，文件上限 256 KB。当前记录未更改。',
                    'Select a valid TasteDNA feedback JSON up to 256 KB. No records changed.',
                  ),
                )
              else stage({ owner: memory, incoming, clear: false })
            }}
          />
        </label>
        <button
          className="textBtn"
          disabled={!memory.entries.length}
          onClick={() => {
            ticket.current++
            warn('')
            stage({ owner: memory, incoming: { ...memory, entries: [] }, clear: true })
          }}
        >
          <Trash2 />
          {t('清除反馈', 'Clear ratings')}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {pending && (
        <div className="fb31-confirm">
          <p>
            {stale
              ? conflict(z)
              : pending.clear
                ? t(
                    '清除这 ' + memory.entries.length + ' 条反馈？收藏与测试不受影响。',
                    'Clear these ' +
                      memory.entries.length +
                      ' ratings? Favorites and quiz answers stay unchanged.',
                  )
                : t(
                    '用文件中的 ' +
                      pending.incoming.entries.length +
                      ' 条反馈替换本机 ' +
                      memory.entries.length +
                      ' 条记录，学习将' +
                      (pending.incoming.enabled ? '开启' : '暂停') +
                      '。',
                    'Replace ' +
                      memory.entries.length +
                      ' local ratings with ' +
                      pending.incoming.entries.length +
                      ' from file. Learning will be ' +
                      (pending.incoming.enabled ? 'on.' : 'off.'),
                  )}
          </p>
          <div className="fb31-inline">
            <button
              className="primary"
              disabled={!!stale}
              onClick={() => {
                if (store.update(pending.incoming)) {
                  stage(null)
                  notify(t('反馈记录已更新', 'Ratings updated'))
                } else warn(conflict(z))
              }}
            >
              {pending.clear
                ? t('确认清除反馈', 'Confirm clearing')
                : t('确认替换', 'Replace ratings')}
            </button>
            <button className="textBtn" onClick={() => stage(null)}>
              {t('取消', 'Cancel')}
            </button>
          </div>
        </div>
      )}
    </details>
  )
}

export default function FeedbackPage(props: HubProps) {
  const { actions, zh: z, hidden, muted, feed, evaluate, seen, positive } = props
  const t = words(z)
  const { store, edit, available, notify } = actions
  const { memory } = store
  const { enabled, entries } = memory
  const active = new Set(available.map((e) => e.id))
  const [round, shuffle] = useState(0)
  const [kind, filter] = useState<Reason | 'all'>('all')
  const [limit, more] = useState(6)
  const filters = eligible(
    entries.map((e) => byId[e.id]),
    hidden,
    muted,
  )
  const visible = new Set(filters.map((x) => x.id))
  const filtered = entries.filter((e) => kind === 'all' || !!e.marks[kind])
  const batch = firstRound(
    [...hidden, ...entries.map((x) => x.id), ...seen, ...positive.map((x) => x.id)],
    muted,
  )
  const pool = [...batch.cards, ...batch.queue]
  const subjects = Array.from(
    { length: Math.min(pool.length, 4) },
    (_, i) => byId[pool[(i + round) % pool.length]],
  )
  const summary = order
    .map((k) => {
      const more = available.filter((e) => e.marks[k] === 1).length
      const less = available.filter((e) => e.marks[k] === -1).length
      return { k, more, less }
    })
    .filter((row) => row.more + row.less)
    .sort((a, b) => b.more + b.less - a.more - a.less)
  const max = Math.max(1, ...summary.map((x) => Math.max(x.more, x.less)))
  return (
    <main className="wrap inner fb31">
      <div className="fb31-tools fb31-title">
        <h1>{t('审美反馈', 'Taste feedback')}</h1>
        <div className="fb31-inline">
          <Undo actions={actions} zh={z} />
          <button
            className="outline"
            onClick={() => {
              if (!store.update({ ...memory, enabled: !enabled })) notify(conflict(z))
            }}
          >
            {enabled ? <Pause /> : <Play />}
            {enabled ? t('暂停学习', 'Pause learning') : t('恢复学习', 'Resume learning')}
          </button>
          <button className="primary" onClick={feed}>
            {t('为你推荐', 'For you')}
          </button>
        </div>
      </div>
      {!store.writable && <OnlySession zh={z} />}
      {!enabled && (
        <p className="fb31-alert" role="status">
          {t(
            '学习已暂停。你仍可编辑反馈，本机精选将暂时忽略这些评价。',
            'Learning paused. You can still edit ratings. Local picks will ignore them until you resume.',
          )}
        </p>
      )}
      <section className="fb31-intro">
        <div>
          <h2>
            {entries.length
              ? t('继续校准偏好', 'Refine your taste')
              : t('喜欢配色，想换个构图？', 'Love the colors, not the layout?')}
          </h2>
          <p>
            {t(
              '点一张作品，分别标记喜欢和不喜欢的细节。每张图只保留最新评价。',
              'Pick a work and rate its details individually. Only the latest rating for each work counts.',
            )}
          </p>
          <div className="fb31-inline">
            <span role="status">
              {t(
                '已评 ' + entries.length + ' 张 · ' + (enabled ? available.length : 0) + ' 张生效',
                entries.length + ' rated · ' + (enabled ? available.length : 0) + ' active',
              )}
            </span>
            {pool.length > 4 && (
              <button className="textBtn" onClick={() => shuffle((r) => (r + 4) % pool.length)}>
                <RefreshCw size={16} />
                {t('换一组', 'Shuffle')}
              </button>
            )}
          </div>
        </div>
        <div className="fb31-picks">
          {subjects.map((art) => (
            <button
              key={art.id}
              onClick={() => edit(art)}
              aria-label={t('评价 · ', 'Rate · ') + workTitle(art, z)}
            >
              <img src={path(art)} alt={desc(art, z)} />
              <span>{category(art.cat, z)}</span>
            </button>
          ))}
          {!subjects.length && (
            <p>
              {t(
                '这批作品都看过了，可以在下方调整以前的评价。',
                'You’ve covered this set. You can revisit earlier ratings below.',
              )}
            </p>
          )}
        </div>
      </section>
      {enabled && available.length > 0 && <TasteChanges {...props} />}
      <div className="fb31-history">
        <div className="fb31-panel">
          <div className="fb31-tools">
            <h2>{t('反馈记录', 'Your ratings')}</h2>
            <select
              aria-label={t('按反馈维度筛选', 'Filter ratings')}
              value={kind}
              onChange={(e) => {
                filter(e.target.value as Reason | 'all')
                more(6)
              }}
            >
              <option value="all">{t('全部维度', 'All details')}</option>
              {order.map((k) => (
                <option key={k} value={k}>
                  {reasonNames(z)[k]}
                </option>
              ))}
            </select>
          </div>
          {!filtered.length && (
            <p className="fb31-note">
              {entries.length
                ? t('此维度还没有反馈。', 'No ratings for this detail yet.')
                : t(
                    '试着评价上面的作品。这里会保存你的选择，可以随时修改或移除。',
                    'Rate a work above. Come back here to edit or remove any choice.',
                  )}
            </p>
          )}
          {filtered.slice(0, limit).map((row) => {
            const art = byId[row.id],
              show = visible.has(row.id)
            const text = !show
              ? t('隐藏中', 'Hidden')
              : !active.has(row.id)
                ? t('已过期', 'Expired')
                : !enabled
                  ? t('已暂停', 'Paused')
                  : t('剩余影响 ', 'Decay weight ') +
                    Math.round(timeWeight(row.at, Date.now()) * 100) +
                    '%'
            return (
              <div className="fb31-entry" key={row.id}>
                {show ? (
                  <img src={path(art)} alt={desc(art, z)} />
                ) : (
                  <span className="fb31-hidden">
                    <EyeOff size={18} />
                  </span>
                )}
                <div>
                  <strong>{show ? workTitle(art, z) : t('已隐藏的作品', 'Hidden work')}</strong>
                  <small>
                    {new Date(row.at).toLocaleDateString(z ? 'zh-CN' : 'en-GB')} · {text}
                  </small>
                  <MarkTags row={row} zh={z} />
                </div>
                <div>
                  {show && (
                    <button className="textBtn" onClick={() => edit(art)}>
                      {t('编辑', 'Edit')}
                    </button>
                  )}
                  <button
                    className="textBtn"
                    onClick={() =>
                      notify(
                        store.update(withoutFeedback(memory, row.id))
                          ? t('已移除反馈，可撤销', 'Rating removed. Undo available.')
                          : conflict(z),
                      )
                    }
                  >
                    {t('移除', 'Remove')}
                  </button>
                </div>
              </div>
            )
          })}
          {filtered.length > limit && (
            <button className="textBtn" onClick={() => more((n) => n + 12)}>
              {t('查看更多', 'Show more')}
            </button>
          )}
          <Backup actions={actions} zh={z} />
        </div>
        <aside className="fb31-panel">
          <h2>{t('哪些细节最重要', 'What you notice')}</h2>
          {summary.length > 0 && (
            <>
              <p className="fb31-note">
                {t(
                  '近 180 天未隐藏作品的标记次数。',
                  'Ratings on visible works from the past 180 days.',
                )}
              </p>
              <div className="fb31-legend">
                <span>{t('不喜欢', 'Dislike')}</span>
                <span>{t('喜欢', 'Like')}</span>
              </div>
              {summary.map(({ k, more, less }) => (
                <div className="fb31-chart" key={k}>
                  <span>{less}</span>
                  <div>
                    <i style={{ width: (less / max) * 100 + '%' }} />
                  </div>
                  <span>{reasonNames(z)[k]}</span>
                  <div>
                    <i style={{ width: (more / max) * 100 + '%' }} />
                  </div>
                  <span>{more}</span>
                </div>
              ))}
            </>
          )}
          <p className="fb31-note">
            {t(
              '同一作品的多个评价平分一份权重。每 30 天影响减半，超过 180 天只保留记录。隐藏作品、屏蔽风格和暂停学习都会停止相应反馈的影响。',
              'Each work shares its weight across its marks. Influence halves every 30 days and stops after 180 days. Hidden or muted works do not contribute.',
            )}
          </p>
          <p className="fb31-note">
            {t(
              '反馈只调整本机完整画像下的精选。不会改写测试、收藏和 A/B 实验数据，反馈排序不计入原排序实验。',
              'Ratings affect local full-profile picks only. They leave quiz results and favorites intact. Learned lists are excluded from the v3 ranking trial.',
            )}
          </p>
          <button className="textBtn" onClick={evaluate}>
            {t('查看反馈学习评测', 'See learning benchmark')}
          </button>
        </aside>
      </div>
    </main>
  )
}
