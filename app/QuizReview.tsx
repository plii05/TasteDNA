'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import type { Vote } from '../lib/engine'
import { axes, byId, category, desc, path } from '../lib/gallery'
import {
  changeAnswer,
  previewAnswers,
  reviewRounds,
  type Prior,
  type ReviewFilter,
} from '../lib/quizReview'
import { Dialog } from './ui'
import './quizReview.css'

type Props = {
  zh: boolean
  votes: Vote[]
  close: () => void
  apply: (votes: Vote[]) => void
  prior?: Prior
}
const filters: ReviewFilter[] = ['all', 'skip', 'both', 'none', 'a', 'b', 'edited']
const num = (i: number) => String(i + 1).padStart(2, '0')

export default function QuizReview({ zh, votes, close, apply, prior }: Props) {
  const [draft, set] = useState(votes)
  const [filter, setFilter] = useState<ReviewFilter>('all')
  const [focus, select] = useState(prior ? 0 : votes.length - 1)
  const list = useRef<HTMLDivElement>(null)
  const { valid, edits, scores } = useMemo(
    () => previewAnswers(votes, draft, prior),
    [votes, draft, prior],
  )
  const rows = reviewRounds(votes, draft, filter)
  const pos = rows.indexOf(focus)
  const vote = draft[focus]
  const original = votes[focus]
  const t = (cn: string, en: string) => (zh ? cn : en)
  const labels: Record<ReviewFilter, string> = {
    all: t('全部', 'All rounds'),
    edited: t('已修改', 'Edited'),
    skip: t('跳过', 'Skip'),
    a: t('左图', 'Left'),
    b: t('右图', 'Right'),
    both: t('都喜欢', 'Both'),
    none: t('都不喜欢', 'Neither'),
  }
  const title = t('回看与改选', 'Review answers')
  const round = (i: number) => (zh ? '第 ' + (i + 1) + ' 组' : 'Round ' + (i + 1))
  const confirm = prior ? t('更新画像', 'Update DNA') : t('保存并继续', 'Save and resume')
  useEffect(() => {
    // Avoid scrolling the editor or the page behind the dialog.
    const shelf = list.current
    const active = shelf?.querySelector<HTMLElement>('[aria-current=true]')
    if (!shelf || !active) return
    const frame = shelf.getBoundingClientRect(),
      item = active.getBoundingClientRect()
    if (item.top < frame.top) shelf.scrollTop += item.top - frame.top
    if (item.bottom > frame.bottom) shelf.scrollTop += item.bottom - frame.bottom
    if (item.left < frame.left) shelf.scrollLeft += item.left - frame.left
    if (item.right > frame.right) shelf.scrollLeft += item.right - frame.right
  }, [focus, filter, edits])
  if (!vote) return null
  function narrow(value: ReviewFilter) {
    const next = reviewRounds(votes, draft, value)
    if (!next.length) return
    setFilter(value)
    if (!next.includes(focus)) select(next[0])
  }
  function answer(value: Vote['choice']) {
    const next = changeAnswer(draft, focus, value)
    set(next)
    if (filter === 'edited' && value === original.choice) {
      const rest = reviewRounds(votes, next, 'edited')
      if (!rest.length) setFilter('all')
      else select(rest[Math.min(pos, rest.length - 1)])
    }
  }
  return (
    <Dialog close={close} name="qr-dialog" title={title}>
      <div className="qr-top">
        <h2>{title}</h2>
        <select
          aria-label={t('按原回答筛选', 'Filter by original answer')}
          value={filter}
          onChange={(e) => narrow(e.target.value as ReviewFilter)}
        >
          {filters.map((f) => {
            const count = reviewRounds(votes, draft, f).length
            return (
              <option key={f} value={f} disabled={!count}>
                {f !== 'all' && f !== 'edited' ? t('原选 · ', 'Was · ') : ''}
                {labels[f]} ({count})
              </option>
            )
          })}
        </select>
      </div>
      <div className="qr-layout">
        <div
          className="qr-list"
          ref={list}
          role="group"
          aria-label={t('已答图对', 'Answered pairs')}
        >
          {rows.map((i) => {
            const { a, b, choice } = draft[i]
            const edited = votes[i].choice !== choice
            return (
              <button
                key={i}
                aria-current={i === focus}
                aria-label={[round(i), labels[choice], edited ? labels.edited : '']
                  .filter(Boolean)
                  .join(' · ')}
                onClick={() => select(i)}
              >
                <span>{num(i)}</span>
                <img src={path(byId[a])} alt="" />
                <img src={path(byId[b])} alt="" />
                <span>{labels[choice]}</span>
                {edited && <i aria-hidden="true" />}
              </button>
            )
          })}
        </div>
        <div className="qr-editor">
          <div className="qr-position">
            <button
              className="round"
              disabled={pos <= 0}
              onClick={() => select(rows[pos - 1])}
              aria-label={t('上一组', 'Previous pair')}
            >
              <ChevronLeft />
            </button>
            <span aria-live="polite">
              {round(focus)} · {category(byId[vote.a].cat, zh)} · {t('原选', 'Was ')}
              {labels[original.choice]}
            </span>
            <button
              className="round"
              disabled={pos >= rows.length - 1}
              onClick={() => select(rows[pos + 1])}
              aria-label={t('下一组', 'Next pair')}
            >
              <ChevronRight />
            </button>
          </div>
          <div className="qr-pair">
            {(['a', 'b'] as const).map((side) => {
              const pic = byId[vote[side]]
              const picked = vote.choice === side || vote.choice === 'both'
              return (
                <button
                  key={side}
                  aria-pressed={vote.choice === side}
                  aria-label={t('只选', 'Choose ') + labels[side]}
                  data-picked={picked}
                  onClick={() => answer(side)}
                >
                  <img key={pic.id} src={path(pic)} alt={desc(pic, zh)} />
                  <span>
                    {picked && <Check aria-hidden="true" />}
                    {side.toUpperCase()}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="qr-options">
            {(['both', 'none', 'skip'] as const).map((c) => (
              <button key={c} aria-pressed={vote.choice === c} onClick={() => answer(c)}>
                {labels[c]}
              </button>
            ))}
          </div>
          <section className="qr-impact">
            <div aria-live="polite">
              <strong>
                {prior ? t('画像变化', 'DNA changes') : t('本次测试预览', 'Test preview')}
              </strong>
              <span>
                {edits
                  ? t('已修改 ' + edits + ' 组', edits + ' edited')
                  : t('点击图片可改选', 'Choose an image to edit')}
              </span>
            </div>
            <dl>
              {axes(zh).map(([low, high], i) => {
                const { start, end } = scores[i]
                return (
                  <div key={i}>
                    <dt>
                      {low} / {high}
                    </dt>
                    <dd data-changed={end !== start}>
                      {start} → {end}
                    </dd>
                  </div>
                )
              })}
            </dl>
            <p>
              {t('分数越高，越靠近右侧描述。', 'Higher scores lean toward the second label. ')}
              {prior
                ? t('更新后会新增一条记录。', 'Updating adds a history entry.')
                : t(
                    '仅按已答题目估算，下组图片可能改变。',
                    'Based on answers so far. Your next pair may change.',
                  )}
            </p>
          </section>
        </div>
      </div>
      {!valid && (
        <p className="qr-warning" role="alert">
          {t('请至少选中一张未隐藏的照片。', 'Choose at least one photo you haven’t hidden.')}
        </p>
      )}
      <div className="qr-bottom">
        <button
          className="textBtn"
          disabled={!edits}
          onClick={() => {
            set(votes)
            if (filter === 'edited') setFilter('all')
          }}
        >
          <RotateCcw aria-hidden="true" />
          {t('重置', 'Reset')}
        </button>
        <button className="textBtn" onClick={close}>
          {t('取消', 'Cancel')}
        </button>
        <button className="primary" disabled={!valid || !edits} onClick={() => apply(draft)}>
          {confirm}
        </button>
      </div>
    </Dialog>
  )
}
