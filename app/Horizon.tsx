'use client'

import { useMemo, useRef, useState } from 'react'
import { ArrowRight, ChartNoAxesColumn, Check, Compass, RefreshCw, X } from 'lucide-react'
import type { Art, Cat } from '../lib/engine'
import type { Entry } from '../lib/archive'
import { all, category, path, workTitle } from '../lib/gallery'
import { eligible } from '../lib/recipes'
import { rankV3 } from '../lib/rankV3'
import { withoutRatedViews } from '../lib/feedbackView'
import { learnFeed } from '../lib/feedbackRank'
import {
  exploreFeed,
  exploring,
  samePlan,
  standard,
  suggested,
  visibleIds,
  type HorizonPrefs,
} from '../lib/horizonSettings'
import type { FeedbackActions } from './Feedback'
import type { useHorizon } from './useHorizon'
import Bridges from './Bridges'
import './horizon.css'

type Props = {
  zh: boolean
  actions: FeedbackActions
  settings: ReturnType<typeof useHorizon>
  positive: Art[]
  target: number[]
  hidden: string[]
  muted: string[]
  seen: string[]
  history: Entry[]
  recentIds: string[]
  visits: string[]
  feed: () => void
  inspect: (a: Art, list?: Art[]) => void
  evaluate: () => void
}
export default function Horizon({
  zh: z,
  actions,
  settings,
  positive,
  target,
  hidden,
  muted,
  seen,
  history,
  recentIds,
  visits,
  feed,
  inspect,
  evaluate,
}: Props) {
  const t = (cn: string, en: string) => (z ? cn : en)
  const [draft, set] = useState<HorizonPrefs | null>(null)
  const [original, show] = useState(false)
  const [sample, refresh] = useState(recentIds)
  const controls = useRef<HTMLElement>(null)
  const plan = draft ?? (exploring(settings.prefs) ? settings.prefs : suggested)
  const pending = sample.join(',') !== recentIds.join(',')
  const applied = samePlan(plan, settings.prefs)
  const entries = actions.store.memory.enabled ? actions.available : undefined
  const personal = positive.length > 0 || !!entries?.length
  const baseline = useMemo(() => {
    const now = Date.now()
    const ranked = rankV3({
      pool: all,
      target,
      positive: eligible(positive, hidden, muted),
      exclude: [...hidden, ...seen, ...positive.map((a) => a.id)],
      muted,
      history,
      recentIds: withoutRatedViews(sample, entries ?? []),
      diversity: 0.35,
      now,
    })
    return entries?.length ? learnFeed(ranked.items, entries, now).items : ranked.items
  }, [
    target.join(','),
    positive.map((a) => a.id).join(','),
    hidden.join(','),
    muted.join(','),
    seen.join(','),
    history,
    sample,
    entries,
  ])
  const { likes, ranking: r } = useMemo(
    () => exploreFeed(baseline, positive, visits, sample, hidden, muted, plan),
    [baseline, visits, sample, plan],
  )
  const works = (original ? baseline : r.items).slice(0, 10)
  function change(next: HorizonPrefs) {
    set(next)
    show(false)
  }
  function choose(focus?: Cat) {
    change({ ...plan, focus, ratio: focus && plan.ratio === 0 ? 1 : plan.ratio })
    if (focus)
      actions.notify(
        category(focus, z) +
          (plan.ratio === 0
            ? t(' · 已预留 1 个探索名额，应用后生效', ' · One slot reserved in preview')
            : t(' · 已更新预览，应用后生效', ' · Preview updated. Apply to use it.')),
      )
  }
  function save(next: HorizonPrefs) {
    change(next)
    const ok = settings.apply(next)
    actions.notify(
      !ok
        ? t('仅本次会话生效，无法写入浏览器。', 'Session only. Browser storage unavailable.')
        : exploring(next)
          ? t('已应用到本机精选', 'Applied to For you on this device')
          : t('已恢复原排序', 'Original ranking restored'),
    )
  }
  const explanation = {
    sparse: t(
      '喜欢的作品少于 3 张，先试 2 个探索名额。',
      'Fewer than three likes. Start with room for two discoveries.',
    ),
    narrow: t(
      '原推荐集中在少数领域，最多加入 3 张。',
      'Limited variety in the original list. Try up to three discoveries.',
    ),
    balanced: t(
      '原推荐覆盖 5–6 个领域，最多加入 2 张。',
      'The original list covers 5–6 categories. Try up to two discoveries.',
    ),
    broad: t(
      '原推荐已覆盖至少 7 个领域，最多加入 1 张。',
      'At least seven categories are already present. Try one discovery.',
    ),
    manual:
      plan.ratio === 0
        ? t('不主动加入探索作品。', 'No exploration slots.')
        : t(
            '前 10 张里最多加入 ' + r.quota + ' 张。',
            'Up to ' + r.quota + ' discoveries in the first ten.',
          ),
  }[r.reason]
  const label = (p: HorizonPrefs) =>
    [
      p.ratio === 'auto'
        ? t('自动探索', 'Auto')
        : p.ratio
          ? p.ratio * 10 + '%'
          : t('不探索', 'No slots'),
      p.focus ? category(p.focus, z) : null,
      p.suppress ? t('减少重复', 'Fewer repeats') : null,
    ]
      .filter(Boolean)
      .join(' · ')
  return (
    <main className="wrap inner hz32">
      <header className="hz32-top">
        <div>
          <h1>{t('审美探索', 'Explore your taste')}</h1>
          <p>
            {personal
              ? t(
                  '从喜欢的色彩、光影和构图出发，发现较少接触的领域。',
                  'Find familiar palettes, light and compositions in less familiar categories.',
                )
              : t(
                  '先试试不同的探索比例。选出 3 张喜欢的作品后，就能按你的偏好探索。',
                  'Preview the mix, then pick three works to personalize it.',
                )}
          </p>
        </div>
        <button className="outline" onClick={feed}>
          {personal ? t('查看精选', 'For you') : t('选 3 张看推荐', 'Pick 3 images')}
          <ArrowRight size={17} />
        </button>
      </header>
      <section
        className="hz32-layout"
        ref={controls}
        aria-label={t('探索方案', 'Exploration settings')}
      >
        <div className="hz32-controls">
          <h2>
            <Compass aria-hidden />
            {t('探索比例', 'Exploration mix')}
          </h2>
          <div className="hz32-options" role="group" aria-label={t('探索比例', 'Exploration mix')}>
            {(['auto', 0, 1, 2, 3] as const).map((x) => (
              <button
                key={x}
                aria-pressed={x === plan.ratio}
                onClick={() =>
                  change({ ...plan, ratio: x, focus: x === 0 ? undefined : plan.focus })
                }
              >
                {x === 'auto' ? t('自动', 'Auto') : x * 10 + '%'}
              </button>
            ))}
          </div>
          <p>
            {explanation}{' '}
            {plan.ratio !== 0 && t('没有合适的作品时会少选。', 'Fewer if good matches run out.')}
          </p>
          {plan.focus && (
            <button
              className="hz32-focus"
              onClick={() => choose(undefined)}
              aria-label={t('取消优先领域', 'Clear category preference')}
            >
              {t('优先探索', 'Prioritize')} · {category(plan.focus, z)} <X size={15} />
            </button>
          )}
          <button
            className="hz32-switch"
            role="switch"
            aria-checked={plan.suppress}
            onClick={() => change({ ...plan, suppress: !plan.suppress })}
          >
            {t('减少重复', 'Fewer repeats')}
            <i aria-hidden />
          </button>
          <p>
            {t(
              '将最近打开过的作品后移，尽量错开画面相似的同类作品。',
              'Move previously opened works down and separate visually similar works in the same category.',
            )}
          </p>
          <div className="hz32-apply">
            <button className="primary" disabled={applied} onClick={() => save(plan)}>
              {applied ? (
                <>
                  <Check size={17} />
                  {t('已应用', 'Applied')}
                </>
              ) : (
                t('应用到精选', 'Apply to For you')
              )}
            </button>
            <button
              className="textBtn"
              disabled={!exploring(plan) && !exploring(settings.prefs)}
              onClick={() => save(standard)}
            >
              {t('恢复原排序', 'Restore original')}
            </button>
          </div>
          <p role="status">
            {settings.temporary ? t('仅本次会话', 'Session only') : t('本机精选', 'Current mix')} ·{' '}
            {exploring(settings.prefs) ? label(settings.prefs) : t('原排序', 'Original')}
          </p>
        </div>
        <div className="hz32-preview">
          <div className="hz32-head">
            <h2>{personal ? t('精选预览', 'For you preview') : t('探索预览', 'Preview')}</h2>
            <div className="hz32-tabs">
              {[true, false].map((v) => (
                <button key={String(v)} aria-pressed={original === v} onClick={() => show(v)}>
                  {v ? t('原排序', 'Original') : t('调整后', 'Adjusted')}
                </button>
              ))}
            </div>
          </div>
          {works.length ? (
            <>
              <div className="hz32-images">
                {works.map((a, i) => {
                  const e = r.evidence.get(a.id)!
                  const badge =
                    !original && e.explore ? t('探索', 'New') : e.repeat ? t('看过', 'Seen') : ''
                  return (
                    <button
                      key={a.id}
                      title={workTitle(a, z)}
                      onClick={() => inspect(a, works)}
                      aria-label={
                        '#' +
                        (i + 1) +
                        ' ' +
                        category(a.cat, z) +
                        ' · ' +
                        workTitle(a, z) +
                        ' ' +
                        badge
                      }
                    >
                      <img src={path(a)} alt="" />
                      {badge && <b className={e.explore ? 'hz32-flag' : ''}>{badge}</b>}
                      <span>
                        <small>{String(i + 1).padStart(2, '0')}</small> {category(a.cat, z)}
                      </span>
                    </button>
                  )
                })}
              </div>
              <div className="hz32-metrics" aria-live="polite">
                <div>
                  {t('覆盖领域', 'Categories')}{' '}
                  <strong>
                    {r.domainsBefore} → {r.domainsAfter}
                  </strong>
                </div>
                <div>
                  {t('看过的作品', 'Seen works')}{' '}
                  <strong>
                    {r.repeatsBefore} → {r.repeatsAfter}
                  </strong>
                </div>
                <div>
                  {t('探索入选 / 上限', 'Filled / limit')}{' '}
                  <strong>
                    {r.inserted} / {r.quota}
                  </strong>
                </div>
              </div>
            </>
          ) : (
            <p>
              {t(
                '暂无可推荐作品。可在精选中调整隐藏设置。',
                'No eligible works. Review hidden styles in For you.',
              )}
            </p>
          )}
          {plan.focus &&
            !r.items.some((a) => a.cat === plan.focus && r.evidence.get(a.id)?.explore) && (
              <p>
                {t(
                  '该领域暂无合适的新入选作品，其他领域仍可补位。',
                  'No new match for that category. Other categories can fill unused slots.',
                )}
              </p>
            )}
          {pending && (
            <button className="textBtn hz32-refresh" onClick={() => refresh(recentIds)}>
              <RefreshCw size={16} />
              {t('纳入新浏览', 'Include new views')}
            </button>
          )}
        </div>
      </section>
      <div className="hz32-notes">
        <p>
          {t(
            '对比本机全领域精选的前 ' +
              works.length +
              ' 张。已纳入生效中的反馈，不含手动微调。浏览记录取地图足迹和本次会话合并去重后的末 40 张。',
            'Comparing the first ' +
              works.length +
              ' local picks across all categories, with active feedback and before manual tuning. Seen works use the last 40 distinct map and session opens.',
          )}
        </p>
        <button className="textBtn" onClick={evaluate}>
          <ChartNoAxesColumn size={17} />
          {t('查看探索评测', 'Explore the study')}
        </button>
      </div>
      <Bridges
        zh={z}
        positive={likes}
        viewed={visibleIds([...visits, ...recentIds], hidden, muted)}
        seen={visibleIds(seen, hidden, muted)}
        items={baseline}
        focus={plan.focus}
        choose={choose}
        open={inspect}
        rate={actions.edit}
      />
      <div className="hz32-bottom">
        <button
          className="outline"
          onClick={() => controls.current?.scrollIntoView({ block: 'start' })}
        >
          {t('查看探索预览', 'Review preview')}
          <ArrowRight size={16} />
        </button>
      </div>
    </main>
  )
}
