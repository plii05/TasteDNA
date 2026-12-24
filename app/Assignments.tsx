'use client'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowLeftRight,
  ArrowUpRight,
  Camera,
  ChartNoAxesCombined,
  Check,
  CircleCheck,
  Download,
  ImagePlus,
  Images,
  LockKeyhole,
  Maximize2,
  RefreshCw,
  Target,
  Upload,
  X,
} from 'lucide-react'
import type { Journal } from '../lib/campJournal'
import type { PersonalPhoto } from '../lib/photoTypes'
import { byId } from '../lib/gallery'
import { photoName } from '../lib/photoShelf'
import { importPhoto, VaultError } from '../lib/photoVault'
import { axisNames } from '../lib/photoInsights'
import { brief, grade, recommendPractice, type Attempt } from '../lib/practice'
import {
  examplesFor,
  measurePair,
  pickPair,
  samplePair,
  type Pair,
  type Side,
} from '../lib/practicePair'
import {
  appendPractice,
  readPractice,
  serializePractice,
  practiceKey,
  type LogStatus,
} from '../lib/practiceLog'
import { Dialog } from './ui'
import { usePhotoVault } from './usePhotoVault'
import { stepPulse } from '../lib/pulseRecorder'
import PracticeReport from './PracticeReport'
import PracticePrint from './PracticePrint'
import './assignments.css'

function loadLog(): { raw: string | null; rows: Attempt[]; status: LogStatus } {
  let raw = null
  try {
    raw = localStorage.getItem(practiceKey)
    return { raw, rows: raw === null ? [] : readPractice(raw), status: 'local' }
  } catch {
    return { raw, rows: [], status: raw === null ? 'blocked' : 'conflict' }
  }
}
function useLog() {
  const [store, set] = useState(loadLog)
  useEffect(() => {
    function changed(e: StorageEvent) {
      if ((e.key === null || e.key === practiceKey) && e.newValue !== store.raw)
        set((s) => ({ ...s, status: 'conflict' }))
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [store.raw])
  function replace(rows: Attempt[]) {
    if (store.status === 'conflict') return false
    if (store.status === 'local') {
      try {
        if (localStorage.getItem(practiceKey) !== store.raw) {
          set({ ...store, status: 'conflict' })
          return false
        }
        const raw = serializePractice(rows)
        localStorage.setItem(practiceKey, raw)
        set({ raw, rows, status: 'local' })
        return true
      } catch {
        /* Leave the existing saved log untouched. */
      }
    }
    set({ ...store, rows, status: 'blocked' })
    return true
  }
  return { ...store, replace }
}

type Props = {
  zh: boolean
  visible: string[]
  journal: Journal
  initial: { day?: number; photo?: PersonalPhoto }
  coach: (p: PersonalPhoto) => void
  lesson: (day: number) => void
}
const jump = (id: string) =>
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }))
export default function Assignments({ zh, visible, journal, initial, coach, lesson }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const { rows, status, replace } = useLog()
  const plan = recommendPractice(rows, journal, zh)
  const { data, problem } = usePhotoVault(zh)
  const photos = data?.photos ?? []
  const [day, select] = useState(initial.day ?? plan.day)
  const [draft, setDraft] = useState<Pair | undefined>(() =>
    initial.photo ? { a: initial.photo } : plan.levels[day] > 1 ? {} : undefined,
  )
  const [result, showResult] = useState<Attempt>()
  const [report, showReport] = useState(false)
  const [print, exportCard] = useState<'work' | 'growth'>()
  const [pick, open] = useState<Side>()
  const [large, zoom] = useState<Side>()
  const [issue, fail] = useState('')
  const [busy, working] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const target = useRef<Side>('a')
  const active = useRef<AbortController | null>(null)
  const sample = examplesFor(day, visible)
  const pair = draft ?? sample
  const { a, b } = pair
  const demo = samplePair(pair)
  const level = result?.level ?? (demo ? 1 : plan.levels[day])
  const task = brief(day, level, zh)
  const review = result && grade(result, zh)
  const recommended = brief(plan.day, plan.levels[plan.day], zh)
  const names = axisNames(zh)
  const sides: Side[] = ['a', 'b']
  const labels = { a: t('练习前', 'Before'), b: t('练习后', 'After') }
  const words = zh
    ? ['暖光', '暗部', '饱和度', '纹理', '偏移', '冷调', '亮底']
    : ['Warm light', 'Shadow', 'Color', 'Texture', 'Off-center', 'Cool tones', 'Light']
  const name = (p: PersonalPhoto) =>
    photoName(p, zh) + (p.id.startsWith('local-sample-') ? ' · ' + byId[p.id.slice(13)].credit : '')
  useEffect(() => () => active.current?.abort(), [])
  function cancel() {
    active.current?.abort()
    active.current = null
    working(false)
    fail('')
    open(undefined)
  }
  function edit(next: Pair | undefined) {
    cancel()
    setDraft(next)
    showResult(undefined)
  }
  function start(index: number, real = true) {
    select(index)
    // Switching briefs keeps personal shots in memory until explicitly cleared.
    edit(real ? (draft ?? {}) : undefined)
    showReport(false)
    jump('work27')
  }
  function choose(side: Side, both = false) {
    if (!file.current) return
    target.current = side
    file.current.multiple = both
    file.current.click()
  }
  function accept(side: Side, selected: PersonalPhoto[]) {
    try {
      edit(pickPair(pair, side, selected))
    } catch {
      fail(t('两张照片相同，请换一张再试。', 'These shots are identical. Choose another image.'))
      open(undefined)
    }
  }
  async function load(files: File[], side: Side) {
    if (!files.length) return
    cancel()
    if (files.length > 2) {
      fail(
        t('每次最多选两张，按练习前、练习后排列。', 'Select up to two photos, before then after.'),
      )
      return
    }
    const run = new AbortController()
    active.current = run
    working(true)
    try {
      const selected: PersonalPhoto[] = []
      for (const f of files) {
        selected.push(await importPhoto(f, run.signal))
        if (run.signal.aborted) return
      }
      accept(side, selected)
    } catch (e) {
      if (!run.signal.aborted)
        fail(
          e instanceof VaultError && ['size', 'dimensions'].includes(e.code)
            ? t(
                '单张照片请控制在 15 MB、4000 万像素以内。',
                'Use images up to 15 MB and 40 megapixels each.',
              )
            : t(
                '无法读取照片，请选择有效的 JPG、PNG 或 WebP。',
                'Cannot open this image. Use a valid JPG, PNG or WebP.',
              ),
        )
    } finally {
      if (active.current === run) {
        active.current = null
        working(false)
      }
    }
  }
  function submit() {
    if (!a || !b || busy || result) return
    fail('')
    const current = measurePair(day, level, a, b, Date.now())
    if (!demo) {
      try {
        if (!replace(appendPractice(rows, current))) return
      } catch (e) {
        fail(
          e instanceof Error && e.message === 'full'
            ? t(
                '已满 200 次，请先在成长报告备份并删除部分记录。',
                'All 200 spaces are full. Back up and remove some records in Progress.',
              )
            : t(
                '这组前后指标在本课已经提交过了，换一张照片再试。',
                'This lesson already has a pair with these measurements. Change a shot to try again.',
              ),
        )
        return
      }
    }
    if (!demo) stepPulse('submit')
    showResult(current)
    jump('result27')
  }
  const switchTab = (next: boolean) => {
    cancel()
    if (next) stepPulse('report')
    showReport(next)
  }
  const openReport = () => {
    switchTab(true)
    jump('practice27')
  }
  const viewed = large && pair[large]
  const call = t('查看示范批改', 'Review example')
  return (
    <main className="wrap hw27" id="practice27">
      <input
        hidden
        type="file"
        ref={file}
        accept="image/jpeg,image/png,image/webp"
        aria-label={t('选取作业照片', 'Choose assignment photos')}
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files ?? [])
          e.currentTarget.value = ''
          void load(files, target.current)
        }}
      />
      <div className="hw27-head">
        <div>
          <h1>{t('拍摄作业', 'Photo assignments')}</h1>
          <p>
            {t('用两张照片，练习一次看得见的变化。', 'Two photographs, one deliberate change.')}
          </p>
        </div>
        <div className="hw27-switch">
          <button aria-pressed={!report} onClick={() => switchTab(false)}>
            <Camera />
            {t('作业练习', 'Practice')}
          </button>
          <button aria-pressed={report} onClick={() => switchTab(true)}>
            <ChartNoAxesCombined />
            {t('成长报告', 'Progress')}
            {rows.length > 0 && <small>{rows.length}</small>}
          </button>
        </div>
      </div>
      {!report && status !== 'local' && (
        <p className="hw27-alert" role="alert">
          {status === 'conflict'
            ? t(
                '本机记录已在别处修改或无法读取。为避免覆盖，已暂停写入。请刷新后核对。',
                'The saved log changed or could not be read. Writes are paused. Reload to review it.',
              )
            : t(
                '浏览器无法保存。新记录仅本次有效，请在成长报告中备份。',
                'Browser storage is unavailable. Back up this session from Progress.',
              )}
        </p>
      )}
      {report ? (
        <PracticeReport
          {...{ zh, rows, journal, status }}
          replace={(next) => {
            if (replace(next)) showResult(undefined)
          }}
          start={(i) => start(i)}
          card={() => exportCard('growth')}
        />
      ) : (
        <>
          <div
            className="hw27-lessons"
            id="work27"
            role="group"
            aria-label={t('七项拍摄练习', 'Seven exercises')}
          >
            {words.map((word, i) => {
              const recent = rows.find((r) => r.day === i)
              return (
                <button
                  key={word}
                  aria-pressed={day === i}
                  onClick={() => {
                    if (i !== day) start(i, !!draft || plan.levels[i] > 1)
                  }}
                >
                  <span>0{i + 1}</span>
                  {word}
                  {recent && grade(recent, zh).pass ? (
                    <Check aria-label={t('已达标', 'Met')} />
                  ) : plan.day === i ? (
                    <i aria-label={t('推荐', 'Suggested')} />
                  ) : null}
                </button>
              )
            })}
          </div>
          <section className="hw27-spread" aria-label={task.title}>
            <div className="hw27-brief">
              <div className="hw27-kicker">
                <span>{t('第 ' + (day + 1) + ' 课', 'Lesson ' + (day + 1))}</span> /{' '}
                <span>
                  Lv.{level} · {task.levelName}
                </span>
              </div>
              <h2>{task.title}</h2>
              <p>{task.instruction}</p>
              <div className="hw27-goal">
                <Target />
                <div>
                  <strong>{task.goal}</strong>
                  <p>{task.tip}</p>
                </div>
              </div>
              <button className="textBtn" onClick={() => lesson(day)}>
                {t('回训练营练辨识', 'Open the camp quiz')}
                <ArrowUpRight />
              </button>
            </div>
            <div className="hw27-desk">
              <div className="hw27-title">
                <span>
                  {demo
                    ? t('样片演示 · 不计入成长报告', 'Example · Not logged')
                    : t('我的作业', 'My pair')}
                </span>
                {demo ? (
                  <button className="textBtn" onClick={() => edit({})}>
                    {t('清空样片', 'Clear examples')}
                    <X />
                  </button>
                ) : a || b ? (
                  <button className="textBtn" onClick={() => edit({})}>
                    {t('清空选图', 'Clear photos')}
                    <X />
                  </button>
                ) : (
                  sample.a && (
                    <button className="textBtn" onClick={() => edit(undefined)}>
                      {t('看样片', 'Show example')}
                    </button>
                  )
                )}
              </div>
              <div className="hw27-pair">
                {sides.map((side) => {
                  const p = pair[side]
                  return (
                    <div
                      key={side}
                      className="hw27-shot"
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault()
                        void load(Array.from(e.dataTransfer.files), side)
                      }}
                    >
                      <button
                        className="hw27-image"
                        aria-label={
                          (p ? t('放大', 'Enlarge ') : t('选择', 'Choose ')) + labels[side]
                        }
                        onClick={() => (p ? zoom(side) : choose(side))}
                      >
                        <span>
                          {side.toUpperCase()} · {labels[side]}
                        </span>
                        {p ? (
                          <>
                            <img
                              src={p.src}
                              alt={name(p)}
                              style={{ objectFit: demo ? 'cover' : 'contain' }}
                            />
                            <Maximize2 />
                          </>
                        ) : (
                          <div>
                            <ImagePlus />
                            {t('选择或拖入照片', 'Choose or drop a shot')}
                          </div>
                        )}
                      </button>
                      {p && <div className="hw27-caption">{name(p)}</div>}
                      <div className="hw27-actions">
                        <button
                          onClick={() => choose(side)}
                          aria-label={
                            (p ? t('更换', 'Replace ') : t('上传', 'Upload ')) + labels[side]
                          }
                        >
                          <Upload />
                          {p ? t('更换', 'Replace') : t('上传', 'Upload')}
                        </button>
                        {!!photos.length && (
                          <button
                            onClick={() => open(side)}
                            aria-label={labels[side] + t('从图库选', ' from library')}
                          >
                            <Images />
                            {t('从图库选', 'Library')}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
                {!demo && (a || b) && (
                  <button
                    className="hw27-swap"
                    aria-label={t('互换练习前后', 'Swap before and after')}
                    onClick={() => edit({ a: b, b: a })}
                  >
                    <ArrowLeftRight />
                  </button>
                )}
              </div>
              {demo && (
                <p className="hw27-note">
                  {t(
                    '这里用两幅独立作品示范指标变化，实拍时请保持主体一致。',
                    'These independent works illustrate the change in the metric.',
                  )}
                </p>
              )}
              {!demo && (
                <p className="hw27-note">
                  {t(
                    '请用同一主体拍两次，检查 A、B 顺序。支持 JPG、PNG、WebP，单张不超过 15 MB。',
                    'Use the same subject and check the order. JPG, PNG or WebP, up to 15 MB each.',
                  )}
                </p>
              )}
              {problem && !photos.length && (
                <p className="hw27-note">
                  {t(
                    '个人图库暂不可用，仍可从设备选择照片。',
                    'Photo library unavailable. You can still select photos from this device.',
                  )}
                </p>
              )}
              {busy && <p role="status">{t('正在本机读取照片…', 'Reading on this device…')}</p>}
              {issue && (
                <p className="hw27-alert" role="alert">
                  {issue}
                </p>
              )}
              <div className="hw27-cta">
                {!result && a && b && (
                  <button
                    className="primary"
                    disabled={busy || (!demo && status === 'conflict')}
                    onClick={submit}
                  >
                    {demo ? call : t('提交作业并记录', 'Review & log pair')}
                    <ArrowRight />
                  </button>
                )}
                {(demo || (!a && !b)) && (
                  <button
                    className={demo ? 'outline' : 'primary'}
                    disabled={busy}
                    onClick={() => choose('a', true)}
                  >
                    <ImagePlus />
                    {t('用我的照片', 'Choose my photos')}
                  </button>
                )}
                {!demo && !!a !== !!b && (
                  <button className="primary" disabled={busy} onClick={() => choose(a ? 'b' : 'a')}>
                    <ImagePlus />
                    {a
                      ? t('添加练习后照片', 'Add after shot')
                      : t('添加练习前照片', 'Add before shot')}
                  </button>
                )}
                {result && (
                  <button className="outline" onClick={() => jump('result27')}>
                    {t('查看批改', 'See feedback')}
                    <ArrowRight />
                  </button>
                )}
              </div>
            </div>
          </section>
          <p className="hw27-privacy">
            <LockKeyhole />
            {t(
              '照片仅在本机处理。作业记录只保存课次、难度、时间和五项指标。离开本页后需重新选图。',
              'Photos are processed locally. The log keeps only lesson, level, time and five measurements. Reselect photos after leaving.',
            )}
          </p>
          {result && review && a && b && (
            <section className="hw27-results" id="result27">
              <div className="hw27-verdict">
                <div className="hw27-kicker">
                  {review.pass ? <CircleCheck /> : <RefreshCw />}
                  {demo
                    ? t('示范批改 · 不计入记录', 'Example · Not saved')
                    : status === 'local'
                      ? t('本次批改 · 已记录', 'Feedback · Saved')
                      : t('本次批改 · 仅本次会话', 'Feedback · This session')}
                </div>
                <h2 aria-live="polite">{review.headline}</h2>
                <p>{review.why}</p>
                <strong>
                  {review.pass ? t('下一次挑战', 'Next challenge') : t('再试一次', 'Try this')}
                </strong>
                <p>{review.next}</p>
                <div className="hw27-cta">
                  <button className="outline" onClick={() => exportCard('work')}>
                    <Download />
                    {t('导出作业卡', 'Export critique')}
                  </button>
                  {!demo && (
                    <button className="textBtn" onClick={() => coach(b)}>
                      {t('点评 B 图', 'Critique B')}
                      <ArrowUpRight />
                    </button>
                  )}
                </div>
              </div>
              <div className="hw27-compare">
                <div>
                  <span>{t('画面指标', 'Measure')}</span>
                  <span>A</span>
                  <span>B</span>
                  <span>{t('变化', 'Change')}</span>
                </div>
                {names.map((n, i) => {
                  const x = result.before[i],
                    y = result.after[i]
                  return (
                    <div key={n} data-focus={task.axis === i || task.control === i}>
                      <span>
                        {n}
                        {task.axis === i ? ' ✦' : task.control === i ? ' ◇' : ''}
                      </span>
                      <span>{x}</span>
                      <span>{y}</span>
                      <strong>
                        {y > x ? '+' : ''}
                        {y - x}
                      </strong>
                      <i>
                        <b style={{ left: Math.min(x, y) + '%', width: Math.abs(y - x) + '%' }} />
                        <em style={{ left: x + '%' }} />
                        <em style={{ left: y + '%' }} />
                      </i>
                    </div>
                  )
                })}
                <p className="hw27-note">
                  {t(
                    '✦ 主目标 · 空心为 A，实心为 B。数值是相对 608 幅作品的百分位，差值为 B 减 A。',
                    '✦ Target · Hollow A to solid B. Percentiles against 608 works. Change is B minus A.',
                  )}
                  {task.control !== undefined && t(' ◇ 需保持稳定。', ' ◇ Hold steady.')}
                </p>
              </div>
              <div className="hw27-cta">
                {demo ? (
                  <button
                    className="primary"
                    onClick={() => {
                      edit({})
                      jump('work27')
                    }}
                  >
                    {t('开始我的练习', 'Start my pair')}
                    <ArrowRight />
                  </button>
                ) : (
                  <>
                    <button
                      className="primary"
                      onClick={() => {
                        edit({ a })
                        jump('work27')
                      }}
                    >
                      {t('保留 A，再拍一张', 'Keep A & retry')}
                      <RefreshCw />
                    </button>
                    <button className="outline" onClick={openReport}>
                      {t('查看成长报告', 'View progress')}
                    </button>
                  </>
                )}
              </div>
            </section>
          )}
          <div className="hw27-plan">
            <div>
              <span>
                {t('推荐练习', 'Suggested practice')} · Lv.{plan.levels[plan.day]}
              </span>
              <h3>{recommended.title}</h3>
              <p>{plan.reason}</p>
            </div>
            <button className="outline" onClick={() => start(plan.day)}>
              {t('开始推荐练习', 'Start suggested pair')}
              <ArrowRight />
            </button>
          </div>
          <details className="hw27-help">
            <summary>{t('批改和难度如何计算？', 'How do levels and reviews work?')}</summary>
            <p>
              {t(
                '每项练习独立调整。入门要求目标指标按指定方向变化 8 个百分位点，进阶为 15 点，精控还要求另一项指标变化不超过 10 点。达标升一级，未达标降一级，最高三级、最低一级。样片只演示入门目标。',
                'Each exercise starts at 8 percentile points, then 15. Precision also keeps a second metric within 10 points. Success moves you up one level, a miss moves you down, within levels 1–3. Examples use level 1.',
              )}
            </p>
            <p>
              {t(
                '优先重练最近未达标的项目，再看训练营错题和待拍任务。系统比较画面整体特征，无法确认是否拍了同一主体，也不评价作品好坏。实拍记录和训练营手动打卡分开保存。',
                'The plan prioritizes missed targets, then camp quiz mistakes and pending shoots. Whole-image measures cannot verify the subject or judge artistic quality. Camp checkmarks stay separate.',
              )}
            </p>
          </details>
        </>
      )}
      {pick && (
        <Dialog
          title={t('从图库选', 'Choose from library')}
          close={() => open(undefined)}
          name="hw27-picker"
        >
          <h2>{labels[pick]}</h2>
          <div>
            {photos.map((p) => (
              <button key={p.id} onClick={() => accept(pick, [p])}>
                <img src={p.src} alt="" />
                {photoName(p, zh)}
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {large && viewed && (
        <Dialog title={labels[large]} close={() => zoom(undefined)} name="hw27-zoom">
          <h2>{labels[large]}</h2>
          <img src={viewed.src} alt={name(viewed)} />
          <p>{name(viewed)}</p>
          {a && b && (
            <button className="outline" onClick={() => zoom(large === 'a' ? 'b' : 'a')}>
              <ArrowLeftRight />
              {labels[large === 'a' ? 'b' : 'a']}
            </button>
          )}
        </Dialog>
      )}
      {print && (
        <PracticePrint
          {...{ zh, rows, journal }}
          pair={print === 'work' && a && b && result ? { a, b, attempt: result, demo } : undefined}
          close={() => exportCard(undefined)}
        />
      )}
    </main>
  )
}
