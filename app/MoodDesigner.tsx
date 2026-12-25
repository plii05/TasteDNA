'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronRight,
  Copy,
  Fingerprint,
  History,
  ImageDown,
  Lock,
  Maximize,
  Pin,
  RefreshCw,
  Redo2,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react'
import { byId, path, workTitle } from '../lib/studioGallery'
import { type Mood, size } from '../lib/moodTypes'
import { pics, idsOf } from '../lib/moodProject'
import { drawBoard, clippedNotes } from '../lib/moodRender'
import { moodStyle } from '../lib/moodStyle'
import type { DesignInput } from '../lib/designTypes'
import { designCommand } from '../lib/designCommand'
import {
  initialDesign,
  appendDesign,
  pinDesign,
  planDesign,
  sessionFor,
  designLabel,
  type DesignSession,
} from '../lib/designPlan'
import MoodExport from './MoodExport'
import VariantLab from './VariantLab'
import { useImages } from './useMoodImages'
import './moodDesigner.css'

type Props = DesignInput & {
  doc: Mood
  problem?: string
  startEdit: boolean
  exit: () => void
  accept: (next: Mood, copy: boolean) => void
  adopt: (m: Mood) => boolean
  finishVariant: (message: string) => void
}
const samples = [
  ['帮我制作一张清冷、复古的旅行灵感板', 'Make a cool, vintage travel moodboard', 'n61008'],
  ['低饱和的城市雨夜，网格排版', 'Muted rainy city at night, grid layout', 'a14802'],
  ['自然光下的极简家居，杂志排版', 'Minimal home in natural light, editorial layout', 's50060'],
]
const same = (a: Mood, b: Mood) => JSON.stringify(a) === JSON.stringify(b)
export default function MoodDesigner({
  zh,
  pool,
  target,
  positive,
  doc,
  problem,
  startEdit,
  exit,
  accept,
  adopt,
  finishVariant,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en),
    lang = zh ? 0 : 1
  const [personal, setPersonal] = useState(!!target)
  const input: DesignInput = {
    zh,
    pool,
    positive: personal ? positive : [],
    target: personal ? target : undefined,
  }
  const sample = useMemo(() => {
    for (const s of samples) {
      const suggestion = planDesign(designCommand(s[lang], zh), undefined, input, s[lang])
      if (suggestion.step) return suggestion.step
    }
    return initialDesign(doc)
  }, [zh, pool, personal, doc])
  const [edit, mode] = useState(startEdit)
  const [multi, compareThree] = useState(false)
  const [update, saveUpdate] = useState(() => sessionFor(initialDesign(doc)))
  const [fresh, saveFresh] = useState<DesignSession>()
  const session = edit ? update : (fresh ?? sessionFor(sample))
  const setSession = (value: DesignSession) => (edit ? saveUpdate(value) : saveFresh(value))
  const current = session.steps[session.index],
    proposal = current.proposal
  const [text, write] = useState(''),
    [error, report] = useState(''),
    [compare, showBase] = useState(false),
    [modal, open] = useState(''),
    [history, expand] = useState(false)
  const atStart = !edit && !session.index && !current.pins.length
  const [screen, resize] = useState(0)
  const area = useRef<HTMLTextAreaElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const view = compare && session.index ? session.steps[session.index - 1] : current
  const plan = view.proposal.doc,
    figures = pics(plan),
    { w, h } = size(plan.paper)
  const key = idsOf(plan).sort().join(',')
  const { images, failed, retry } = useImages(key)
  const autoLook = useMemo(
    () =>
      moodStyle(
        figures.map((x) => byId[x.id]),
        [],
        zh,
      ),
    [key, zh],
  )
  const look = plan.swatches ? { ...autoLook, colors: plan.swatches } : autoLook
  const clipped = useMemo(() => {
    const ctx = images ? document.createElement('canvas').getContext('2d') : null
    return ctx ? clippedNotes(ctx, plan) : []
  }, [plan, images])
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!multi && ctx && images) drawBoard(ctx, plan, images, look.colors)
  }, [images, plan, look, screen, multi])
  const blocked =
    !!problem || compare || !images || (!edit && !current.message && session.index === 0)
  const changed = !same(doc, proposal.doc)
  function clear() {
    report('')
    showBase(false)
    expand(false)
  }
  function switchMode(next: boolean) {
    if (next === edit) return
    mode(next)
    clear()
    write('')
  }
  function jump(index: number) {
    if (index < 0 || index >= session.steps.length || index === session.index) {
      report(t('没有可切换的版本。', 'No version to switch to.'))
      return
    }
    setSession({ ...session, index })
    clear()
    write('')
  }
  function present() {
    if (window.matchMedia('(max-width: 850px)').matches) {
      area.current?.blur()
      requestAnimationFrame(() =>
        preview.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
      )
    }
  }
  function submit(message: string, newBrief = false) {
    const raw = message.trim()
    if (!raw) {
      report(t('先输入主题或一条修改指令。', 'Enter a subject or an edit.'))
      area.current?.focus()
      return
    }
    const c = designCommand(raw, zh)
    if (c.issue) {
      report(c.issue)
      return
    }
    if (c.undo || c.redo || c.reset) {
      jump(c.reset ? 0 : session.index + (c.undo ? -1 : 1))
      return
    }
    // A fresh brief gets a new theme and automatic layout. Subsequent edits
    // start from the exact preview, including manually arranged or locked items.
    const isBrief = newBrief || (atStart && !!c.query && !c.swap && !c.reroll && !c.keep?.length)
    const result = planDesign(c, isBrief ? undefined : current, input, raw)
    if (!result.step) {
      report(result.error)
      return
    }
    setSession(appendDesign(session, result.step))
    clear()
    write('')
    present()
  }
  function useCanvas(copy: boolean) {
    if (blocked || (!copy && !changed)) return
    accept(proposal.doc, copy)
  }
  const quick = [
    t('换一组', 'Another set'),
    plan.paper === 'portrait' ? t('横版网格', 'Landscape grid') : t('竖版网格', 'Portrait grid'),
    proposal.tone === 'warm' ? t('再冷一点', 'Cooler') : t('再暖一点', 'Warmer'),
    t('换个标题', 'New title'),
  ]
  const isCurrent = edit && session.index === 0
  const hooks = edit || !atStart
  const title = plan.title || t('未命名画布', 'Untitled')
  const placeholder = atStart
    ? samples[0][lang]
    : t(
        '例如「保留第 1 张，换一组，改为横版拼贴」',
        'Try “Keep #1, another set, landscape collage”',
      )
  const mainLabel = edit ? t('应用到画布', 'Apply edits') : t('存为新画布', 'Save as new')
  if (multi)
    return (
      <VariantLab
        {...{ zh, pool, positive, target, problem, adopt }}
        doc={proposal.doc}
        startCanvas={edit || !!session.index || !!current.pins.length}
        finish={finishVariant}
        exit={() => compareThree(false)}
        fromDesigner
        initialBrief={text || current.message}
      />
    )
  return (
    <main className="td-design-room">
      <div className="td-design-head">
        <div className="td-design-heading">
          <button
            className="td-design-icon"
            aria-label={t('返回灵感工作台', 'Back to studio')}
            onClick={exit}
          >
            <ArrowLeft />
          </button>
          <h1>{t('设计助手', 'Design assistant')}</h1>
        </div>
        <div className="td-design-seg">
          <button aria-pressed={!edit} onClick={() => switchMode(false)}>
            {t('新建设计', 'New design')}
          </button>
          <button aria-pressed={edit} onClick={() => switchMode(true)}>
            {t('修改当前画布', 'Edit current')}
          </button>
        </div>
        <div className="td-design-head-actions">
          <button
            className="td-design-icon"
            disabled={!images}
            title={t('导出预览稿', 'Export preview')}
            onClick={() => open('export')}
          >
            <ImageDown />
          </button>
          {edit && (
            <button className="td-design-light" disabled={blocked} onClick={() => useCanvas(true)}>
              <Copy />
              {t('存为副本', 'Save copy')}
            </button>
          )}
          <button
            className="td-design-dark"
            disabled={blocked || (edit && !changed)}
            onClick={() => useCanvas(!edit)}
          >
            {mainLabel}
            <ArrowRight />
          </button>
        </div>
      </div>
      {problem && (
        <p role="alert" className="td-design-error">
          {t(
            '本机存储不可用或已变化，请先导出预览稿再刷新。',
            'Storage unavailable or changed. Export your preview before reloading.',
          )}
        </p>
      )}
      <div className="td-design-grid">
        <div className="td-design-left" ref={preview}>
          <div className="td-design-toolbar">
            <button
              className="td-design-variants"
              disabled={compare}
              onClick={() => {
                compareThree(true)
                window.scrollTo({ top: 0 })
              }}
            >
              <Sparkles />
              {t('比较三版', '3 designs')}
            </button>
            <strong>
              {compare
                ? t('上一版', 'Previous')
                : session.index
                  ? t('方案 ', 'Version ') + String(session.index).padStart(2, '0')
                  : isCurrent
                    ? t('当前画布', 'Current canvas')
                    : sample.message
                      ? t('示例预览', 'Example')
                      : t('画布预览', 'Canvas')}
            </strong>
            <small>{designLabel(plan, zh)}</small>
            <div className="td-design-actions">
              <button
                disabled={!session.index}
                aria-pressed={compare}
                className="td-design-compare"
                onClick={() => showBase(!compare)}
              >
                {compare ? t('看新版', 'Latest') : t('对比上版', 'Compare')}
              </button>
              <button
                className="td-design-icon"
                title={t('撤销', 'Undo')}
                disabled={!session.index}
                onClick={() => jump(session.index - 1)}
              >
                <Undo2 />
              </button>
              <button
                className="td-design-icon"
                title={t('重做', 'Redo')}
                disabled={session.index === session.steps.length - 1}
                onClick={() => jump(session.index + 1)}
              >
                <Redo2 />
              </button>
              <button
                className="td-design-icon"
                title={t('放大预览', 'Enlarge')}
                disabled={!images}
                onClick={() => open('preview')}
              >
                <Maximize />
              </button>
            </div>
          </div>
          <div className={'td-design-bed' + (compare ? ' td-design-old' : '')}>
            {images ? (
              <canvas
                ref={canvas}
                aria-label={title}
                role="img"
                width={w * 1.5}
                height={h * 1.5}
                style={{ aspectRatio: w + '/' + h, width: 'min(100cqw,' + (100 * w) / h + 'cqh)' }}
              />
            ) : failed ? (
              <button
                className="td-design-light"
                onClick={() => {
                  retry()
                  resize(screen + 1)
                }}
              >
                {t('素材加载失败，重试', 'Retry loading')}
              </button>
            ) : (
              <p role="status">{t('正在准备画布…', 'Preparing canvas…')}</p>
            )}
          </div>
          <div className="td-design-bottom">
            <div>
              <strong>
                {t('选图', 'Images')} <small>{figures.length}</small>
              </strong>
              <small>
                {compare
                  ? t('查看上一版', 'Previous version')
                  : t('点图固定，换图时保留', 'Pin to keep')}
              </small>
            </div>
            <div className="td-design-thumbs">
              {figures.map((a, i) => {
                const fixed = view.pins.includes(a.id) || a.locked
                const caption =
                  (a.locked
                    ? t('已锁定', 'Locked')
                    : fixed
                      ? t('取消固定', 'Unpin')
                      : t('固定', 'Pin')) +
                  ' ' +
                  (i + 1) +
                  ' · ' +
                  workTitle(byId[a.id], zh)
                return (
                  <button
                    key={a.id}
                    title={caption}
                    aria-label={caption}
                    disabled={a.locked || compare}
                    aria-pressed={fixed}
                    onClick={() => {
                      setSession(pinDesign(session, a.id))
                      report('')
                    }}
                  >
                    <img src={path(byId[a.id])} alt="" />
                    <b>{i + 1}</b>
                    {fixed && <i>{a.locked ? <Lock /> : <Pin />}</i>}
                  </button>
                )
              })}
            </div>
          </div>
          {clipped.length > 0 && (
            <p className="td-design-error">
              {t(
                '部分文字超出边框。请缩短文字或在工作台调字号。',
                'Text is clipped. Shorten it or resize in the studio.',
              )}
            </p>
          )}
        </div>
        <section className="td-design-chat" aria-label={t('设计对话', 'Design conversation')}>
          <div className="td-design-topline">
            <span>
              <Sparkles />
              {t('灵感对话', 'Creative brief')}
            </span>
            {session.steps.length > 1 && (
              <button
                className="td-design-inline"
                aria-expanded={history}
                onClick={() => expand(!history)}
              >
                {history ? <X /> : <History />}
                {history ? t('关闭', 'Close') : t('版本记录', 'Versions')}
              </button>
            )}
          </div>
          {history ? (
            <div className="td-design-history">
              {session.steps.map((step, i) => (
                <button
                  key={i}
                  aria-current={i === session.index ? 'step' : undefined}
                  onClick={() => (i === session.index ? expand(false) : jump(i))}
                >
                  <small>{i ? String(i).padStart(2, '0') : t('起点', 'Start')}</small>
                  <span>
                    {step.message || step.proposal.doc.title}
                    <small>
                      {designLabel(step.proposal.doc, zh)} · {step.proposal.doc.title}
                    </small>
                  </span>
                  {session.index === i && <Check />}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="td-design-flow">
                {atStart ? (
                  <div className="td-design-intro">
                    <h2>{t('想做一张怎样的灵感板？', 'What do you have in mind?')}</h2>
                    <p>
                      {t(
                        '写下主题和氛围，我会从图库里选图，搭配版式、色彩和标题。',
                        'Describe a mood. I’ll choose images, arrange the layout and pair a palette with a title.',
                      )}
                    </p>
                    <div className="td-design-samples">
                      {samples.map((s, i) => {
                        const a = pool.find((a) => a.id === s[2])
                        return (
                          <button key={s[2]} onClick={() => submit(s[lang], true)}>
                            {a ? <img alt="" src={path(a)} /> : <Sparkles />}
                            <span>
                              {zh
                                ? ['清冷复古的旅行', '低饱和的城市雨夜', '自然光下的极简家居'][i]
                                : [
                                    'Vintage travels',
                                    'City lights in the rain',
                                    'Sunlit interiors',
                                  ][i]}
                            </span>
                            <ChevronRight />
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : (
                  <>
                    {session.index > 0 ? (
                      <div className="td-design-answer" aria-live="polite">
                        <div className="td-design-bubble">{current.message}</div>
                        <h2>{proposal.doc.title || t('未命名画布', 'Untitled')}</h2>
                        <p>{proposal.note}</p>
                        {!!look.colors.length && (
                          <div className="td-design-strip">
                            {look.colors.map((color) => (
                              <span key={color} title={color} style={{ backgroundColor: color }} />
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="td-design-intro">
                        <h2>
                          {edit
                            ? t('这张画布想怎么改？', 'What would you change?')
                            : t('哪些图片想留下？', 'Which images stay?')}
                        </h2>
                        <p>
                          {t(
                            '试试「换掉第 2 张」「底色改成米白」「标题改为《远山》」。编号对应预览下方的选图。',
                            'Try “Replace #2”, “Cream background” or “Title: Wild skies”. Use the numbers below the canvas.',
                          )}
                        </p>
                      </div>
                    )}
                    <div className="td-design-suggest">
                      {quick.map((q, i) => (
                        <button key={q} onClick={() => submit(q)}>
                          {i === 0 && <RefreshCw />}
                          {q}
                        </button>
                      ))}
                    </div>
                    <p className="td-design-tip">
                      {t(
                        '输入主题可重新选图。改版式会重排，冷暖调整只影响底色和文字。',
                        'A subject changes the image set. Layout edits reflow layers. Warmth affects paper and text.',
                      )}
                    </p>
                  </>
                )}
              </div>
              <div className="td-design-compose">
                {error && (
                  <p className="td-design-error" role="alert">
                    {error}
                  </p>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    submit(text)
                  }}
                >
                  <textarea
                    ref={area}
                    value={text}
                    onChange={(e) => {
                      write(e.target.value)
                      report('')
                    }}
                    maxLength={180}
                    rows={2}
                    placeholder={placeholder}
                    aria-label={t('设计要求', 'Design instructions')}
                    onKeyDown={(e) => {
                      if (
                        e.key === 'Enter' &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing &&
                        e.keyCode !== 229
                      ) {
                        e.preventDefault()
                        submit(text)
                      }
                    }}
                  />
                  <div className="td-design-send">
                    <small>{text.length} / 180</small>
                    <button className="td-design-dark" disabled={!text.trim()}>
                      {hooks ? t('发送', 'Send') : t('生成方案', 'Create design')}
                      <ArrowUp />
                    </button>
                  </div>
                </form>
                <label className="td-design-preference">
                  <Fingerprint />
                  {target
                    ? t('选图时参考我的审美', 'Use my taste profile')
                    : t('收藏图片后可按你的偏好选图', 'Save images to personalize results')}
                  {target && (
                    <input
                      type="checkbox"
                      role="switch"
                      checked={personal}
                      onChange={(e) => {
                        setPersonal(e.target.checked)
                        if (!edit && !session.index && !current.pins.length) saveFresh(undefined)
                      }}
                    />
                  )}
                </label>
              </div>
            </>
          )}
        </section>
      </div>
      <p className="td-design-foot">
        {t(
          '在本机按关键词和设计指令生成。对话仅留在本页，保存后可在灵感工作台继续编辑。',
          'Local keyword and command matching. Messages stay on this page. Save to keep editing in the studio.',
        )}
      </p>
      {modal && (
        <MoodExport
          doc={plan}
          zh={zh}
          images={images}
          colors={look.colors}
          clipped={clipped.length}
          preview={modal === 'preview'}
          close={() => open('')}
        />
      )}
    </main>
  )
}
