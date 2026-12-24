'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Download, ScanEye, Undo2 } from 'lucide-react'
import type { Art } from '../lib/engine'
import { desc, path } from '../lib/gallery'
import {
  beginTrial,
  trialPool,
  trialPreview,
  trialReport,
  trialStep,
  type BlindPick,
  type Trial,
  type TrialPhoto,
} from '../lib/blindTrial'
import { Dialog } from './ui'
import './blindTrial.css'

type Props = { zh: boolean; left: Art[]; right: Art[] }
type Action = BlindPick | 'undo' | 'reveal'
type Report = NonNullable<ReturnType<typeof trialReport>>

function download(report: Report) {
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'TasteDNA-blind-trial.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}

export default function BlindTrial(props: Props) {
  // Restart only on a different shortlist. UI language changes keep the exact
  // same photos, assignments and interactions.
  const ids = [props.left, props.right].map((list) => list.slice(0, 10).map((art) => art.id))
  return <TrialLaunch key={JSON.stringify(ids)} {...props} />
}

function TrialLaunch({ zh, left, right }: Props) {
  const [trial, show] = useState<Trial | null>(null)
  const [visible, toggle] = useState(false)
  const t = (cn: string, en: string) => (zh ? cn : en)
  const pool = trialPool(left, right)
  const cover = trialPreview(left, right, pool)
  const { hybrid, multi, shared, pairs } = pool
  const n = pairs.length
  const [a, b] = [hybrid, multi].sort((x, y) => x - y)
  const sizes =
    a === b
      ? t('两份推荐各取前 ' + a + ' 张', 'Top ' + a + ' from each list')
      : t('两份推荐各有 ' + a + ' 张、' + b + ' 张', 'Lists of ' + a + ' and ' + b + ' photos')
  const summary = sizes + t('，重合 ' + shared + ' 张。', ' · ' + shared + ' in common. ')
  const title = t('推荐盲选', 'Blind comparison')
  const result = trial && trialReport(trial)
  const step = (action: Action) => show((old) => old && trialStep(old, action))
  return (
    <section className="bt-launch" aria-label={title}>
      <div>
        <h2>{title}</h2>
        <p>
          {!a
            ? t(
                '可推荐的作品太少，暂时无法配对。',
                'There are too few eligible photos to form pairs.',
              )
            : !n
              ? summary +
                t('没有可配对的差异作品，本次无需盲选。', 'No unique pairs to compare this time.')
              : summary +
                t(
                  '将两边独有的作品按排名配成 ' + n + ' 组，随机安排顺序和左右位置。',
                  'Exclusive picks form ' +
                    n +
                    ' rank-matched pair' +
                    (n === 1 ? '' : 's') +
                    '. Order and sides are randomized.',
                )}
        </p>
        {n > 0 && (
          <>
            <button
              type="button"
              className="primary"
              aria-haspopup="dialog"
              onClick={() => {
                if (!trial) show(beginTrial(pool))
                toggle(true)
              }}
            >
              <ScanEye aria-hidden />
              {result
                ? t('查看本轮结果', 'View results')
                : trial
                  ? t('继续盲选', 'Resume') + ' · ' + trial.picks.length + '/' + n
                  : t('开始盲选', 'Start comparison')}
            </button>
            <small>
              {t(
                '选择只留在当前页，不会更新个人画像。',
                'Choices stay on this page and leave your profile unchanged.',
              )}
            </small>
          </>
        )}
      </div>
      {cover.length > 0 && (
        <div className="bt-cover" aria-hidden="true">
          {cover.map((art) => (
            <img alt="" key={art.id} src={path(art)} />
          ))}
        </div>
      )}
      {trial && visible && (
        <Dialog name="bt-dialog" title={title} close={() => toggle(false)}>
          <TrialPanel trial={trial} zh={zh} step={step} />
        </Dialog>
      )}
    </section>
  )
}

export function TrialPanel({
  trial,
  zh,
  step,
}: {
  trial: Trial
  zh: boolean
  step: (action: Action) => void
}) {
  const n = trial.picks.length
  const current = trial.pairs[n]
  const report = trialReport(trial)
  const t = (cn: string, en: string) => (zh ? cn : en)
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
    title.current?.closest('dialog')?.scrollTo(0, 0)
  }, [n, trial.revealed])
  useEffect(() => {
    const dialog = title.current?.closest('dialog')
    if (!dialog || trial.revealed) return
    function key(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented) return
      if (e.key === 'Backspace' || (current && (e.key === '1' || e.key === '2'))) {
        e.preventDefault()
        step(e.key === '1' ? 'left' : e.key === '2' ? 'right' : 'undo')
      }
    }
    dialog.addEventListener('keydown', key)
    return () => dialog.removeEventListener('keydown', key)
  }, [step, current, trial.revealed])
  const armName = (arm: TrialPhoto['arm']) =>
    arm === 'hybrid' ? t('旧版混合', 'Original blend') : t('多兴趣', 'Multi-interest')
  const decision = (pick: BlindPick) =>
    ({
      tie: t('打平', 'Tie'),
      skip: t('跳过', 'Skip'),
      left: t('左图', 'Left'),
      right: t('右图', 'Right'),
    })[pick]
  if (report) {
    return (
      <div className="bt-reveal">
        <h2 tabIndex={-1} ref={title}>
          {t('你的盲选结果', 'Your results')}
        </h2>
        <div className="bt-stats">
          {(['hybrid', 'multi', 'tie', 'skip'] as const).map((key) => (
            <div key={key}>
              <span>{key === 'tie' || key === 'skip' ? decision(key) : armName(key)}</span>
              <b>{report.counts[key]}</b>
            </div>
          ))}
        </div>
        <p>
          {t(
            '共 ' +
              n +
              ' 组，明确偏好其中一张的有 ' +
              report.decisive +
              ' 组。本次只比较两份推荐有差异的部分，不能推断整体表现。',
            'You chose a side in ' +
              report.decisive +
              ' of ' +
              n +
              ' pairs. This small set of different picks cannot establish overall performance.',
          )}
        </p>
        <div className="bt-breakdown">
          <div>
            <span>{t('左图来源', 'Left source')}</span>
            <span>{t('右图来源', 'Right source')}</span>
            <span>{t('选择', 'Choice')}</span>
          </div>
          {trial.pairs.map((pair, i) => (
            <div key={pair.left.art.id}>
              {(['left', 'right'] as const).map((side) => {
                const photo = pair[side]
                return (
                  <div key={side} className="bt-source" data-choice={trial.picks[i] === side}>
                    <img alt={desc(photo.art, zh)} src={path(photo.art)} />
                    <span>
                      {armName(photo.arm)} <small>#{photo.rank}</small>
                    </span>
                    {trial.picks[i] === side && <Check aria-hidden />}
                  </div>
                )
              })}
              <span>{decision(trial.picks[i])}</span>
            </div>
          ))}
        </div>
        <div className="bt-save">
          <span>
            {t(
              '文件包含图号、排名、来源和本轮选择。',
              'Includes paired IDs, ranks, sources and choices.',
            )}
          </span>
          <button className="primary" onClick={() => download(report)}>
            <Download aria-hidden />
            {t('导出本轮 JSON', 'Export JSON')}
          </button>
        </div>
      </div>
    )
  }
  const undo = (
    <button className="textBtn" onClick={() => step('undo')} disabled={!n}>
      <Undo2 aria-hidden />
      {t('撤销上一组', 'Undo last')}
    </button>
  )
  if (!current)
    return (
      <div className="bt-confirm">
        <h2 tabIndex={-1} ref={title}>
          {t('已完成 ' + n + ' 组', 'All ' + n + ' answered')}
        </h2>
        <p>
          {t(
            '揭晓后无法修改本次答案。现在可以撤销，或关闭窗口稍后查看。',
            'You can still undo a choice or close this window. Revealing the sources locks your answers.',
          )}
        </p>
        <div>
          {undo}
          <button className="primary" onClick={() => step('reveal')}>
            {t('揭晓结果', 'Reveal results')}
          </button>
        </div>
      </div>
    )
  return (
    <div className="bt-round">
      <h2 ref={title} tabIndex={-1}>
        {t('你更喜欢哪一张？', 'Which do you prefer?')}{' '}
        <small>
          {n + 1} / {trial.pairs.length}
        </small>
      </h2>
      <div className="bt-progress" aria-hidden="true">
        {trial.pairs.map((_, i) => (
          <i key={i} data-phase={n === i ? 'now' : i < n ? 'done' : 'next'} />
        ))}
      </div>
      <div className="bt-pair" key={n}>
        {(['left', 'right'] as const).map((side, i) => {
          const card = current[side]
          const pick = t(i ? '选右图' : '选左图', i ? 'Choose right' : 'Choose left')
          return (
            <button
              key={side}
              aria-label={pick}
              aria-keyshortcuts={String(i + 1)}
              onClick={(e) => {
                if (e.detail <= 1) step(side)
              }}
            >
              <img src={path(card.art)} alt={desc(card.art, zh)} draggable={false} />
              <span>
                {pick} <kbd>{i + 1}</kbd>
              </span>
            </button>
          )
        })}
      </div>
      <div className="bt-vote">
        {undo}
        <button className="outline" onClick={() => step('tie')}>
          {t('差不多', 'Tie')}
        </button>
        <button className="outline" onClick={() => step('skip')}>
          {t('跳过', 'Skip')}
        </button>
      </div>
    </div>
  )
}
