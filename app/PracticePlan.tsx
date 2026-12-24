'use client'
import { useMemo, useState } from 'react'
import { Check, ChevronDown, Compass, RotateCcw } from 'lucide-react'
import { type Stage, progress, practiceRecord } from '../lib/evolution'
import { axisNames } from '../lib/photoInsights'
import { practice, references, suggestedAxis } from '../lib/stylePractice'
import { byId, path, workTitle } from '../lib/gallery'
import { type Journal, SaveStage } from './StyleRecords'
import { Dialog, type Tools } from './ui'
import { CopyText } from './IdentityCard'
import { styleIdentity } from '../lib/styleIdentity'

export default function PracticePlan({
  side,
  controls,
  temp,
  update,
  tools,
  stage,
  base,
  visible,
  excluded,
  journal,
  after,
}: {
  side: string
  controls: React.ReactNode
  temp?: { axis: number; done: number[] }
  update: (plan: { axis: number; done: number[] }) => void
  tools: Tools
  stage: Stage
  base?: Stage
  visible: string[]
  excluded: string[]
  journal: Journal
  after: (id: string) => void
}) {
  const { zh } = tools
  const t = (a: string, b: string) => (zh ? a : b)
  const { data } = stage
  const record = practiceRecord(stage, journal.records)
  const guest = stage.kind === 'demo'
  const recommended = suggestedAxis(data, base?.data)

  const [proposed, confirm] = useState<number>()
  const [error, warn] = useState(false)
  const { axis, done } = record?.plan ?? temp ?? { axis: recommended, done: [] }
  const plan = practice(data, axis, zh)
  const works = useMemo(
    () => references(data, axis, visible, excluded).map((id) => byId[id]),
    [data, axis, visible.join(), excluded.join()],
  )
  const disabled = !!record && (journal.busy || journal.blocked)
  async function commit(next: number, list: number[]) {
    warn(false)
    const plan = { axis: next, done: list }
    if (record) {
      if (
        !(await journal.commit(
          journal.records.map((r) => (r.id === record.id ? { ...r, plan } : r)),
        ))
      ) {
        warn(true)
        return
      }
    } else update(plan)
    confirm(undefined)
  }
  function setAxis(next: number) {
    if (done.length) confirm(next)
    else void commit(next, [])
  }
  const reset = proposed === axis
  const message = reset
    ? t('重新开始练习？', 'Restart this plan?')
    : t('更换探索方向？', 'Change direction?')
  const caption = [
    plan.title,
    plan.why,
    ...plan.steps.map((s, i) => (done.includes(i) ? '☑ ' : '☐ ') + s.title + ' · ' + s.text),
  ].join('\n\n')
  return (
    <section className="ev-plan">
      <div className="ev-between">
        <h2>{t('个性化探索计划', 'A plan to explore')}</h2>
        <label className="ev-select">
          <Compass />
          <select
            aria-label={t('探索方向', 'Practice focus')}
            disabled={disabled}
            value={axis}
            onChange={(e) => setAxis(Number(e.target.value))}
          >
            {axisNames(zh).map((name, i) => (
              <option key={i} value={i}>
                {name}
                {i === recommended ? t(' · 推荐', ' · Suggested') : ''}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
      </div>
      {controls}
      <div className="ev-practice">
        <div className="ev-brief">
          <p className="ev-muted">
            {side ? side + ' · ' : ''}
            {styleIdentity(data, zh)?.name} · {axisNames(zh)[axis]}
          </p>
          <h3>{plan.title}</h3>
          <p>{plan.why}</p>
          {works.length > 0 && (
            <div className="ev-refs" aria-label={t('参考作品', 'References')}>
              {works.map((art) => (
                <button
                  key={art.id}
                  aria-label={t('查看参考作品 ', 'View reference ') + workTitle(art, zh)}
                  onClick={() => tools.open(art, works)}
                >
                  <img loading="lazy" src={path(art)} alt={workTitle(art, zh)} />
                </button>
              ))}
            </div>
          )}
          <div className="ev-actions">
            <CopyText
              key={caption}
              text={caption}
              zh={zh}
              label={t('复制练习清单', 'Copy exercises')}
            />
            {!!done.length && (
              <button className="textBtn" disabled={disabled} onClick={() => confirm(axis)}>
                <RotateCcw />
                {t('重置进度', 'Reset progress')}
              </button>
            )}
          </div>
        </div>
        <div>
          <div className="ev-between ev-progress">
            <strong aria-live="polite">
              {done.length === 3
                ? t('已完成本轮探索', 'Practice complete')
                : t('练习进度', 'Progress')}{' '}
              · {done.length} / 3
            </strong>
            <progress max="3" value={done.length} aria-label={t('练习进度', 'Progress')} />
          </div>
          {plan.steps.map((step, i) => (
            <label key={i} className="ev-step">
              <input
                type="checkbox"
                checked={done.includes(i)}
                disabled={disabled}
                onChange={() => void commit(axis, progress(done, i))}
              />
              <span>
                <Check />
              </span>
              <span>
                <b>{step.title}</b>
                <span>{step.text}</span>
              </span>
            </label>
          ))}
          <p className="ev-muted">
            {guest
              ? t(
                  '样片练习仅供体验，进度不会写入个人档案。',
                  'Sample exercises are temporary and stay out of your history.',
                )
              : record
                ? stage.kind !== 'archive'
                  ? t(
                      '本组特征与最新档案一致，练习进度会同步保存到该档案。',
                      'This group matches your latest profile. Checked steps are saved to that profile.',
                    )
                  : t(
                      '勾选后自动保存到这份本机档案。',
                      'Checked steps are saved to this profile in your browser.',
                    )
                : t(
                    '当前进度是临时的。保存此阶段后，可在历史档案中继续。',
                    'Progress is temporary. Save this stage to continue later.',
                  )}
          </p>
          {!record && !guest && (
            <SaveStage
              journal={journal}
              initial={stage.stamp}
              data={data}
              scope={stage.scope}
              plan={{ axis, done }}
              after={after}
              zh={zh}
              label={t('保存阶段与进度', 'Save stage and progress')}
            />
          )}
          {error && (
            <p role="alert">
              {t(
                '未保存，请查看页面顶部的图库提示。',
                'Not saved. Check the library notice above.',
              )}
            </p>
          )}
        </div>
      </div>
      {proposed !== undefined && (
        <Dialog title={message} name="ev-dialog" close={() => confirm(undefined)}>
          <h2>{message}</h2>
          <p>
            {t(
              '这会清空本阶段已有的练习进度，其他阶段不受影响。',
              'This clears checked steps for this stage only.',
            )}
          </p>
          <div className="ev-actions">
            <button className="outline" disabled={journal.busy} onClick={() => confirm(undefined)}>
              {t('取消', 'Cancel')}
            </button>
            <button
              className="primary"
              disabled={disabled}
              onClick={() => void commit(proposed, [])}
            >
              {reset ? t('确认重置', 'Reset now') : t('确认更换', 'Change focus')}
            </button>
          </div>
          {error && (
            <p role="alert">
              {t(
                '未能保存，请关闭窗口查看图库提示。',
                'Not saved. Close to check the library notice.',
              )}
            </p>
          )}
        </Dialog>
      )}
    </section>
  )
}
