'use client'

import { useEffect, useReducer, useRef, useState } from 'react'
import { Check, EyeOff, Heart, Layers, SkipForward, Undo2 } from 'lucide-react'
import { match, type Art } from '../lib/engine'
import { axes, desc, path } from '../lib/gallery'
import {
  pickEvidence,
  pickHistory,
  pickSummary,
  pickSwipe,
  startPicks,
  updatePicks,
  type Pick,
  type Picks,
} from '../lib/quickPicks'
import { Dialog } from './ui'
import './quickPicks.css'

type Props = {
  zh: boolean
  items: Art[]
  target: number[]
  apply: (saved: string[], hidden: string[]) => void
}

const controls = [
  { pick: 'hide', zh: '不感兴趣', en: 'Hide', key: 'ArrowLeft', arrow: '←', icon: EyeOff },
  { pick: 'skip', zh: '略过', en: 'Skip', key: 'ArrowDown', arrow: '↓', icon: SkipForward },
  { pick: 'save', zh: '收藏', en: 'Save', key: 'ArrowRight', arrow: '→', icon: Heart },
] as const

function SwipePhoto({ art, zh, choose }: { art: Art; zh: boolean; choose: (value: Pick) => void }) {
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null)
  const [drag, move] = useState(0)
  const ready = pickSwipe(drag, 0)
  function cancel() {
    swipe.current = null
    move(0)
  }
  return (
    <div
      className="qp-visual"
      onPointerDown={(e) => {
        if (!e.isPrimary) return cancel()
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
      }}
      onPointerMove={(e) => {
        const origin = swipe.current
        if (!origin || origin.id !== e.pointerId) return
        const x = e.clientX - origin.x
        move(Math.abs(x) < Math.abs(e.clientY - origin.y) * 1.5 ? 0 : x)
      }}
      onPointerUp={(e) => {
        const origin = swipe.current
        if (!origin || origin.id !== e.pointerId) return
        cancel()
        const value = pickSwipe(e.clientX - origin.x, e.clientY - origin.y)
        if (value) choose(value)
      }}
      onLostPointerCapture={cancel}
      onPointerCancel={cancel}
    >
      <img
        draggable={false}
        src={path(art)}
        alt={desc(art, zh)}
        style={{ transform: 'translateX(' + Math.max(-36, Math.min(36, drag * 0.35)) + 'px)' }}
      />
      {ready && (
        <span aria-hidden>{ready === 'save' ? (zh ? '收藏' : 'Save') : zh ? '不感兴趣' : 'Hide'}</span>
      )}
    </div>
  )
}

export default function QuickPicks({ zh, items, target, apply }: Props) {
  const [round, show] = useState<Picks | null>(null)
  // Rotation is scoped to this visit to the feed. Closing without confirmation
  // also discards the rotation so that the user can start over.
  const seen = useRef<string[]>([])
  if (!items.length && !round) return null
  const title = zh ? '快速挑选' : 'Quick picks'
  return (
    <>
      <button
        className="outline qp-launch"
        aria-haspopup="dialog"
        onClick={() => show(startPicks(items, target, seen.current))}
      >
        <Layers aria-hidden />
        {title}
      </button>
      {round && (
        <Dialog name="quick-picks" title={title} close={() => show(null)}>
          <PickPanel
            initial={round}
            zh={zh}
            finish={(state) => {
              seen.current = pickHistory(state, seen.current)
              const { saved, hidden } = pickSummary(state)
              show(null)
              if (saved.length || hidden.length) apply(saved, hidden)
            }}
          />
        </Dialog>
      )}
    </>
  )
}

export function PickPanel({
  initial,
  zh,
  finish,
}: {
  initial: Picks
  zh: boolean
  finish: (state: Picks) => void
}) {
  const [state, dispatch] = useReducer(updatePicks, initial)
  const { deck, answers, target, review } = state
  const { saved, hidden, skipped } = pickSummary(state)
  const n = answers.length
  const t = (cn: string, en: string) => (zh ? cn : en)
  const title = useRef<HTMLHeadingElement>(null)
  const choose = (value: Pick) => dispatch({ type: 'choose', value })
  const undo = (
    <button className="textBtn" disabled={!n} onClick={() => dispatch({ type: 'undo' })}>
      <Undo2 aria-hidden />
      {t('撤销上一张', 'Undo last')}
    </button>
  )
  useEffect(() => {
    title.current?.focus()
    if (review) return
    function keys(e: KeyboardEvent) {
      if (
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.repeat ||
        e.defaultPrevented ||
        !(e.target instanceof HTMLElement) ||
        !e.target.closest('dialog.quick-picks[open]')
      )
        return
      const button = controls.find((c) => c.key === e.key)
      if (button || e.key === 'Backspace') {
        e.preventDefault()
        dispatch(button ? { type: 'choose', value: button.pick } : { type: 'undo' })
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [review])

  if (review) {
    return (
      <div className="qp-review">
        <h2 tabIndex={-1} ref={title}>
          {t('确认选择', 'Review picks')}
        </h2>
        <p className="qp-counts" role="status">
          {t('收藏 ', 'Save ')}
          {saved.length}　{t('略过 ', 'Skip ')}
          {skipped}　{t('不感兴趣 ', 'Hide ')}
          {hidden.length}
        </p>
        <div className="qp-list">
          {answers.map((choice, i) => {
            const art = deck[i]
            return (
              <div
                key={art.id}
                role="group"
                aria-label={t('第 ', 'Photo ') + (i + 1) + ' · ' + desc(art, zh)}
              >
                <img src={path(art)} alt={desc(art, zh)} />
                {controls.map(({ pick, icon: Icon, zh: cn, en }) => (
                  <button
                    key={pick}
                    aria-pressed={choice === pick}
                    onClick={() => dispatch({ type: 'edit', index: i, value: pick })}
                  >
                    <Icon aria-hidden />
                    {t(cn, en)}
                  </button>
                ))}
              </div>
            )
          })}
        </div>
        <p>
          {t(
            '确认后将更新收藏和偏好，隐藏不感兴趣的推荐。略过的照片不影响偏好。',
            'Saving or hiding a photo updates your preferences. Hidden photos leave the feed. Skips have no effect on taste.',
          )}
        </p>
        <div className="qp-end">
          {n < deck.length ? (
            <button className="textBtn" onClick={() => dispatch({ type: 'resume' })}>
              {t('继续挑选', 'Continue')} · {n}/{deck.length}
            </button>
          ) : (
            undo
          )}
          <button className="primary" onClick={() => finish(state)}>
            <Check aria-hidden />
            {saved.length + hidden.length
              ? t('确认并更新', 'Apply picks')
              : t('结束本轮', 'Finish round')}
          </button>
        </div>
      </div>
    )
  }
  const art = deck[n]
  const labels = axes(zh)
  const evidence = pickEvidence(art, target)
  return (
    <div className="qp-turn">
      <h2 tabIndex={-1} ref={title}>
        {t('快速挑选', 'Quick picks')}
        <small>
          {n + 1} / {deck.length}
        </small>
      </h2>
      <SwipePhoto key={art.id} art={art} zh={zh} choose={choose} />
      <div className="qp-data">
        <div className="qp-progress" aria-hidden>
          {deck.map((a, i) => (
            <i key={a.id} data-stage={i === n ? 'current' : i < n ? 'done' : 'next'} />
          ))}
        </div>
        <div role="status" aria-atomic>
          <div className="qp-score">
            <span>{t('与当前偏好匹配', 'Preference match')}</span>
            <b>
              {match(art, target)}
              <small> / 100</small>
            </b>
          </div>
          <p className="qp-tags">{desc(art, zh)}</p>
        </div>
        <div className="qp-traits">
          <div>
            <span>{t('八项特征对比', 'Across 8 traits')}</span>
            <span>{t('图片', 'Photo')}</span>
            <span>{t('偏好', 'Taste')}</span>
          </div>
          {evidence.map(({ i, photo, basis }, row) => (
            <div key={i}>
              <span>
                <em>
                  {evidence.length === 1
                    ? t('差距相同', 'Tied')
                    : row === 0
                      ? t('最接近', 'Closest')
                      : t('差距最大', 'Farthest')}
                </em>
                {labels[i].join(' → ')}
              </span>
              <b>{photo}</b>
              <span>{basis}</span>
            </div>
          ))}
        </div>
        <div className="qp-vote">
          {controls.map(({ pick, icon: Icon, zh: cn, en, arrow, key }) => (
            <button key={pick} aria-keyshortcuts={key} onClick={() => choose(pick)}>
              <Icon aria-hidden />
              <span>
                {t(cn, en)} <kbd aria-hidden>{arrow}</kbd>
              </span>
            </button>
          ))}
        </div>
        <p className="qp-tip">
          {t(
            '左滑不感兴趣，右滑收藏。确认后生效。',
            'Swipe left to hide or right to save. Review before applying.',
          )}
        </p>
        <div className="qp-end">
          {undo}
          <button className="textBtn" disabled={!n} onClick={() => dispatch({ type: 'review' })}>
            {t('提前查看选择', 'Review now')}
          </button>
        </div>
      </div>
    </div>
  )
}
