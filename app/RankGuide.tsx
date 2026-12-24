'use client'
import { useState } from 'react'
import { ChevronDown, EyeOff, RefreshCw, ScanSearch } from 'lucide-react'
import type { Art } from '../lib/engine'
import { axes, category, desc, path, tags, label, vectors, workTitle } from '../lib/gallery'
import { nearestClipScores } from '../lib/clipScores'
import { routes, type RankResult, type Focus } from '../lib/rankV3'
import { FeedbackClue } from './Feedback'
import type { FeedbackEvidence } from '../lib/feedbackRank'
import { Dialog } from './ui'
import './rankGuide.css'

const names = (z: boolean) =>
  z
    ? { taste: '画像特征', examples: '相似作品', recent: '近期偏好', discovery: '探索新风格' }
    : {
        taste: 'Profile',
        examples: 'Similar works',
        recent: 'Recent taste',
        discovery: 'Discovery',
      }
const pct = (x: number) => (100 * x).toFixed(1) + '%'
const tone = ['#b54f34', '#728780', '#ba842d', '#807798']
type Shared = { zh: boolean; result: RankResult; classic: boolean }

export function RankGuide({
  zh: z,
  result,
  classic,
  focus,
  pending,
  change,
  update,
}: Shared & {
  focus: Focus
  pending: boolean
  change: (next: Focus) => void
  update: () => void
}) {
  const [expanded, toggle] = useState(false)
  const t = (cn: string, en: string) => (z ? cn : en)
  const { weights, recent, historyDays, liked } = result
  const choices = {
    auto: t('自动平衡', 'Auto'),
    steady: t('仅长期', 'Long term'),
    now: t('偏重近期', 'Recent first'),
  }
  return (
    <section className="r3-guide" aria-label={t('推荐构成', 'Ranking mix')}>
      <div className="r3-head">
        <button className="r3-details" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          <span className="r3-orbit" aria-hidden="true" />
          <strong>{classic ? t('旧版精选', 'Original') : t('多路融合', 'How we rank')}</strong>
          {!classic && (
            <span>
              {weights.recent
                ? t('近期 ', 'Recent ') + pct(weights.recent)
                : t('以长期喜好为准', 'Long-term taste')}
            </span>
          )}
          <ChevronDown size={15} />
        </button>
        {pending && (
          <button className="r3-refresh" onClick={update}>
            <RefreshCw size={14} />
            {t('纳入新浏览', 'Apply new views')}
          </button>
        )}
        <div role="group" className="r3-switch" aria-label={t('偏好时段', 'Time focus')}>
          {(['auto', 'steady', 'now'] as const).map((k) => (
            <button key={k} aria-pressed={focus === k} onClick={() => change(k)}>
              {choices[k]}
            </button>
          ))}
        </div>
      </div>
      {focus === 'now' && !result.trend && (
        <p role="status">
          {t(
            '还没有可用的近期记录。打开几张新作品，再点「纳入新浏览」。',
            'Open a few new works, then apply your views to influence this feed.',
          )}
        </p>
      )}
      {expanded && (
        <div className="r3-expanded">
          {classic ? (
            <p>
              {t(
                '当前使用旧版排序，结合画像与相似作品。切换偏好时段或纳入新浏览后，改用新版，不计入本次排序实验。',
                'Original ranking uses your profile and similar works. Changing the time focus or applying views switches to the new ranking outside this trial.',
              )}
            </p>
          ) : (
            <>
              <div className="r3-bar" aria-hidden="true">
                {routes.map((k, i) => (
                  <span key={k} style={{ width: pct(weights[k]), background: tone[i] }} />
                ))}
              </div>
              <div className="r3-key">
                {routes.map((k, i) => (
                  <span key={k}>
                    <i style={{ background: tone[i] }} />
                    {names(z)[k]} <b>{pct(weights[k])}</b>
                  </span>
                ))}
              </div>
              <p>
                {!liked.length
                  ? t(
                      '基础排序参考画面特征和探索度。你的评价在此基础上调整精选顺序。',
                      'The base order uses visual features and variety. Ratings then refine this order.',
                    )
                  : t(
                      '参考 ' +
                        liked.length +
                        ' 张喜欢的作品，结合色彩、构图和画面内容排序。「探索度」越高，前排越少出现同类作品。',
                      liked.length +
                        ' favorites help us compare color, composition and content. Higher variety reduces similar picks near the top.',
                    )}
              </p>
              {focus === 'steady' ? (
                <p>
                  {t(
                    '本页已忽略近期画像和本次浏览。',
                    'Recent snapshots and session views are off for this page.',
                  )}
                </p>
              ) : (
                <>
                  <p>
                    {t(
                      '本次参考 ' +
                        recent.length +
                        ' 张浏览作品与近 30 天内 ' +
                        historyDays +
                        ' 天的画像。仅取最近 8 张有效浏览，每天取最后一份画像，权重每 7 天减半。',
                      'Using ' +
                        recent.length +
                        ' views and ' +
                        historyDays +
                        ' days of snapshots from the last 30 days. Up to 8 recent eligible views and one snapshot per day. Snapshot weight halves every 7 days.',
                    )}
                  </p>
                  {!!recent.length && (
                    <div className="r3-strip">
                      {recent.map((a) => (
                        <img key={a.id} src={path(a)} alt={desc(a, z)} title={workTitle(a, z)} />
                      ))}
                    </div>
                  )}
                </>
              )}
              <p>
                {t(
                  '打开作品不会打乱此页。纳入新浏览或重新进入后，才会参考本次查看的作品。时段选择仅在本页生效。',
                  'Opening a photo keeps this list in place. Apply your views or revisit the feed to include them. Time focus resets when you leave.',
                )}
              </p>
            </>
          )}
        </div>
      )}
    </section>
  )
}

function nearest(a: Art, candidates: Art[]) {
  if (!candidates.length) return
  const scores = nearestClipScores(
    candidates.map((c) => vectors[c.id]),
    [vectors[a.id]],
  )
  return candidates[scores.indexOf(Math.max(...scores))]
}
function common(a: Art, v: number[], z: boolean) {
  const labels = axes(z)
  return a.v
    .map((x, i) => ({ i, x, overlap: Math.min(Math.abs(x - 0.5), Math.abs(v[i] - 0.5)) }))
    .filter(
      ({ i, x, overlap }) =>
        (x - 0.5) * (v[i] - 0.5) > 0 && overlap >= 0.045 && Math.abs(x - v[i]) < 0.23,
    )
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, 2)
    .map(({ i, x }) => labels[i][x > 0.5 ? 1 : 0])
    .join(' · ')
}
export function RankWhy({
  art,
  zh: z,
  result,
  classic,
  adjusting,
  evidence,
  exploration,
  rate,
  place,
  close,
  hide,
  similar,
}: Shared & {
  art: Art
  adjusting: boolean
  evidence?: FeedbackEvidence
  exploration?: { before: number; after: number; explore: boolean; repeat: boolean }
  rate?: () => void
  place: number
  close: () => void
  hide: () => void
  similar: () => void
}) {
  const t = (cn: string, en: string) => (z ? cn : en)
  const row = result.evidence.get(art.id)
  if (!row) return null
  const source = classic ? 'taste' : row.source
  const recent = source === 'recent' && result.recent.length > 0
  const ref = nearest(art, recent ? result.recent : result.liked)
  const shared = common(art, (source === 'recent' && result.trend) || result.steady, z)
  const adjacent = ref
    ? tags(art)
        .filter((k) => tags(ref).includes(k))
        .map((k) => label(k, z))
        .join(' · ')
    : ''
  const fresh = !result.liked.some((a) => a.cat === art.cat)
  const title = t('为什么推荐这张？', 'Why this pick?')
  return (
    <Dialog title={title} close={close} name="r3-modal">
      <div className="r3-caption">
        {t('当前列表', 'Your feed')} · #{place}
      </div>
      <h2>{title}</h2>
      <div className="r3-pair">
        <figure>
          <img src={path(art)} alt={desc(art, z)} />
          <figcaption>{workTitle(art, z)}</figcaption>
        </figure>
        {ref && (
          <figure>
            <img src={path(ref)} alt={desc(ref, z)} />
            <figcaption>
              {recent
                ? t('近期浏览中最相似', 'Closest view')
                : t('喜欢的作品中最相似', 'Closest favorite')}{' '}
              · {workTitle(ref, z)}
            </figcaption>
          </figure>
        )}
      </div>
      <strong>
        {classic
          ? t('画像与相似作品', 'Profile and similar works')
          : names(z)[source] +
            ' · ' +
            t('该项排名', 'Rank ') +
            ' #' +
            row.ranks[source] +
            ' / ' +
            result.items.length}
      </strong>
      <p>
        {source === 'discovery' && fresh
          ? t(
              '你喜欢的作品中还没有「' + category(art.cat, z) + '」这一类。',
              'Your favorites do not yet include ' + category(art.cat, z) + '. ',
            )
          : null}
        {shared
          ? t(
              (source === 'recent' ? '与近期偏好' : '与长期画像') +
                '相近的特征有「' +
                shared +
                '」。',
              'Shared with your ' +
                (source === 'recent' ? 'recent taste' : 'profile') +
                ' — ' +
                shared +
                '. ',
            )
          : null}
        {adjacent
          ? t('两张图都有「' + adjacent + '」标签。', 'Both works share ' + adjacent + '.')
          : null}
        {!shared &&
          !adjacent &&
          !(source === 'discovery' && fresh) &&
          t(
            '综合比较色彩、构图与画面内容后，这张图排在当前列表第 ' + place + ' 位。',
            'Color, composition and visual content help place this work at #' + place + '.',
          )}
      </p>
      {evidence && <FeedbackClue evidence={evidence} zh={z} />}
      {exploration && (
        <p className="hz32-clue">
          <strong>
            {exploration.explore
              ? t('探索入选', 'Exploration pick')
              : t('探索调整', 'Exploration mix')}{' '}
            · #{exploration.before} → #{exploration.after}
          </strong>
          {exploration.explore
            ? t(
                '为拓展推荐领域，按原排名、画面特征和共同标签选入。',
                'Chosen using its rank, visual traits and shared tags to explore more categories.',
              )
            : exploration.repeat
              ? t('你最近打开过这张作品。', 'You recently opened this work.')
              : null}
        </p>
      )}
      {!classic && (
        <details>
          <summary>{t('查看排序明细', 'View ranking details')}</summary>
          {routes.map(
            (k, i) =>
              result.weights[k] > 0 && (
                <div className="r3-row" key={k}>
                  <span>{names(z)[k]}</span>
                  <span>#{row.ranks[k]}</span>
                  <span className="r3-track">
                    <i style={{ background: tone[i], width: pct(row.contributions[k]) }} />
                  </span>
                  <span>{row.contributions[k].toFixed(3)}</span>
                </div>
              ),
          )}
          <p>
            {t(
              '每行显示单项名次和加权得分。并列取平均名次。得分用于排序，不能解读为喜欢概率。',
              'Each row shows rank and weighted points. Ties use average ranks. Points do not measure the probability of a like.',
            )}
          </p>
          <p>
            {row.repeated && t('已看过，降低优先级。', 'Seen recently, so deprioritized. ')}
            {t('综合排名', 'Combined')} #{row.before} → {t('调整多样性后', 'After variety')} #
            {row.place}
            {evidence &&
              ' → ' +
                t('移除已评作品后', 'Unrated only') +
                ' #' +
                evidence.before +
                ' → ' +
                t('反馈学习后', 'After feedback') +
                ' #' +
                evidence.after}
            {exploration && ' → ' + t('探索调整后', 'After exploration') + ' #' + exploration.after}
            {adjusting && ' → ' + t('微调后', 'After fine-tuning') + ' #' + place}
          </p>
        </details>
      )}
      <div className="r3-actions">
        {rate && (
          <button className="textBtn" onClick={rate}>
            {t('审美反馈', 'Rate details')}
          </button>
        )}
        <button className="outline" onClick={hide}>
          <EyeOff size={16} />
          {t('隐藏这张', 'Hide this')}
        </button>
        <button className="primary" onClick={similar}>
          <ScanSearch size={16} />
          {t('更多类似', 'More like this')}
        </button>
      </div>
    </Dialog>
  )
}
