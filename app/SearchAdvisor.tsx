'use client'
import { useEffect, useId, useRef, useState } from 'react'
import { ArrowUp, History, Redo2, Undo2, Columns2, X, Sparkles, ChevronRight } from 'lucide-react'
import { advise, type Issue, type Trail, type Turn } from '../lib/advisorSearch'
import type { VisualResults } from '../lib/visualFusion'
import type { Art } from '../lib/engine'
import { path, workTitle } from '../lib/gallery'
import './searchAdvisor.css'

type Props = {
  zh: boolean
  trail: Trail
  current: VisualResults
  previous?: VisualResults
  onTurn: (t: Turn) => void
  goTo: (i: number) => void
  clearTurns: () => void
  open: (a: Art, works: Art[]) => void
}
const axes = [
  ['饱和度', 'Saturation', '低饱和', 'Muted', '更鲜艳', 'Vivid'],
  ['暖度', 'Warmth', '偏冷', 'Cooler', '偏暖', 'Warmer'],
  ['亮度', 'Brightness', '偏暗', 'Darker', '偏亮', 'Brighter'],
  ['复杂度', 'Complexity', '更简洁', 'Simpler', '更丰富', 'Richer'],
  [],
  [],
  [],
  ['动感', 'Energy', '更安静', 'Calmer', '更活泼', 'Livelier'],
]
const feedback: Record<Issue, [string, string]> = {
  unknown: [
    '这句我还没听懂。试试换个说法，例如「再亮一点」或「不要人物」。',
    'I couldn’t interpret this. Try “Brighter” or “No people”.',
  ],
  conflict: [
    '条件有冲突。请先移除不再需要的条件，再继续调整。',
    'These instructions conflict. Remove the unwanted filter first.',
  ],
  long: [
    '合并后的描述超过 180 个字符。请先精简上面的搜索词。',
    'The combined query exceeds 180 characters. Shorten your search first.',
  ],
  index: [
    '当前列表没有这个编号。请按图片左下角的序号选择。',
    'That number is outside this list. Use a number on the bottom left of a result.',
  ],
  reference: [
    '请先添加参考图，或换一组能找到作品的条件。',
    'Add a reference image or try a query that returns works.',
  ],
  unchanged: [
    '这个条件已经生效，可以试试其他方向。',
    'That is already applied. Try a different direction.',
  ],
  limit: [
    '这个方向已调到最强。可以换个方向，或移除调整。',
    'This direction is at its strongest. Try another direction or remove the adjustment.',
  ],
}
function describe(p: Props) {
  const {
    trail: { turns, cursor },
    current,
    previous,
    zh,
  } = p
  if (!previous) return ''
  const now = turns[cursor].frame,
    then = turns[cursor - 1].frame
  const a = previous.works,
    b = current.works
  const n = Math.min(a.length, b.length, 5)
  const name = current.source?.example
    ? workTitle(current.source.example, zh)
    : zh
      ? '你的图片'
      : 'your image'
  const mode = zh
    ? { layout: '构图', color: '配色', balanced: '整体风格' }
    : { layout: 'layout', color: 'palette', balanced: 'overall style' }
  const lines: string[] = []
  if (current.source && (current.source !== previous.source || current.mode !== previous.mode)) {
    lines.push(
      zh
        ? '参考「' + name + '」的' + mode[current.mode]
        : 'Using the ' + mode[current.mode] + ' of “' + name + '”',
    )
  }
  if (!b.length) {
    lines.push(zh ? '没有可用作品，试试撤销或放宽条件' : 'No matches. Undo or remove a filter')
    return lines.join(' · ')
  }
  const delta = now.axes.map((v, i) => (v !== then.axes[i] ? i : -1)).filter((i) => i >= 0)
  if (n && delta.length) {
    const mean = (list: Art[], i: number) =>
      Number(((list.slice(0, n).reduce((s, w) => s + w.v[i], 0) * 100) / n).toFixed(1))
    for (const i of delta) {
      const x = mean(a, i),
        y = mean(b, i)
      const label = axes[i][zh ? 0 : 1]
      const desc = zh
        ? '前 ' + n + ' 张平均' + label
        : 'Top ' + n + ' · mean ' + label.toLowerCase()
      lines.push(
        desc + ' ' + (x === y ? (zh ? x + '，与上轮持平' : x + ', unchanged') : x + ' → ' + y),
      )
    }
  } else if (previous.candidates !== current.candidates || !n) {
    lines.push(
      (zh ? '候选作品 ' : 'Candidates ') + previous.candidates + ' → ' + current.candidates,
    )
  } else {
    const replaced = b.slice(0, n).filter((work) => !a.slice(0, n).includes(work)).length
    lines.push(
      replaced
        ? zh
          ? '前 ' + n + ' 张中有 ' + replaced + ' 张新作品'
          : replaced + ' new in the top ' + n
        : zh
          ? '前 ' + n + ' 张仍是同一组作品'
          : 'Same set in the top ' + n,
    )
  }
  return lines.join(' · ')
}

export default function SearchAdvisor(p: Props) {
  const { zh, trail, current, previous, goTo, onTurn } = p
  const { turns, cursor } = trail
  const turn = turns[cursor],
    frame = turn.frame
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [draft, write] = useState('')
  const [issue, warn] = useState<Issue>()
  const [view, show] = useState<'history' | 'compare'>()
  const pane = useId()
  useEffect(() => {
    if (turns.length === 1) {
      show(undefined)
      warn(undefined)
      write('')
    }
  }, [turns[0]])
  const section = useRef<HTMLElement>(null)
  function changed() {
    write('')
    warn(undefined)
    requestAnimationFrame(() => {
      const el = section.current
      if (
        el &&
        (el.getBoundingClientRect().top < 0 ||
          el.getBoundingClientRect().bottom > window.innerHeight - 100)
      )
        el.scrollIntoView({ block: 'start' })
    })
  }
  function send(message: string) {
    if (!message.trim()) return
    const cmd = message
      .trim()
      .toLowerCase()
      .replace(/[.!。！]+$/, '')
    if (/^(?:撤销|上一步|退一步|回到上一步|回到上一轮|上一轮|undo|go back|back)$/.test(cmd)) {
      if (cursor) move(cursor - 1)
      else warn('unchanged')
      return
    }
    if (/^(?:重做|下一步|redo)$/.test(cmd)) {
      if (cursor + 1 < turns.length) move(cursor + 1)
      else warn('unchanged')
      return
    }
    if (/^(?:回到起点|回到最初|回到第一轮|start over|back to start)$/.test(cmd)) {
      move(0)
      return
    }
    const result = advise(frame, message, current, zh)
    warn(result.issue)
    if (result.issue) return
    onTurn({ frame: result.frame, unknown: result.unknown, message: message.trim() })
    changed()
    if (view === 'history') show(undefined)
  }
  function move(to: number) {
    goTo(to)
    changed()
    if (!to || view === 'history') show(undefined)
  }
  function remove(i: number, name: string) {
    const next = frame.axes.slice()
    next[i] = 0
    onTurn({
      frame: { ...frame, axes: next },
      message: t('移除「' + name + '」', 'Remove ' + name),
      unknown: [],
    })
    changed()
  }
  const has = (id: string, negative = false) =>
    current.chips.some((c) => c.id === id && c.negative === negative)
  const suggestions = [
    frame.axes[1] < 0 ? t('再暖一点', 'Warmer') : t('再冷一点', 'Cooler'),
    frame.axes[2] > 0 ? t('暗一点', 'Darker') : t('亮一点', 'Brighter'),
    ...(current.source || current.works.length > 1
      ? [
          frame.mode === 'layout' && current.source
            ? t('保留配色', 'Keep colors')
            : t('保留构图，换成暖色', 'Keep the composition, make it warmer'),
        ]
      : []),
    !has('phone') ? t('更适合做手机壁纸', 'For a phone wallpaper') : t('更简洁', 'Simpler'),
    ...(!has('people', true) ? [t('不要人物', 'No people')] : []),
  ]
  const iconButton = (title: string, action: () => void, disabled: boolean, Icon: typeof Undo2) => (
    <button type="button" disabled={disabled} onClick={action} title={title} aria-label={title}>
      <Icon size={18} />
    </button>
  )
  const historyTitle = t('对话记录', 'History')
  const compareTitle = t('对比上轮', 'Compare')
  const summary = describe(p)
  const shot = (w: Art, list: Art[]) => (
    <button key={w.id} type="button" onClick={() => p.open(w, list)} title={workTitle(w, zh)}>
      <img src={path(w)} alt={workTitle(w, zh)} />
    </button>
  )
  return (
    <section className="sa34" ref={section} aria-label={t('审美顾问', 'Taste advisor')}>
      <div className="sa-head">
        <strong>
          <Sparkles size={19} />
          {t('审美顾问', 'Taste advisor')}
        </strong>
        {turns.length === 1 ? (
          <span>{t('接着这组结果说说想改哪里', 'Tell me what to change in these results')}</span>
        ) : (
          <div className="sa-nav">
            {iconButton(t('撤销上一步', 'Undo'), () => move(cursor - 1), !cursor, Undo2)}
            {iconButton(
              t('重做', 'Redo'),
              () => move(cursor + 1),
              cursor === turns.length - 1,
              Redo2,
            )}
            {previous && (
              <button
                type="button"
                aria-label={compareTitle}
                title={compareTitle}
                aria-expanded={view === 'compare'}
                aria-controls={pane}
                onClick={() => show(view === 'compare' ? undefined : 'compare')}
              >
                <Columns2 size={17} />
                <span>{compareTitle}</span>
              </button>
            )}
            <button
              type="button"
              aria-label={historyTitle}
              title={historyTitle}
              aria-expanded={view === 'history'}
              aria-controls={pane}
              onClick={() => show(view === 'history' ? undefined : 'history')}
            >
              <History size={17} />
              <span>{historyTitle}</span>
            </button>
          </div>
        )}
      </div>
      <div className="sa-reply" role="status" aria-live="polite">
        {cursor > 0 && (
          <>
            <span>{turn.message}</span> <ChevronRight aria-hidden="true" size={16} />{' '}
            <span>{summary}</span>
          </>
        )}
        {issue && (
          <p>
            {feedback[issue][zh ? 0 : 1]} {t('结果未变。', 'Results unchanged.')}
          </p>
        )}
      </div>
      {frame.axes.some(Boolean) && (
        <div className="sa-axis">
          {frame.axes.map((v, i) => {
            if (!v) return null
            const name = axes[i][(v < 0 ? 2 : 4) + (zh ? 0 : 1)]
            return (
              <button
                key={i}
                onClick={() => remove(i, name)}
                aria-label={t('移除调整', 'Remove adjustment') + ' · ' + name}
              >
                {name} <b>{Math.abs(v)}/3</b> <X size={14} />
              </button>
            )
          })}
        </div>
      )}
      <div id={pane} hidden={!view}>
        {view === 'history' && (
          <div className="sa-history">
            <ol>
              {turns.map((item, i) => (
                <li key={i}>
                  <button aria-current={i === cursor ? 'step' : undefined} onClick={() => move(i)}>
                    <span>{i ? String(i).padStart(2, '0') : t('起点', 'Start')}</span>
                    {i ? item.message : item.frame.query || t('参考图', 'Reference')}
                  </button>
                </li>
              ))}
            </ol>
            <div>
              <span>
                {t(
                  '仅本次助手内可见，保留最近 12 步。',
                  'Only in this assistant session. Last 12 steps.',
                )}
              </span>
              <button
                onClick={() => {
                  p.clearTurns()
                  changed()
                  show(undefined)
                }}
              >
                {t('清空对话，回到起点', 'Clear history and restart')}
              </button>
            </div>
          </div>
        )}
        {view === 'compare' && previous && (
          <div className="sa-compare">
            {[previous, current].map((r, i) => (
              <div key={i}>
                <strong>
                  {i ? t('本轮', 'Now') : t('上轮', 'Before')}{' '}
                  <span>
                    {r.candidates}
                    {t(' 张候选', ' candidates')}
                  </span>
                </strong>
                <div>
                  {r.works.length ? (
                    r.works.slice(0, 5).map((a) => shot(a, r.works))
                  ) : (
                    <span>{t('无结果', 'No matches')}</span>
                  )}
                </div>
              </div>
            ))}
            <p>
              {t(
                '各展示前 5 张。画面特征按 0–100 计算，数值越高，该特征越明显。',
                'Up to five works per round. Higher values on the 0–100 scale mean a stronger visual trait.',
              )}
            </p>
          </div>
        )}
      </div>
      <form
        className="sa-compose"
        onSubmit={(e) => {
          e.preventDefault()
          send(draft)
        }}
      >
        <input
          aria-label={t('继续调整', 'Refine results')}
          value={draft}
          onChange={(e) => {
            write(e.target.value)
            warn(undefined)
          }}
          autoComplete="off"
          maxLength={140}
          placeholder={t('例如，保留第 2 张的构图', 'Try “Like #2, but brighter”')}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              write('')
              warn(undefined)
            }
          }}
        />
        <button
          type="submit"
          aria-label={t('发送调整', 'Send refinement')}
          disabled={!draft.trim()}
        >
          <ArrowUp size={18} />
        </button>
      </form>
      <div className="sa-suggest">
        {suggestions.map((s) => (
          <button key={s} type="button" onClick={() => send(s)}>
            {s}
          </button>
        ))}
      </div>
    </section>
  )
}
