'use client'

import { useRef, useState } from 'react'
import {
  Aperture,
  Check,
  ChevronDown,
  Circle,
  CircleCheck,
  GalleryHorizontal,
  Heart,
  Images,
  RefreshCw,
  UsersRound,
  ZoomIn,
} from 'lucide-react'
import type { AppState } from '../lib/archive'
import { category, desc, axes, path, workTitle } from '../lib/gallery'
import type { Cat, Art } from '../lib/engine'
import { localDay } from '../lib/edits'
import { growthMap, points, practicePairs, recap, suggestedAxis } from '../lib/growth'
import { metricNames } from '../lib/tasteReport'
import type { Tools } from './ui'
import './growth.css'

type Props = {
  state: AppState
  tools: Tools
  now: number
  explore: (cat: Cat | '') => void
  visit: (
    page:
      'year' | 'changes' | 'weekly' | 'shows' | 'history' | 'dna' | 'space' | 'friends' | 'feed',
  ) => void
  start: () => void
  invite: (ids: string[]) => void
}
const cues = [
  [
    '先看最鲜艳的地方，再看这种颜色占了多大面积。',
    'Find the strongest color. How much of the frame does it fill?',
  ],
  [
    '暂时忽略物体的轮廓，比较画面里的蓝色和橙色。',
    'Look past the shapes. Compare the blues and oranges.',
  ],
  ['眯起眼睛，看看亮部和阴影各占多少。', 'Narrow your eyes. How much space is in light or shadow?'],
  [
    '从主体看到背景，留意细节与空白交替出现的位置。',
    'Trace a path from the subject to the background. Where can the eye rest?',
  ],
  [
    '沿着画面中线看，两边的形状和明暗如何呼应？',
    'Imagine a line down the middle. Do the shapes and shadows echo each other?',
  ],
  [
    '看看材料、色调和光线，哪幅更像一张旧照片？',
    'Look for clues in the materials and light. Which image feels older?',
  ],
  [
    '顺着边缘找一找，哪里像自然生长，哪里像机械加工？',
    'Follow the edges. Which shapes feel grown, and which feel manufactured?',
  ],
  [
    '让目光在画面上停一秒，哪些线条在带着你走？',
    'Pause for a second. Which lines pull your eye into motion?',
  ],
]
export default function Growth(props: Props) {
  // A change to exclusions must retire any newly hidden exercise and its recap.
  return <Practice {...props} key={JSON.stringify([props.state.hidden, props.state.muted ?? []])} />
}
function Practice({ state, tools, now, explore, visit, start, invite }: Props) {
  const { zh: z } = tools
  const t = (cn: string, en: string) => (z ? cn : en)
  const map = growthMap(state, now)
  const { picks, groups, days, covered, milestones } = map
  const [suggestion] = useState(() => ({
    cat: map.suggested,
    axis: suggestedAxis(picks),
    day: localDay(new Date(now)),
  }))
  const [cat, chooseCat] = useState<Cat>(suggestion.cat ?? groups[0].cat)
  const group = groups.find((g) => g.cat === cat)!
  const [axis, focus] = useState(suggestion.axis)
  const [cycle, turn] = useState(0)
  const [pairs, replace] = useState(() => practicePairs(group.works, picks, axis, suggestion.day))
  const [step, move] = useState(0)
  const [answers, mark] = useState<string[]>([])
  const practice = useRef<HTMLDivElement>(null)
  const record = useRef<HTMLElement>(null)
  const { high, low, complete, picks: chosen } = recap(pairs, answers, axis)
  const [review, showReview] = useState(false)
  const pair = pairs[step]
  const answer = pair?.find((a) => a.id === answers[step])
  const gap = answer ? points(answer, axis) - points(pair[answer === pair[0] ? 1 : 0], axis) : 0
  const distance = Math.abs(gap)
  const prints = pairs.flat()
  const label = category(cat, z)
  const names = metricNames(z)
  const ends = axes(z)[axis]
  const day = (at: number) =>
    new Date(at).toLocaleDateString(z ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  const plural = (n: number) => t(n + ' 件', n + (n === 1 ? ' work' : ' works'))
  function reset(nextCat: Cat, nextAxis: number) {
    chooseCat(nextCat)
    focus(nextAxis)
    turn(cycle + 1)
    const items = groups.find((g) => g.cat === nextCat)!.works
    replace(
      practicePairs(
        items,
        picks,
        nextAxis,
        suggestion.day + cycle + 1,
        prints.map((a) => a.id),
      ),
    )
    mark([])
    move(0)
    showReview(false)
  }
  function goTo(index: number) {
    if (index >= pairs.length) showReview(true)
    else {
      move(index)
      showReview(false)
    }
    practice.current?.scrollIntoView({ block: 'nearest' })
  }
  function saveButton(a: Art) {
    const selected = tools.saved.includes(a.id)
    const action = selected ? t('已收藏', 'Saved') : t('收藏', 'Save')
    return (
      <button
        className="gr15-save"
        aria-pressed={selected}
        onClick={() => tools.toggle(a)}
        aria-label={action + ' · ' + desc(a, z)}
      >
        <Heart fill={selected ? 'currentColor' : 'none'} />
        {action}
      </button>
    )
  }
  const dates = days.length
    ? day(days[0]) + (days.length > 1 ? ' – ' + day(days[days.length - 1]) : '')
    : ''
  const steps = [
    {
      name: t('找到偏好', 'First impressions'),
      value: plural(picks.length),
      copy: t(
        '从三件喜欢的作品开始，对照相近的审美风格。',
        'Choose three favorites and compare your closest visual styles.',
      ),
      action: () => visit('dna'),
      link: t('我的 DNA', 'My DNA'),
    },
    {
      name: t('跨界选图', 'Across fields'),
      value: covered + ' / 8',
      copy: t(
        '在四个领域留下选图，再去看看不同题材如何呼应。',
        'Pick from four categories, then see how different subjects relate.',
      ),
      action: () => visit('shows'),
      link: t('逛主题展', 'Exhibitions'),
    },
    {
      name: t('隔日回看', 'A second look'),
      value: t(days.length + ' 天', days.length + (days.length === 1 ? ' day' : ' days')),
      copy: t(
        '在两个不同日期留下有效的审美档案，比较选图变化。',
        'Keep a profile snapshot on two separate dates to compare your picks.',
      ),
      action: days.length ? () => visit('history') : start,
      link: days.length ? t('审美轨迹', 'Taste history') : t('开始测试', 'Take the test'),
    },
  ]
  return (
    <main className="wrap gr15">
      <div className="gr15-intro">
        <div>
          <h1>{t('审美成长', 'My progress')}</h1>
          <button
            className="textBtn dc-shifts"
            style={{ marginRight: 18 }}
            onClick={() => visit('year')}
          >
            {t('年度审美报告', 'Year in review')}
          </button>
          <button className="textBtn dc-shifts" onClick={() => visit('changes')}>
            {t('对比两次审美变化', 'Compare taste shifts')}
          </button>
          <p>
            {picks.length
              ? t(
                  `你喜欢的 ${picks.length} 件作品来自 ${covered} 个领域。选一个领域，试着从不同角度看画面。`,
                  `Your ${picks.length === 1 ? 'favorite comes' : 'picks come'} from ${covered} ${covered === 1 ? 'category' : 'categories'}. Choose a field to see it from a new angle.`,
                )
              : t(
                  '选一个领域，比较两幅作品。哪一幅让你想多看一会儿？',
                  'Choose a category and compare two works. Which would you linger over?',
                )}
          </p>
        </div>
        <button
          className="gr15-record"
          onClick={() => record.current?.scrollIntoView({ block: 'start' })}
        >
          <span>
            {t('探索里程碑', 'Milestones')}　{milestones.filter(Boolean).length} /{' '}
            {milestones.length}
          </span>
          <span className="gr15-marks" aria-hidden>
            {milestones.map((m, i) => (
              <i key={i} data-done={m} />
            ))}
          </span>
        </button>
      </div>

      <div
        className="gr15-domains"
        role="group"
        aria-label={t('选择练习领域', 'Practice category')}
      >
        {groups.map((g) => {
          const preview = g.picks[0] ?? g.works[Math.floor(g.works.length / 2)]
          return (
            <button
              key={g.cat}
              aria-pressed={g.cat === cat}
              onClick={() => {
                if (g.cat !== cat) reset(g.cat, axis)
              }}
              aria-label={category(g.cat, z) + ' · ' + plural(g.picks.length)}
            >
              <span className="gr15-print">
                {preview ? <img src={path(preview)} alt="" /> : <Images />}
              </span>
              <span>
                {category(g.cat, z)}
                <b>{g.picks.length}</b>
              </span>
            </button>
          )
        })}
      </div>
      <div className="gr15-key">
        <span>
          {t(
            '数字为你的选图数。未选过的领域展示图库样图。',
            'Counts show your picks. Empty categories preview a gallery work.',
          )}
        </span>
        {group.picks.length > 0 && (
          <button className="textBtn" onClick={() => tools.open(group.picks[0], group.picks)}>
            <Images />
            {t('查看该领域选图', 'View picks in this field')}
          </button>
        )}
      </div>

      <div className="gr15-practice" ref={practice}>
        <div className="gr15-message">
          <div className="gr15-kicker">
            <Aperture />
            {t('对照练习', 'Looking exercise')} · {label}
          </div>
          <h2>
            {review
              ? t('再看你的选择', 'Your selections')
              : t('哪一张更吸引你？', 'Which draws you in?')}
          </h2>
          {pair && (
            <>
              <label className="gr15-select">
                <select
                  aria-label={t('观察角度', 'Visual trait')}
                  value={axis}
                  onChange={(e) => reset(cat, +e.target.value)}
                >
                  {names.map((name, i) => (
                    <option key={name} value={i}>
                      {name}　{axes(z)[i].join(' / ')}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </label>
              <p aria-live="polite">
                {review
                  ? t(
                      `${chosen.length} 组里，你有 ${high} 次选了相对「${ends[1]}」的画面，${low} 次选了相对「${ends[0]}」的画面。`,
                      `In these pairs, you chose the ${ends[1].toLowerCase()} side ${high} ${high === 1 ? 'time' : 'times'} and the ${ends[0].toLowerCase()} side ${low} ${low === 1 ? 'time' : 'times'}.`,
                    )
                  : cues[axis][z ? 0 : 1]}
              </p>
              <div className="gr15-step">
                <div role="group" aria-label={t('切换练习组', 'Review a pair')}>
                  {pairs.map((_, i) => (
                    <button
                      key={i}
                      disabled={i > answers.length}
                      data-complete={Boolean(answers[i])}
                      aria-current={i === step && !review ? 'step' : undefined}
                      onClick={() => goTo(i)}
                      aria-label={t('第 ' + (i + 1) + ' 组', 'Pair ' + (i + 1))}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
                <button className="textBtn" onClick={() => reset(cat, axis)}>
                  <RefreshCw />
                  {t('换一套', 'New set')}
                </button>
              </div>
            </>
          )}
          {review && complete ? (
            <div className="gr15-actions">
              {prints.length === 6 && (
                <button className="primary" onClick={() => invite(prints.map((a) => a.id))}>
                  <UsersRound />
                  {t('邀请好友选图', 'Invite a friend')}
                </button>
              )}
              {tools.immerse && (
                <button
                  className="textBtn"
                  onClick={() => tools.immerse?.(prints, prints[0], label + ' · ' + names[axis])}
                >
                  <GalleryHorizontal />
                  {t('回看全部作品', 'View the whole set')}
                </button>
              )}
            </div>
          ) : (
            pair && (
              <button className="primary" disabled={!answer} onClick={() => goTo(step + 1)}>
                {step + 1 === pairs.length
                  ? t('回顾选择', 'Review picks')
                  : t('下一组', 'Next pair')}
              </button>
            )
          )}
          {pair && (
            <small>
              {t(
                '练习选择不计入画像。主动收藏会影响推荐。',
                'Practice choices stay out of your profile. Saving a work changes recommendations.',
              )}
            </small>
          )}
        </div>
        {!pair ? (
          <div className="gr15-none">
            <Images />
            <p>
              {t(
                '当前条件下没有可对照的作品。换个领域或观察角度试试。',
                'No contrasting pair is available. Try another category or trait.',
              )}
            </p>
            <button className="outline" onClick={() => explore(cat)}>
              {t('探索这个领域', 'Explore this category')}
            </button>
            {group.works.length > 1 && (
              <button className="textBtn" onClick={() => reset(cat, (axis + 1) % names.length)}>
                {t('换一个观察角度', 'Change trait')}
              </button>
            )}
          </div>
        ) : review && complete ? (
          <div className="gr15-panel">
            <div
              className="gr15-final"
              style={{ gridTemplateColumns: 'repeat(' + chosen.length + ',minmax(0,1fr))' }}
            >
              {chosen.map((art) => (
                <div key={art.id}>
                  <button className="gr15-recap-photo" onClick={() => tools.open(art, chosen)}>
                    <img src={path(art)} alt={desc(art, z)} />
                  </button>
                  <p>{workTitle(art, z)}</p>
                  {saveButton(art)}
                </div>
              ))}
            </div>
            <p className="gr15-foot">
              {t(
                '仅对照本套练习。点组号可以回看或改选。',
                'Only this exercise is summarized. Select a pair to revisit your choice.',
              )}
            </p>
          </div>
        ) : (
          <div className="gr15-panel">
            <div
              className="gr15-pair"
              role="group"
              aria-label={t('选择喜欢的作品', 'Choose a work')}
            >
              {pair.map((art) => {
                const selected = answer === art
                const n = points(art, axis)
                return (
                  <div key={art.id} data-on={selected}>
                    <button
                      className="gr15-choose"
                      aria-pressed={selected}
                      onClick={() =>
                        mark((old) => {
                          const next = old.slice()
                          next[step] = art.id
                          return next
                        })
                      }
                    >
                      <img alt={desc(art, z)} src={path(art)} />
                      {selected && (
                        <span>
                          <Check />
                        </span>
                      )}
                    </button>
                    <div className="gr15-caption">
                      <button
                        className="gr15-zoom"
                        onClick={() => tools.open(art, pair)}
                        aria-label={t('查看大图', 'View image') + ' · ' + desc(art, z)}
                      >
                        <ZoomIn />
                        <span>{workTitle(art, z)}</span>
                      </button>
                      {answer && saveButton(art)}
                    </div>
                    {answer && (
                      <div className="gr15-gauge" aria-label={names[axis] + ' ' + n}>
                        <div>
                          <span>{ends[0]}</span>
                          <b>{n}</b>
                          <span>{ends[1]}</span>
                        </div>
                        <div className="gr15-track">
                          <i style={{ left: n + '%' }} />
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <p className="gr15-foot" role="status">
              {answer
                ? t(
                    `你选的这张在「${names[axis]}」上${gap > 0 ? '高' : '低'} ${distance} 点。`,
                    `Your choice is ${distance} ${distance === 1 ? 'point' : 'points'} ${gap > 0 ? 'higher' : 'lower'} on ${names[axis].toLowerCase()}.`,
                  ) +
                  ' ' +
                  (axis < 5
                    ? t('数值来自图像统计。', 'Values come from image statistics.')
                    : t('数值由图像模型估计。', 'Values are model estimates.'))
                : t('点选图片，看看这两幅作品的差异。', 'Pick an image to reveal the difference.')}
            </p>
          </div>
        )}
      </div>

      <section className="gr15-trail" ref={record}>
        <h2>{t('探索里程碑', 'Milestones')}</h2>
        <div className="gr15-steps">
          {steps.map((m, i) => (
            <div key={m.name}>
              <div className="gr15-marker" data-done={milestones[i]}>
                {milestones[i] ? <CircleCheck /> : <Circle />}
                <span>{milestones[i] ? t('已达成', 'Reached') : t('探索中', 'In progress')}</span>
                <b>{m.value}</b>
              </div>
              <h3>{m.name}</h3>
              <p>{m.copy}</p>
              <button className="textBtn" onClick={m.action}>
                {m.link}
              </button>
            </div>
          ))}
        </div>
        <p className="gr15-foot">
          {t(
            '只统计最近一次完成测试时选中的作品、收藏和计入偏好的灵感板，重复作品只计一次。排除已隐藏的作品与屏蔽风格。日期按本地有效档案去重。',
            'Counts include picks from your latest completed test, favorites and boards included in your taste. Each work counts once. Hidden works and muted styles are excluded. Only distinct local dates with a usable record count.',
          )}
          {dates && ' ' + dates}
        </p>
      </section>
    </main>
  )
}
