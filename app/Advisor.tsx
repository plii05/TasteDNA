'use client'
import { useState, useEffect, useRef, useMemo } from 'react'
import {
  ArrowRight,
  ArrowDown,
  ArrowUpRight,
  BookMarked,
  Camera,
  Check,
  Download,
  Heart,
  ImagePlus,
  Images,
  LockKeyhole,
  RefreshCw,
  Sparkles,
  Upload,
  ScanEye,
  ChevronDown,
} from 'lucide-react'
import { advise, type Goal, type AdvisorInput, type Advice } from '../lib/advisor'
import { estimateStyle } from '../lib/advisorModel'
import { goals, focusName } from '../lib/advisorLens'
import { visualAxes } from '../lib/insightSignals'
import { axisNames } from '../lib/photoInsights'
import { byId, path, workTitle } from '../lib/gallery'
import { lessonCopy } from '../lib/campCourse'
import { importPhoto, VaultError } from '../lib/photoVault'
import { samplePhotos, photoName } from '../lib/photoShelf'
import type { PersonalPhoto } from '../lib/photoTypes'
import { type Tools, Dialog } from './ui'
import { usePhotoVault } from './usePhotoVault'
import { AdvisorLens, AdvisorCloud } from './AdvisorLens'
import AdvisorPrint from './AdvisorPrint'
import { StudyPair } from './PhotoStudy'
import { Columns2 } from 'lucide-react'
import './advisor.css'
import VisionLab from './VisionLab'
import type { VisionProvider } from '../lib/vision'

export type SessionPhoto = {
  id?: string
  temp?: PersonalPhoto
  crop?: PersonalPhoto
  goal?: Goal
  lesson?: number
  done?: number[]
}
type Props = Pick<AdvisorInput, 'items' | 'likes' | 'target' | 'history' | 'journal'> & {
  tools: Tools
  findWorks?: () => void
  practice?: (photo: PersonalPhoto, day: number) => void
  session: SessionPhoto
  update: (s: SessionPhoto) => void
  cloud?: boolean
  vision?: VisionProvider
  owner?: string
  login: () => void
  visit: (p: 'photos' | 'camp' | 'test') => void
  save: (ids: string[], title: string, note: string, book: boolean) => void
}
const words = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)

function Measures({
  advice,
  original,
  zh,
}: {
  advice: Advice
  original?: PersonalPhoto
  zh: boolean
}) {
  const t = words(zh)
  const old = original ? visualAxes([original.visual]) : undefined
  return (
    <div className="av-measures">
      <div className="av-row">
        <h3>{t('五项画面特征', 'Five visual traits')}</h3>
        <span className="av-sub">{t('馆藏百分位', 'Gallery percentile')}</span>
      </div>
      <div className="av-bars">
        {axisNames(zh).map((name, i) => (
          <div key={i} data-mark={i === advice.axis}>
            <div className="av-row">
              <span>{name}</span>
              <b>{advice.values[i]}</b>
            </div>
            <div className="av-track">
              <span style={{ width: advice.values[i] + '%' }} />
            </div>
            {old && (
              <small>
                {t('原片 ', 'Original ')}
                {old[i]}
              </small>
            )}
            {advice.baseline && (
              <small>
                {t('偏好参照 ', 'Preference ')}
                {advice.baseline[i]}
              </small>
            )}
          </div>
        ))}
      </div>
      <p className="av-sub">
        {t(
          '数值表示这张照片在 608 件馆藏中的相对位置。冷暖数值越大，色调越暖。',
          'Values show where this image falls among 608 works. A higher warmth value indicates a warmer palette.',
        )}
      </p>
    </div>
  )
}

function References({
  photo,
  advice,
  tools,
  save,
  rotate,
  items,
}: {
  photo: PersonalPhoto
  advice: Advice
  tools: Tools
  save: Props['save']
  rotate: () => void
  items: number
}) {
  const { zh } = tools,
    t = words(zh)
  const [view, compare] = useState('')
  const selected = advice.references.find((r) => r.id === view)
  const list = advice.references.map((r) => byId[r.id])
  return (
    <section className="av-section">
      {selected && (
        <Dialog
          name="ps20-dialog av-review"
          title={t('作品对照', 'Photo comparison')}
          close={() => compare('')}
        >
          <h2>{t('作品对照', 'Photo comparison')}</h2>
          <p>{selected.reason}</p>
          <StudyPair photo={photo} zh={zh} id={view} />
        </Dialog>
      )}
      <div className="av-row">
        <h2>{t('对照着看', 'Look side by side')}</h2>
        <div className="av-actions">
          {list.length > 0 && items > list.length && (
            <button className="textBtn" onClick={rotate}>
              <RefreshCw />
              {t('换一组', 'New set')}
            </button>
          )}
          {list.length > 0 && (
            <button
              className="outline"
              onClick={() =>
                save(
                  list.map((a) => a.id),
                  t('点评参考 · ', 'Photo study · ') + advice.title,
                  advice.adjust,
                  false,
                )
              }
            >
              <BookMarked />
              {t('存参考图', 'Save references')}
            </button>
          )}
        </div>
      </div>
      {list.length === 0 && (
        <p>
          {t(
            '当前没有可见的参考作品，可以调整屏蔽范围。',
            'No references are visible. Check your exclusions.',
          )}
        </p>
      )}
      <div className="av-refs">
        {list.map((a, i) => {
          const name = workTitle(a, zh),
            liked = tools.saved.includes(a.id)
          return (
            <article key={a.id}>
              <button
                className="av-ref"
                aria-label={t('查看参考作品 ', 'View reference ') + name}
                onClick={() => tools.open(a, list)}
              >
                <img alt={name} src={path(a)} />
                <span>
                  <ArrowUpRight />
                </span>
              </button>
              <div className="av-row">
                <div>
                  <strong>{name}</strong>
                  <small>{a.credit}</small>
                </div>
                <button
                  className="round"
                  aria-label={t('收藏参考作品 ', 'Save favorite ') + name}
                  aria-pressed={liked}
                  onClick={() => tools.toggle(a)}
                >
                  <Heart fill={liked ? 'currentColor' : 'none'} />
                </button>
              </div>
              <p>{advice.references[i].reason}</p>
              <button
                className="textBtn av-side"
                aria-label={t('并排对照 ', 'Compare with ') + name}
                onClick={() => compare(a.id)}
              >
                <Columns2 />
                {t('并排对照', 'Compare')}
              </button>
            </article>
          )
        })}
      </div>
      <p className="av-sub">
        {t(
          '存入灵感板时只保存上面的馆藏参考作品。',
          'The board includes only these collection references.',
        )}
      </p>
    </section>
  )
}

export default function Advisor(props: Props) {
  const { tools, items, likes, target, history, journal, session: s, update, visit } = props
  const { zh } = tools,
    t = words(zh)
  const { data, problem } = usePhotoVault(zh)
  const [edition, revise] = useState(0)
  const [variant, rotate] = useState(0)
  const [picker, open] = useState(false),
    [print, exportCard] = useState(false)
  const [drag, over] = useState(false)
  const [issue, fail] = useState(''),
    [busy, working] = useState(false)
  const file = useRef<HTMLInputElement>(null),
    doing = useRef<AbortController | null>(null),
    task = useRef<HTMLElement>(null)
  const [copied, copy] = useState('')
  useEffect(
    () => () => {
      doing.current?.abort()
      doing.current = null
    },
    [],
  )
  const samples = useMemo(() => {
    const set = new Set(items.map((a) => a.id))
    return samplePhotos((ids) => ids.filter((id) => set.has(id)))
  }, [items])
  const mine = data?.photos ?? []
  const isDemo = s.id?.startsWith('local-sample-')
  const picked = s.temp ?? (isDemo ? samples : mine).find((p) => p.id === s.id)
  const waiting = s.id && !picked && !isDemo && !data && !problem
  const original = picked ?? (!s.id ? (samples[0] ?? mine[0]) : undefined)
  const cropped = original && s.crop?.id === original.id ? s.crop : undefined
  const p = cropped ?? original
  const goal = s.goal ?? 'balance'
  const sample = p?.id.startsWith('local-sample-') ? p.id.slice(13) : undefined
  const advice = p
    ? advise({
        photo: p,
        items,
        zh,
        goal,
        likes,
        target,
        history,
        journal,
        styles: data?.styles ?? [],
        excludeId: sample,
        variant,
      })
    : undefined
  const style = p ? estimateStyle(p.visual, zh) : undefined
  const done = s.done ?? []
  const chooser = () => file.current?.click()
  const select = (id: string, temp?: PersonalPhoto) => {
    doing.current?.abort()
    doing.current = null
    fail('')
    working(false)
    open(false)
    copy('')
    rotate(0)
    update({ id, temp, goal })
    if (window.innerWidth <= 820)
      requestAnimationFrame(() =>
        document.querySelector('.av-spread')?.scrollIntoView({ block: 'start' }),
      )
  }
  async function upload(files: File[]) {
    if (!files.length) return
    doing.current?.abort()
    if (files.length !== 1) {
      fail(t('请一次选择一张照片。', 'Choose one image at a time.'))
      working(false)
      return
    }
    const run = new AbortController()
    doing.current = run
    working(true)
    fail('')
    try {
      const current = await importPhoto(files[0], run.signal)
      if (!run.signal.aborted) select(current.id, current)
    } catch (e) {
      if (!run.signal.aborted)
        fail(
          e instanceof VaultError && ['size', 'dimensions'].includes(e.code)
            ? t(
                '照片过大，请选 15 MB、4000 万像素以内的照片。',
                'Choose an image up to 15 MB and 40 megapixels.',
              )
            : t(
                '无法读取照片，请选择有效的 JPG、PNG 或 WebP。',
                'Could not open this file. Choose a valid JPG, PNG or WebP.',
              ),
        )
    } finally {
      if (doing.current === run) {
        doing.current = null
        working(false)
      }
    }
  }
  return (
    <main
      className="wrap av-root"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          over(true)
        }
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
          over(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        over(false)
        void upload(Array.from(e.dataTransfer.files))
      }}
    >
      <input
        hidden
        type="file"
        ref={file}
        aria-label={t('选择点评照片', 'Choose critique image')}
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          void upload(Array.from(e.currentTarget.files ?? []))
          e.currentTarget.value = ''
        }}
      />
      <div className="av-row av-head">
        <div>
          <h1>{t('AI 审美顾问', 'AI photo advisor')}</h1>
          <p>
            {t(
              '读一张照片，试一种构图，带走下一次拍摄的想法。',
              'Read one photo, try a new crop and plan your next shot.',
            )}
          </p>
        </div>
        <div>
          <div className="av-actions">
            {!p && props.findWorks && (
              <button className="outline" onClick={props.findWorks}>
                {t('对话找图', 'Refine a search')}
              </button>
            )}
            <button className="outline" onClick={() => open(true)}>
              <Images />
              {t('从图库选', 'My photos')}
            </button>
            <button className="primary" disabled={busy} onClick={chooser}>
              <ImagePlus />
              {busy ? t('正在分析…', 'Analyzing…') : t('选择照片', 'Choose photo')}
            </button>
          </div>
          <p className="av-note">
            <LockKeyhole />
            {t('本机分析，临时照片不入库', 'On device. Temporary photos stay out of your library.')}
          </p>
        </div>
      </div>
      {issue && (
        <p role="alert" className="av-alert">
          {issue}
        </p>
      )}
      {drag && (
        <div className="av-drop">
          <Upload />
          {t('放下照片，开始点评', 'Drop a photo for a critique')}
        </div>
      )}
      <VisionLab
        key={JSON.stringify([p?.id, !!cropped, edition, zh, props.owner, props.vision])}
        zh={zh}
        current={p}
        target={target}
        provider={props.vision}
        owner={props.owner}
        login={props.login}
      />
      {p && advice && original && style ? (
        <>
          <div className="av-spread">
            <section className="av-studio">
              <AdvisorLens
                photo={p}
                zh={zh}
                original={original}
                key={p.id}
                changed={!!cropped}
                apply={(crop) => {
                  revise((n) => n + 1)
                  update({ ...s, id: p.id, crop, done: [], lesson: undefined })
                  rotate(0)
                  copy('')
                }}
              />
              {samples.length > 0 && (
                <div className="av-samples">
                  <div className="av-row">
                    <span>{t('换张样片', 'Try a sample')}</span>
                    <span className="av-sub">
                      {sample
                        ? t('正在看公开样片', 'Public sample')
                        : s.temp
                          ? t('临时照片', 'Temporary photo')
                          : t('来自个人图库', 'From My photos')}
                    </span>
                  </div>
                  <div>
                    {samples.map((a, i) => (
                      <button
                        key={a.id}
                        title={photoName(a, zh)}
                        aria-pressed={a.id === p.id}
                        aria-label={
                          t('点评样片 ', 'Review sample ') + (i + 1) + ' · ' + photoName(a, zh)
                        }
                        onClick={() => select(a.id)}
                      >
                        <img src={a.src} alt="" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
            <section className="av-advice">
              <div className="av-tabs" role="group" aria-label={t('点评方向', 'Critique focus')}>
                {goals.map((g) => (
                  <button
                    key={g}
                    aria-pressed={goal === g}
                    onClick={() => {
                      if (g !== goal) {
                        update({ ...s, id: p.id, goal: g, done: [], lesson: undefined })
                        rotate(0)
                      }
                    }}
                  >
                    {focusName(g, zh)}
                  </button>
                ))}
              </div>
              <div aria-live="polite" aria-atomic="true">
                <h2>{advice.title}</h2>
                <p>{advice.strength}</p>
                <div className="av-tip">
                  <span>
                    <ScanEye />
                    {t('试着这样拍', 'Try this')}
                  </span>
                  <p>{advice.adjust}</p>
                </div>
              </div>
              <div className="av-style">
                <h3>
                  <Sparkles />
                  {style.title}
                </h3>
                <p>{style.detail}</p>
                <details>
                  <summary>
                    {t('这条建议的依据', 'How this was estimated')}
                    <ChevronDown />
                  </summary>
                  <p>{advice.why}</p>
                  <p>{style.method}</p>
                </details>
              </div>
              <div className="av-actions">
                <button
                  className="primary"
                  onClick={() => task.current?.scrollIntoView({ block: 'start' })}
                >
                  <ArrowDown />
                  {t('下次拍什么', 'Next shoot')}
                </button>
                <button className="outline" onClick={() => exportCard(true)}>
                  <Download />
                  {t('导出点评卡', 'Export critique')}
                </button>
              </div>
              {props.cloud && (
                <AdvisorCloud
                  key={JSON.stringify([p.id, zh, goal, props.owner, !!cropped, edition])}
                  photo={p}
                  values={advice.values}
                  goal={goal}
                  owner={props.owner}
                  zh={zh}
                  login={props.login}
                />
              )}
            </section>
          </div>
          <section className="av-section av-study">
            <div className="av-evidence">
              <h2>{t('画面与偏好', 'Image and taste')}</h2>
              <p>{advice.why}</p>
              <div className="av-palette">
                {p.visual.palette.map(({ hex, weight }, i) => (
                  <button
                    key={i}
                    title={hex}
                    style={{ flex: weight + ' 1 0%' }}
                    aria-label={t('复制色值 ', 'Copy color ') + hex}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(hex)
                        copy(t('已复制 ', 'Copied ') + hex)
                      } catch {
                        copy(hex)
                      }
                    }}
                  >
                    <span style={{ background: hex }} />
                    <small>{Math.round(weight * 100)}%</small>
                  </button>
                ))}
              </div>
              <small className="av-sub" role="status">
                {copied || t('点色块复制色值', 'Tap a swatch to copy its hex value')}
              </small>
            </div>
            <Measures advice={advice} original={cropped ? original : undefined} zh={zh} />
            <div className="av-personal">
              {advice.personal.length ? (
                advice.personal.map((v, i) => <p key={i}>{v}</p>)
              ) : (
                <>
                  <p>
                    {t(
                      '完成审美测试或收藏作品后，这里会对照你喜欢的画面。',
                      'Take the taste test or save favorites for a personal comparison.',
                    )}
                  </p>
                  <button className="textBtn" onClick={() => visit('test')}>
                    {t('去做审美测试', 'Take the test')}
                    <ArrowRight />
                  </button>
                </>
              )}
            </div>
          </section>
          <References
            photo={p}
            advice={advice}
            tools={tools}
            save={props.save}
            rotate={() => rotate((n) => n + 1)}
            items={items.length - (sample ? 1 : 0)}
          />
          <section className="av-section av-task" ref={task}>
            <div>
              <span>
                <Camera />
                {t('下一次拍摄', 'Next shoot')} · {done.length} / 3
              </span>
              <h2>{advice.task.title}</h2>
              <p>
                {t(
                  '按自己的节奏勾选。离开顾问和训练营后，临时进度会清空。',
                  'Tick each step as you go. Leaving the advisor and camp clears this checklist.',
                )}
              </p>
              <button
                className="primary"
                onClick={() => {
                  update({ ...s, id: p.id, lesson: advice.task.day })
                  visit('camp')
                }}
              >
                {t('去练第 ', 'Open lesson ') +
                  (advice.task.day + 1) +
                  t(' 课 · ', ' · ') +
                  lessonCopy(advice.task.day, zh).title}
                <ArrowRight />
              </button>
              {props.practice && (
                <button className="outline" onClick={() => props.practice?.(p, advice.task.day)}>
                  <Camera />
                  {sample
                    ? t('看拍摄作业示范', 'Try a sample assignment')
                    : t('用这张作练习前照片', 'Use as the before shot')}
                </button>
              )}
            </div>
            <div>
              {advice.task.steps.map((v, i) => (
                <label key={i}>
                  <input
                    type="checkbox"
                    checked={done.includes(i)}
                    onChange={(e) =>
                      update({
                        ...s,
                        id: p.id,
                        done: e.target.checked ? [...done, i] : done.filter((n) => n !== i),
                      })
                    }
                  />
                  <span>{done.includes(i) ? <Check /> : '0' + (i + 1)}</span>
                  <strong>{v}</strong>
                </label>
              ))}
            </div>
          </section>
          {print && (
            <AdvisorPrint photo={p} advice={advice} zh={zh} close={() => exportCard(false)} />
          )}
        </>
      ) : (
        <div className="av-empty">
          <Images />
          <h2>
            {waiting
              ? t('载入图库…', 'Loading library…')
              : t('选一张照片开始', 'Choose a photo to begin')}
          </h2>
          {!waiting && (
            <>
              <p>
                {t(
                  '当前没有可用照片。选一张 JPG、PNG 或 WebP，最大 15 MB。',
                  'Choose a JPG, PNG or WebP up to 15 MB.',
                )}
              </p>
              <div className="av-actions">
                <button className="primary" onClick={chooser}>
                  {t('选择照片', 'Choose photo')}
                </button>
                {samples.length > 0 && (
                  <button className="outline" onClick={() => select(samples[0].id)}>
                    {t('用样片体验', 'Try a sample')}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
      {picker && (
        <Dialog
          title={t('从个人图库选', 'Choose from My photos')}
          name="av-picker"
          close={() => open(false)}
        >
          <h2>{t('从个人图库选', 'Choose from My photos')}</h2>
          {mine.length > 0 ? (
            <div className="av-tiles">
              {mine.map((a) => (
                <button key={a.id} onClick={() => select(a.id)}>
                  <img alt="" loading="lazy" src={a.src} />
                  <span>{photoName(a, zh)}</span>
                </button>
              ))}
            </div>
          ) : (
            <p>
              {problem
                ? t(
                    '暂时读不到本机图库，仍可直接选择照片。',
                    'This browser cannot open the library. You can still choose a photo.',
                  )
                : data
                  ? t(
                      '个人图库还没有照片。直接选一张试试，或去图库批量导入。',
                      'Your library is empty. Try a single photo or import a set in My photos.',
                    )
                  : t('正在读取图库…', 'Loading…')}
            </p>
          )}
          <div className="av-actions">
            <button className="outline" onClick={() => visit('photos')}>
              {t('管理个人图库', 'Manage library')}
            </button>
            <button
              className="primary"
              onClick={() => {
                open(false)
                chooser()
              }}
            >
              {t('选本机照片', 'Choose from device')}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
