'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronDown,
  Compass,
  Download,
  GraduationCap,
  MapPinned,
  NotebookPen,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import type { Art } from '../lib/engine'
import { byId, path, workTitle } from '../lib/gallery'
import { islandOf, islandTitle } from '../lib/islands'
import { campReflection, lessonCopy } from '../lib/campCourse'
import {
  allIds,
  countDone,
  goals,
  isCorrect,
  maxRuns,
  missingDays,
  newRound,
  repair,
  retune,
  summarize,
  type Journal,
  type Round,
} from '../lib/campJournal'
import type { Goal } from '../lib/campPlan'
import { dateKey } from '../lib/calendar'
import { Dialog, type Tools } from './ui'
import { Practice } from './CampPractice'
import CampPrint from './CampPrint'
import CampArchive from './CampArchive'
import './camp.css'

type Props = {
  tools: Tools
  items: Art[]
  likes: string[]
  seen: string[]
  today: number
  journal: Journal
  status: 'local' | 'blocked' | 'conflict'
  replace: (next: Journal) => void
  lesson?: number
  assignment?: (day?: number) => void
  advisor?: () => void
  atlas: () => void
  save: (ids: string[], title: string, note: string, book: boolean) => void
}
const trans = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const goalNames = (zh: boolean) =>
  zh ? ['均衡探索', '深入偏好', '拓展视野'] : ['Balanced', 'Familiar', 'Explore']
const pad = (n: number) => String(n).padStart(2, '0')

function CourseList({
  round,
  active,
  zh,
  jump,
  today,
  atlas,
}: {
  round: Round
  active: number
  zh: boolean
  jump: (n: number) => void
  today: number
  atlas: () => void
}) {
  const t = trans(zh),
    s = summarize(round)
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = strip.current
    const current = row?.querySelector<HTMLButtonElement>('[aria-current="step"]')
    if (!row || !current || row.clientWidth >= row.scrollWidth) return
    const rect = current.getBoundingClientRect()
    const bounds = row.getBoundingClientRect()
    if (rect.left < bounds.left || rect.right > bounds.right)
      row.scrollLeft += rect.left - bounds.left - (bounds.width - rect.width) / 2
  }, [active, zh])
  const todayCount = round.answers.filter((p) => p.date === dateKey(today)).length
  return (
    <aside className="ct-list" aria-label={t('七日课表', 'Lesson schedule')}>
      <div className="ct-line ct-progress">
        <h3>{t('训练进度', 'Progress')}</h3>
        <span>{s.done} / 7</span>
      </div>
      <div className="ct-dots" aria-hidden>
        {round.answers.map((p, i) => (
          <i key={i} data-done={!!p.answer} />
        ))}
      </div>
      <p>
        {t(
          '今天完成 ' + todayCount + ' 课 · 已练习 ' + s.days + ' 天',
          todayCount + ' today · ' + s.days + ' practice ' + (s.days === 1 ? 'day' : 'days'),
        )}
      </p>
      <div className="ct-days" ref={strip}>
        {round.plan.map((d, i) => {
          const p = round.answers[i],
            copy = lessonCopy(i, zh)
          const state = p.answer
            ? t('已完成', 'Complete')
            : p.pick
              ? t('待辨析', 'Compare')
              : active === i
                ? t('进行中', 'Active')
                : t('未开始', 'Not started')
          return (
            <button
              key={i}
              onClick={() => jump(i)}
              aria-current={active === i ? 'step' : undefined}
              aria-label={
                t('第 ' + (i + 1) + ' 课 ', 'Lesson ' + (i + 1) + ' ') + copy.title + ' · ' + state
              }
            >
              <span>{pad(i + 1)}</span>
              <img alt="" src={path(byId[p.pick ?? d.pick[0]])} />
              <strong>{copy.title}</strong>
              <small>{copy.short}</small>
              {p.answer ? <CheckCircle2 /> : p.pick ? <i /> : null}
            </button>
          )
        })}
      </div>
      {s.done === 7 && (
        <button className="primary ct-summary" onClick={() => jump(7)}>
          <GraduationCap />
          {t('结营报告', 'Completion report')}
        </button>
      )}
      <button className="ct-link ct-map" onClick={atlas}>
        <MapPinned />
        {t('打开审美探索地图', 'Open taste atlas')}
      </button>
    </aside>
  )
}

function Report({
  round,
  tools,
  jump,
  save,
  start,
  archived,
}: {
  round: Round
  tools: Tools
  jump: (n: number) => void
  save: Props['save']
  start: () => void
  archived: boolean
}) {
  const { zh } = tools,
    t = trans(zh),
    s = summarize(round)
  const [card, print] = useState(false)
  const details = campReflection(s.picks, s.others, zh)
  const count = new Set(s.picks.map(islandOf)).size
  const ids = s.picks.map((a) => a.id)
  const handsOn = round.answers.filter((p) => p.practice).length
  return (
    <section className="ct-report">
      <div className="ct-line">
        <span className="ct-done">
          <GraduationCap />
          {t('结营报告', 'Completion report')}
        </span>
        <span>{s.dates.length === 1 ? s.dates[0] : s.dates[0] + ' – ' + s.dates.at(-1)}</span>
      </div>
      <h2>{details.title}</h2>
      <p>{details.body}</p>
      <div className="ct-prints">
        {s.picks.map((a, i) => (
          <button
            key={i}
            aria-label={t('查看选图 ', 'View pick ') + (i + 1) + ' · ' + workTitle(a, zh)}
            title={workTitle(a, zh)}
            onClick={() => tools.open(a, s.picks)}
          >
            <img src={path(a)} alt={workTitle(a, zh)} />
            <span>
              {a.palette.slice(0, 4).map((c, j) => (
                <i key={j} style={{ background: c }} />
              ))}
            </span>
          </button>
        ))}
      </div>
      <div className="ct-stat">
        {[
          [s.days, t('练习天数', 'Practice days')],
          [count, t('选图风格区', 'Regions')],
          [s.correct + ' / 7', t('辨析初答正确', 'Correct first tries')],
          [handsOn + ' / 7', t('拍摄练习', 'Photo exercises')],
        ].map(([n, label]) => (
          <div key={label}>
            <b>{n}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="ct-flex">
        <button className="primary" onClick={() => print(true)}>
          <Download />
          {t('导出结营卡', 'Export card')}
        </button>
        <button
          className="outline"
          onClick={() =>
            save(
              [...new Set(ids)],
              t('七日选图', 'Seven picks') + ' · ' + s.dates.at(-1),
              details.title,
              false,
            )
          }
        >
          <BookMarked />
          {t('存入灵感板', 'Save to board')}
        </button>
        {!archived && (
          <button className="ct-link" onClick={start}>
            <RefreshCw />
            {t('再练一轮', 'New round')}
          </button>
        )}
      </div>
      <div className="ct-recap">
        <h3>
          {s.misses.length
            ? t('回看辨析题', 'Review comparisons')
            : t('七道辨析题全部答对', 'All seven comparisons correct')}
        </h3>
        <p>
          {s.misses.length
            ? t(
                '点开课程回看作品和初答。复练不改变首次成绩。',
                'Reopen a lesson to review the first answer. Retrying does not change the result.',
              )
            : t(
                '可以换一组作品，试试不同主题下的判断。',
                'Try a new set of images and subjects next time.',
              )}
        </p>
        <div className="ct-flex">
          {s.misses.map((i) => (
            <button className="outline" key={i} onClick={() => jump(i)}>
              {round.answers[i].reviewed && <Check />}
              {lessonCopy(i, zh).title}
            </button>
          ))}
        </div>
      </div>
      <h3>
        <Compass />
        {t('下次试试', 'Try next')}
      </h3>
      <p>{details.next}</p>
      {round.answers.some((a) => a.note?.trim()) && (
        <div className="ct-recap">
          <h3>
            <NotebookPen />
            {t('我的观察笔记', 'My notes')}
          </h3>
          {round.answers.map((a, i) =>
            a.note?.trim() ? (
              <button className="ct-note" key={i} onClick={() => jump(i)}>
                <strong>{lessonCopy(i, zh).title}</strong>
                <span>{a.note}</span>
              </button>
            ) : null,
          )}
        </div>
      )}
      {card && (
        <CampPrint zh={zh} close={() => print(false)} ids={ids} correct={s.correct} days={s.days} />
      )}
    </section>
  )
}

export default function Camp({
  tools,
  items,
  likes,
  seen,
  today,
  journal,
  lesson,
  assignment,
  advisor,
  status,
  replace,
  atlas,
  save,
}: Props) {
  const { zh } = tools,
    t = trans(zh),
    { runs } = journal
  const [index, open] = useState(0)
  const [review, showDay] = useState(7)
  const [modal, show] = useState<'history' | 'start' | 'repair'>()
  const [notice, notify] = useState('')
  const [nextGoal, goal] = useState<Goal>('balance')
  const main = useRef<HTMLDivElement>(null)
  const [initial] = useState(() => newRound(items, likes, seen, 'balance', 0))
  const round = runs[index] ?? initial,
    archived = index > 0
  const day = archived ? review : (round?.focus ?? 0)
  const missing = useMemo(() => (round ? missingDays(round, items) : []), [round, items])
  const blocked = !!missing.length
  const done = round ? countDone(round) : 0
  const readOnly = archived || !round || blocked || round.answers.every((x) => x.pick)
  const scroll = () => requestAnimationFrame(() => main.current?.scrollIntoView({ block: 'start' }))
  const commit = (next: Round) => {
    if (archived) return
    notify('')
    replace({ version: 1, runs: [next, ...runs.slice(1)] })
  }
  const jump = (i: number) => {
    if (!round) return
    if (archived) showDay(i)
    else commit({ ...round, focus: i })
    scroll()
  }
  const fromAdvisor = useRef(lesson)
  useEffect(() => {
    const i = fromAdvisor.current
    fromAdvisor.current = undefined
    if (i !== undefined && round && round.plan[i] && !blocked && day !== i)
      commit({ ...round, focus: i })
  }, [])
  const prior = runs.slice(1).flatMap((r) => r.plan.flatMap(allIds))
  const trainingLikes = [
    ...new Set([...likes, ...runs.slice(1).flatMap((r) => r.answers.map((p) => p.pick!))]),
  ]
  const unavailable = t(
    '当前范围内找不到足够的对照作品。可调整屏蔽设置后再试。',
    'Too few contrasting works. Check your exclusions and try again.',
  )
  const adjust = (target: Goal, one?: number) => {
    if (!round) return
    const next = retune(round, items, trainingLikes, [...seen, ...prior], target, one)
    if (!next) {
      notify(
        t(
          '可选作品不足，已保留原来的课程。',
          'Not enough eligible works. Your schedule is unchanged.',
        ),
      )
      return
    }
    commit(next)
    if (one === undefined)
      notify(
        t(
          '已更新未开始的课程，你的选图和答题记录已保留。',
          'Updated untouched lessons. Existing answers and picks are unchanged.',
        ),
      )
  }
  const again = () => {
    if (!round || runs.length >= maxRuns) return
    const next = newRound(
      items,
      [...trainingLikes, ...round.answers.map((a) => a.pick!)],
      [...seen, ...prior, ...round.plan.flatMap(allIds)],
      nextGoal,
      (round.seed + 1) % 1000000,
    )
    show(undefined)
    if (!next) {
      notify(unavailable)
      return
    }
    replace({ version: 1, runs: [next, ...runs] })
    notify('')
    scroll()
  }
  const fix = () => {
    if (!round) return
    const next = repair(round, items, trainingLikes, [...seen, ...prior])
    show(undefined)
    if (next) {
      commit(next)
      scroll()
    } else notify(unavailable)
  }
  const close = () => show(undefined)
  const direction = (value: Goal, onPick: (g: Goal) => void, disabled: boolean) => (
    <label className="ct-select">
      <Compass />
      <select
        aria-label={t('训练方向', 'Practice focus')}
        disabled={disabled}
        value={value}
        onChange={(e) => onPick(e.target.value as Goal)}
      >
        {goals.map((g, i) => (
          <option value={g} key={g}>
            {goalNames(zh)[i]}
          </option>
        ))}
      </select>
      <ChevronDown />
    </label>
  )
  const archive = () => show('history')
  return (
    <main className="wrap ct-root">
      <div className="ct-top ct-line">
        <div>
          <h1>{t('七日审美训练营', 'Seven days of seeing')}</h1>
          <p>
            {t(
              '每天一课，也可以连练。先选喜欢的画面，再辨别两张新作品的差异。',
              'One lesson a day or several at once. Choose a favorite, then compare two new works.',
            )}
          </p>
        </div>
        <div className="ct-flex">
          {assignment && (
            <button
              className="outline"
              onClick={() => assignment(!archived && day < 7 ? day : undefined)}
            >
              {t('拍摄作业', 'Photo assignments')}
            </button>
          )}
          {direction(round?.goal ?? 'balance', (g) => adjust(g), readOnly)}
          <button className="outline" onClick={archive}>
            <Archive />
            {t('训练记录', 'My records')}
          </button>
        </div>
      </div>
      {advisor && lesson !== undefined && !archived && (
        <div className="ct-line ct-history">
          <span>
            {t('专项练习 · 第 ' + (lesson + 1) + ' 课', 'Focus · Lesson ' + (lesson + 1))}
          </span>
          <button className="ct-link" onClick={advisor}>
            {t('作品点评', 'Photo critique')}
          </button>
        </div>
      )}
      {status !== 'local' && (
        <p className="ct-warn" role="alert">
          {status === 'conflict'
            ? t(
                '其他页面修改了训练记录。当前进度仅在本次会话保留，请下载备份后刷新。',
                'Records changed in another tab. Back up this session before reloading.',
              )
            : t(
                '本机记录无法读写。进度仅在本次会话保留，请在训练记录中下载备份。',
                'Storage unavailable. Download a backup from My records before leaving.',
              )}
        </p>
      )}
      {notice && (
        <p className="ct-warn" role="status">
          {notice}
        </p>
      )}
      {archived && (
        <div className="ct-line ct-history">
          <span>{t('正在回看往期训练', 'Viewing an earlier round')}</span>
          <button className="ct-link" onClick={() => open(0)}>
            {t('回到本轮', 'Back to latest')}
          </button>
        </div>
      )}
      {!round || blocked ? (
        <section className="ct-empty">
          <p>
            {!round
              ? unavailable
              : t(
                  '有 ' + missing.length + ' 课包含已隐藏或屏蔽的作品，暂不展示。',
                  'This round includes hidden works in ' + missing.length + ' lessons.',
                )}
          </p>
          <div className="ct-flex">
            {round && blocked && !archived && (
              <button className="primary" onClick={() => show('repair')}>
                {t('更换受影响的课程', 'Replace affected lessons')}
              </button>
            )}
            <button className="outline" onClick={atlas}>
              {t('查看探索地图', 'Taste atlas')}
            </button>
          </div>
        </section>
      ) : (
        <div className="ct-body" ref={main}>
          {day === 7 ? (
            <Report
              round={round}
              tools={tools}
              jump={jump}
              save={save}
              archived={archived}
              start={() => {
                goal(round.goal)
                show('start')
              }}
            />
          ) : (
            <Practice
              assignment={assignment && (() => assignment(day))}
              key={index + '-' + day + '-' + round.plan[day].quiz.join()}
              round={round}
              day={day}
              tools={tools}
              commit={commit}
              jump={jump}
              reroll={() => adjust(round.goal, day)}
              archived={archived}
            />
          )}
          <CourseList round={round} active={day} today={today} zh={zh} jump={jump} atlas={atlas} />
        </div>
      )}
      {advisor && lesson === undefined && (
        <button className="outline av-camp-link" onClick={advisor}>
          <Sparkles />
          {t('给练习照片做一次点评', 'Get feedback on a practice photo')}
        </button>
      )}
      <div className="ct-guide">
        <Sparkles />
        <div>
          <strong>{t('本轮选图依据', 'How this round is curated')}</strong>
          <p>
            {trainingLikes.some((id) => items.some((a) => a.id === id))
              ? t(
                  '参考你的测试选择、收藏和往期选图。',
                  'Based on test choices, favorites and prior picks.',
                )
              : t(
                  '还没有偏好记录时，先从不同风格区的代表作开始。',
                  'Without prior preferences, you start with examples from different regions.',
                )}
            {round?.goal === 'explore'
              ? t('优先发现足迹较少的风格区。', ' Priority goes to less explored regions.')
              : round?.goal === 'familiar'
                ? t(
                    '优先寻找与你喜欢的作品相近的画面。',
                    ' Priority goes to works similar to your favorites.',
                  )
                : t(
                    '将熟悉的画面与较少接触的风格放在一起。',
                    ' Familiar works are paired with less visited styles.',
                  )}
          </p>
          <p>
            {t(
              '每课完成辨析后记一次进度。偏好题不计分，训练不会自动改写审美画像。训练记录和笔记保存在本浏览器，可单独备份。',
              'Each comparison completes a lesson. Preferences are unscored and do not change your profile. Practice and notes stay in this browser. Back them up in My records.',
            )}
          </p>
        </div>
      </div>
      {modal === 'history' && (
        <CampArchive
          journal={journal}
          zh={zh}
          close={close}
          review={(i) => {
            if (i === 0 && countDone(runs[0]) === 7 && runs[0].focus !== 7)
              replace({ version: 1, runs: [{ ...runs[0], focus: 7 }, ...runs.slice(1)] })
            open(i)
            showDay(7)
            notify('')
            scroll()
          }}
          replace={(data) => {
            replace(data)
            open(0)
            notify('')
            scroll()
          }}
        />
      )}
      {(modal === 'start' || modal === 'repair') && (
        <Dialog
          name="ct-dialog"
          title={
            modal === 'repair'
              ? t('更换课程', 'Replace lessons')
              : t('开始新一轮', 'Start a new round')
          }
          close={close}
        >
          {modal === 'repair' ? (
            <>
              <h2>{t('更换课程', 'Replace lessons')}</h2>
              <p>
                {t(
                  '只会重置第 ' +
                    missing.map((i) => i + 1).join('、') +
                    ' 课的选图、答题和笔记。可先在训练记录中备份。',
                  'Only picks, answers and notes for lessons ' +
                    missing.map((i) => i + 1).join(', ') +
                    ' will reset. You can back them up in My records.',
                )}
              </p>
              <button className="primary" onClick={fix}>
                {t('确认更换', 'Replace lessons')}
              </button>
            </>
          ) : runs.length >= maxRuns ? (
            <>
              <h2>{t('训练记录已满', 'Training records full')}</h2>
              <p>
                {t(
                  '最多保留 12 轮。请先备份并移除一轮旧记录。',
                  'Back up and remove a round to make space. The limit is 12 rounds.',
                )}
              </p>
              <button className="outline" onClick={archive}>
                {t('管理记录', 'Manage records')}
              </button>
            </>
          ) : (
            <>
              <h2>{t('开始新一轮', 'Start a new round')}</h2>
              <p>
                {t(
                  '本轮报告会保留在训练记录中。新一轮会参考你的选图，优先使用没练过的作品。',
                  'Your report stays in My records. The next round uses your choices and prioritizes new works.',
                )}
              </p>
              {direction(nextGoal, goal, false)}
              <button className="primary" onClick={again}>
                {t('生成新课表', 'Generate lessons')}
              </button>
            </>
          )}
        </Dialog>
      )}
    </main>
  )
}
