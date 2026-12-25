'use client'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Fingerprint,
  Maximize2,
  ImageDown,
  Sparkles,
  RefreshCw,
  Blend,
  Pin,
  X,
  RotateCcw,
  Images,
  LayoutGrid,
  Palette,
  Type,
} from 'lucide-react'
import { byId, workTitle, path } from '../lib/studioGallery'
import { size, type Mood } from '../lib/moodTypes'
import { idsOf } from '../lib/moodProject'
import { drawBoard, clippedNotes } from '../lib/moodRender'
import { useImages } from './useMoodImages'
import { designVariants } from '../lib/designVariants'
import { describeVariation, mixDesign } from '../lib/variantMix'
import { preference } from '../lib/variantLearning'
import {
  parts,
  sources,
  singleMix,
  type Source,
  type Mix,
  type Part,
  type VariantResult,
} from '../lib/variantTypes'
import type { DesignInput } from '../lib/designTypes'
import { Dialog } from './ui'
import { useVariantMemory, VariantMemory } from './VariantMemory'
import MoodExport from './MoodExport'
import './variantLab.css'

const letters = ['A', 'B', 'C']
const icons = { images: Images, layout: LayoutGrid, colors: Palette, type: Type }
const names = {
  images: ['选图', 'Images'],
  layout: ['构图', 'Layout'],
  colors: ['配色', 'Palette'],
  type: ['文字', 'Type'],
}
const samples = [
  ['清冷复古的旅行', 'Cool vintage travel'],
  ['落日海岸', 'Coastal sunset'],
  ['低饱和城市雨夜', 'Muted rainy city at night'],
  ['自然光下的极简家居', 'Minimal home in natural light'],
  ['蓝色极简建筑', 'Minimal blue architecture'],
]
function partLabel(p: Part, zh: boolean) {
  return names[p][zh ? 0 : 1]
}
type ImagesMap = Map<string, HTMLImageElement>
function BoardView({
  doc,
  images,
  palette,
  title,
  large = false,
}: {
  doc: Mood
  images: ImagesMap
  palette: string[]
  title: string
  large?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { w, h } = size(doc.paper)
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (ctx) drawBoard(ctx, doc, images, palette)
  }, [doc, images, palette])
  return (
    <canvas
      role="img"
      aria-label={title}
      ref={ref}
      style={{ aspectRatio: w + '/' + h }}
      width={w * (large ? 1.5 : 1)}
      height={h * (large ? 1.5 : 1)}
    />
  )
}
const same = (mix: Mix) => parts.every((k) => mix[k] === mix.images)
function swatches(palette: string[]) {
  return (
    <div className="tv37-swatches" aria-label={palette.join(' ')}>
      {palette.map((c, i) => (
        <span key={i} style={{ backgroundColor: c }} title={c} />
      ))}
    </div>
  )
}
function truncated(doc: Mood) {
  const ctx =
    typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
  return ctx ? clippedNotes(ctx, doc).length : 0
}
type Batch = {
  brief: string
  round: number
  base: boolean
  pin?: string
  response: VariantResult
  profile: boolean
}
type Selection = { batch: Batch; mix: Mix }
type Props = DesignInput & {
  doc: Mood
  problem?: string
  startCanvas: boolean
  fromDesigner?: boolean
  initialBrief?: string
  exit: () => void
  adopt: (doc: Mood) => boolean
  finish: (message: string) => void
}

export default function VariantLab({
  zh,
  pool,
  positive,
  target,
  doc,
  problem,
  startCanvas,
  exit,
  adopt,
  finish,
  initialBrief,
  fromDesigner,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const lang = zh ? 0 : 1
  const memory = useVariantMemory()
  function create(
    brief: string,
    base: boolean,
    round = 0,
    pin?: string,
    profile = !!target,
  ): Batch {
    const response = designVariants({
      brief,
      round,
      base: base ? doc : undefined,
      zh,
      pool,
      pinned: pin ? [pin] : [],
      positive: profile ? positive : [],
      target: profile ? target : undefined,
    })
    return { brief, round, base, pin, response, profile }
  }
  const [text, write] = useState(initialBrief?.trim() || samples[0][lang])
  const [selection, setSelection] = useState<Selection>(() => ({
    batch: create(text, startCanvas),
    mix: singleMix(0),
  }))
  const [prior, remember] = useState<Selection>()
  const [error, flag] = useState('')
  const [modal, show] = useState<'settings' | 'mix' | 'preview' | 'export' | ''>('')
  const [exportDoc, setExport] = useState<Mood>()
  const [returnMix, backToMix] = useState(false)
  const [savedMix, beforeMix] = useState<Mix>(singleMix(0))
  const field = useRef<HTMLInputElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  function focusSheet(i: Source) {
    const row = strip.current
    const card = row?.children[i]
    if (row && card && row.scrollWidth > row.clientWidth) {
      const delta = card.getBoundingClientRect().left - row.children[0].getBoundingClientRect().left
      row.scrollTo({ left: delta })
    }
  }
  const { batch, mix } = selection
  const { base, brief, round, pin, response, profile } = batch
  useLayoutEffect(() => {
    focusSheet(same(selection.mix) ? selection.mix.images : 0)
  }, [batch])
  const group = response.value
  const docs = group?.docs
  const key = (i: Source) => (docs ? idsOf(docs[i]).join(',') : '')
  const loads = [useImages(key(0)), useImages(key(1)), useImages(key(2))]
  const images = loads[mix.images].images
  const failed = loads.some((r) => r.failed)
  const retry = () =>
    loads.forEach((r) => {
      if (r.failed) r.retry()
    })
  const exportIndex = docs && exportDoc ? docs.indexOf(exportDoc) : -1
  const exportImages = exportIndex >= 0 ? loads[exportIndex].images : images
  const summaries = useMemo(() => docs?.map((d) => describeVariation(d, zh)) ?? [], [docs, zh])
  const hint = useMemo(
    () =>
      docs ? preference(memory.data, docs, zh) : { recommended: null, traits: [], reason: '' },
    [docs, memory.data, zh],
  )
  const assembled = useMemo(() => (docs ? mixDesign(docs, mix) : null), [docs, mix])
  const chosen = same(mix) ? letters[mix.images] : t('混搭', 'Mix')
  const chosenName = same(mix) ? t('方案 ', 'Design ') + chosen : t('混搭方案', 'Custom mix')
  const chips = parts.map((k) => partLabel(k, zh) + ' ' + letters[mix[k]]).join(' · ')
  const dirty = !base && text.trim() !== brief
  const briefLabel =
    dirty || !group ? t('生成三套方案', 'Generate designs') : t('换一组', 'New set')
  const close = () => {
    show('')
    backToMix(false)
  }
  function run(
    newBrief: string,
    useBase = base,
    roll = 0,
    lead = pin,
    personal = profile,
    allowEmpty = false,
    preserveInput = false,
  ) {
    const normalized = newBrief.trim()
    const candidate = create(
      normalized,
      useBase,
      roll,
      useBase ? undefined : lead || undefined,
      personal,
    )
    if (!candidate.response.value && !allowEmpty && group) {
      flag(candidate.response.error || t('请换一个主题。', 'Try a different brief.'))
      return
    }
    remember(selection)
    setSelection({ batch: candidate, mix: singleMix(0) })
    if (!preserveInput) write(normalized)
    flag('')
    close()
  }
  function submit() {
    if (!base && !text.trim()) {
      field.current?.focus()
      flag(t('请输入主题和风格。', 'Describe a subject and style.'))
      return
    }
    run(text, base, dirty ? 0 : round + 1)
  }
  function previous() {
    if (!prior) return
    remember(selection)
    setSelection(prior)
    write(prior.batch.brief)
    flag('')
    close()
  }
  function pick(i: Source) {
    setSelection((s) => ({ ...s, mix: singleMix(i) }))
  }
  function tweak(k: Part, i: Source) {
    setSelection((s) => ({ ...s, mix: { ...s.mix, [k]: i } }))
  }
  function inspect(value: Mood, preview: boolean, again = false) {
    setExport(value)
    backToMix(again)
    show(preview ? 'preview' : 'export')
  }
  function save() {
    if (!assembled || !docs || problem || !images) return
    if (!adopt(assembled)) {
      flag(t('未能保存草稿，请先导出工程。', 'Draft not saved. Export the project first.'))
      return
    }
    const learned = memory.record(docs, mix)
    finish(
      learned === 'failed'
        ? t('画布已保存，本次偏好未能保存', 'Canvas saved. Preferences could not be saved.')
        : learned === 'recorded'
          ? t('已存为新画布，并记录设计偏好', 'Saved a new canvas and learned your preferences')
          : t('已存为新画布', 'Saved a new canvas'),
    )
    window.scrollTo({ top: 0 })
  }
  const saveButton = (
    <button className="tv37-solid" onClick={save} disabled={!images || !assembled || !!problem}>
      {t('存入工作台', 'Save to studio')}
      <ArrowRight />
    </button>
  )
  const storageInfo = problem
    ? t(
        '本机草稿已变化或存储不可用，请先导出工程。',
        'Storage unavailable or changed. Export your project first.',
      )
    : memory.error
      ? t('无法读取或保存偏好，已暂停学习。', 'Preferences unavailable. Learning paused.')
      : ''
  const settings = (
    <button className="tv37-line tv37-pref" onClick={() => show('settings')}>
      <Fingerprint />
      {t('设计偏好', 'Preferences')}
      <span>{memory.data.enabled ? memory.data.choices.length : t('已暂停', 'Off')}</span>
    </button>
  )
  const unpin = () => run(brief, false, round, '', profile, false, true)
  const selectedHeader = assembled?.title || t('未命名画布', 'Untitled')
  return (
    <main className="tv37">
      <div className="tv37-top">
        <button
          className="tv37-icon"
          aria-label={
            fromDesigner
              ? t('返回设计助手', 'Back to assistant')
              : t('返回灵感工作台', 'Back to studio')
          }
          onClick={exit}
        >
          <ArrowLeft />
        </button>
        <h1>{t('多方案设计', 'Design variations')}</h1>
        <div className="tv37-tabs">
          {[false, true].map((b) => (
            <button
              key={String(b)}
              aria-pressed={base === b}
              onClick={() => {
                if (b !== base) run(text, b, 0, '', profile, true)
              }}
            >
              {b ? t('同图试排', 'Same images') : t('按主题生成', 'From a brief')}
            </button>
          ))}
        </div>
        {settings}
      </div>
      {base ? (
        <div className="tv37-base">
          <div className="tv37-photos">
            {idsOf(doc)
              .slice(0, 5)
              .map((id) => (
                <img key={id} src={path(byId[id])} alt={workTitle(byId[id], zh)} />
              ))}
          </div>
          <div>
            <strong>{doc.title || t('未命名画布', 'Untitled')}</strong>
            <small>
              {t(
                '保留原有选图、裁切与文案。保存时将新建画布。',
                'Keep images, crops and copy. Saves a new canvas.',
              )}
            </small>
          </div>
          <button className="tv37-solid" onClick={submit} disabled={!group}>
            <RefreshCw />
            {t('换一组搭配', 'Remix styles')}
          </button>
        </div>
      ) : (
        <>
          <form
            className="tv37-prompt"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <Sparkles />
            <input
              ref={field}
              aria-label={t('描述设计需求', 'Design brief')}
              value={text}
              maxLength={180}
              onChange={(e) => {
                write(e.target.value)
                flag('')
              }}
              placeholder={t(
                '例如「海边日落，4 张，横版」',
                'Try “Coastal sunset, 4 images, landscape”',
              )}
            />
            {!!text && (
              <button
                type="button"
                className="tv37-icon"
                title={t('清空输入', 'Clear brief')}
                onClick={() => {
                  write('')
                  flag('')
                  field.current?.focus()
                }}
              >
                <X />
              </button>
            )}
            {target && (
              <label className="tv37-profile">
                <input
                  type="checkbox"
                  checked={profile}
                  onChange={(e) => run(brief, false, round, pin, e.target.checked, false, true)}
                />
                {t('参考审美画像', 'Use my taste')}
              </label>
            )}
            <button className="tv37-solid" type="submit" disabled={!text.trim()}>
              {dirty || !group ? <Sparkles /> : <RefreshCw />}
              {briefLabel}
            </button>
          </form>
          <div className="tv37-samples">
            {samples.map((s, i) => (
              <button
                key={i}
                aria-pressed={s[lang] === brief}
                onClick={() => run(s[lang], false, 0, '')}
              >
                {s[lang]}
              </button>
            ))}
          </div>
        </>
      )}
      {pin && !base && (
        <div className="tv37-pin">
          <Pin />
          <img src={path(byId[pin])} alt="" />
          {t('共同首图', 'Shared first image')} · {workTitle(byId[pin], zh)}
          <button
            className="tv37-icon"
            aria-label={t('取消固定首图', 'Remove shared image')}
            onClick={unpin}
          >
            <X />
          </button>
        </div>
      )}
      {(error || response.error || storageInfo) && (
        <p className="tv37-error" role="alert">
          {error || response.error || storageInfo}
        </p>
      )}
      {!group && prior?.batch.response.value && (
        <button className="tv37-line" onClick={previous}>
          <RotateCcw />
          {t('返回上组方案', 'Restore previous set')}
        </button>
      )}
      {group && docs && assembled && (
        <>
          <div className="tv37-info">
            <span aria-live="polite">
              {dirty
                ? t('正在展示「' + brief + '」', 'Showing “' + brief + '”')
                : base
                  ? t('原图试排', 'Same images')
                  : group.tags.slice(0, 4).join(' · ') || brief}
            </span>
            <span className="tv37-count">
              {base ? t('每套 ', 'Each ') : t('共 ', 'Total ')}
              {base ? idsOf(doc).length : new Set(docs.flatMap(idsOf)).size}
              {t(' 张图', ' images')}
            </span>
            {prior && (
              <button className="tv37-text" onClick={previous}>
                <RotateCcw />
                {t('切换上组', 'Previous set')}
              </button>
            )}
            {hint.recommended !== null && (
              <button className="tv37-hint" onClick={() => show('settings')}>
                <Fingerprint />
                {hint.reason}
              </button>
            )}
          </div>
          {group.warnings.length > 0 && (
            <p className="tv37-info-note">{group.warnings.join(' ')}</p>
          )}
          <div className="tv37-sheets" ref={strip}>
            {sources.map((i) => {
              const { images, failed } = loads[i]
              const design = docs[i],
                letter = letters[i],
                title = design.title || t('未命名画布', 'Untitled')
              const info = summaries[i],
                active = same(mix) && mix.images === i
              const lead = idsOf(design)[0]
              const fav = hint.recommended === i
              return (
                <article key={i} data-active={active} className="tv37-sheet">
                  <div className="tv37-card-head">
                    <button
                      className="tv37-vote"
                      aria-pressed={active}
                      aria-label={t('选择方案 ', 'Choose design ') + letter}
                      onClick={() => pick(i)}
                    >
                      <b>{letter}</b>
                      <strong>{title}</strong>
                      {active && <Check />}
                    </button>
                    {fav && <span className="tv37-badge">{t('偏好推荐', 'For you')}</span>}
                    {!base && lead && (
                      <button
                        className="tv37-icon"
                        title={
                          pin
                            ? t('取消固定首图', 'Unpin first image')
                            : t('全组使用 ', 'Use ') + letter + t(' 的首图', ' lead for all')
                        }
                        aria-pressed={!!pin}
                        onClick={() =>
                          pin ? unpin() : run(brief, false, 0, lead, profile, false, true)
                        }
                      >
                        <Pin />
                      </button>
                    )}
                    <button
                      className="tv37-icon"
                      title={t('放大方案 ', 'Enlarge ') + letter}
                      disabled={!images}
                      onClick={() => inspect(design, true)}
                    >
                      <Maximize2 />
                    </button>
                  </div>
                  <button
                    className="tv37-picture"
                    disabled={!images}
                    onClick={() => inspect(design, true)}
                    aria-label={t('预览方案 ', 'Preview ') + letter}
                  >
                    {images ? (
                      <BoardView
                        doc={design}
                        images={images}
                        palette={info.palette}
                        title={title}
                      />
                    ) : (
                      <span>
                        {failed
                          ? t('素材不可用', 'Image unavailable')
                          : t('正在排版…', 'Arranging…')}
                      </span>
                    )}
                  </button>
                  <div className="tv37-details">
                    <div className="tv37-lineup">
                      <b>{info.layout}</b>
                      {swatches(info.palette)}
                    </div>
                    <div className="tv37-tags">
                      {info.tags.slice(0, 3).map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                    </div>
                    <div className="tv37-detail">
                      <span>{info.images}</span>
                      <span>{info.type}</span>
                    </div>
                    <div className="tv37-choose">
                      <button className="tv37-line" aria-pressed={active} onClick={() => pick(i)}>
                        {active ? <Check /> : null}
                        {active ? t('已选 ', 'Selected ') : t('选择 ', 'Choose ')}
                        {letter}
                      </button>
                      <button
                        className="tv37-icon"
                        title={t('导出方案 ', 'Export ') + letter}
                        onClick={() => inspect(design, false)}
                      >
                        <ImageDown />
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
          {failed && (
            <button className="tv37-line" onClick={retry}>
              {t('重新加载素材', 'Retry images')}
            </button>
          )}
          <div className="tv37-bottom">
            <div className="tv37-jump">
              {sources.map((i) => (
                <button
                  key={i}
                  aria-label={t('切换到方案 ', 'Switch to design ') + letters[i]}
                  aria-pressed={same(mix) && mix.images === i}
                  onClick={() => {
                    pick(i)
                    focusSheet(i)
                  }}
                >
                  {letters[i]}
                </button>
              ))}
            </div>
            <div className="tv37-current" data-mixed={!same(mix)}>
              <strong>
                {chosenName} · {selectedHeader}
              </strong>
              <small>
                {same(mix)
                  ? memory.data.enabled
                    ? t('存为新画布并学习本次选择', 'Save a new canvas and learn this choice')
                    : t('存为新画布，偏好学习已暂停', 'Save a new canvas. Learning paused.')
                  : chips}
              </small>
            </div>
            <button
              disabled={!images}
              className="tv37-line"
              onClick={() => {
                beforeMix(mix)
                show('mix')
              }}
            >
              <Blend />
              {t('混搭方案', 'Mix designs')}
            </button>
            {saveButton}
          </div>
        </>
      )}
      {modal === 'settings' && (
        <VariantMemory
          zh={zh}
          memory={memory}
          traits={hint.traits}
          reason={hint.reason}
          close={close}
        />
      )}
      {modal === 'mix' && docs && assembled && images && (
        <Dialog name="tv37-mix" title={t('混搭方案', 'Mix designs')} close={close}>
          <h2>
            <Blend />
            {t('混搭方案', 'Mix designs')}
          </h2>
          <div className="tv37-mix-grid">
            <div className="tv37-live">
              <div className="tv37-display">
                <BoardView
                  doc={assembled}
                  images={images}
                  palette={summaries[mix.colors].palette}
                  title={selectedHeader}
                  large
                />
              </div>
              <div className="tv37-row">
                <small>{chips}</small>
                <button
                  className="tv37-icon"
                  onClick={() => inspect(assembled, true, true)}
                  title={t('放大混搭方案', 'Enlarge mix')}
                >
                  <Maximize2 />
                </button>
                <button
                  className="tv37-icon"
                  onClick={() => inspect(assembled, false, true)}
                  title={t('导出混搭方案', 'Export mix')}
                >
                  <ImageDown />
                </button>
              </div>
            </div>
            <div className="tv37-controls">
              {parts.map((k) => {
                const Icon = icons[k]
                const label = partLabel(k, zh)
                return (
                  <div key={k} className="tv37-part">
                    <div className="tv37-row">
                      <Icon />
                      <strong>{label}</strong>
                      <small>{k === 'type' ? docs[mix.type].title : summaries[mix[k]][k]}</small>
                    </div>
                    <div className="tv37-picks">
                      {sources.map((i) => (
                        <button
                          key={i}
                          aria-pressed={mix[k] === i}
                          disabled={k === 'images' && !loads[i].images}
                          aria-label={label + ' ' + letters[i]}
                          title={summaries[i][k]}
                          onClick={() => tweak(k, i)}
                        >
                          <b>{letters[i]}</b>
                          {k === 'colors' ? (
                            swatches(summaries[i].palette)
                          ) : k === 'images' ? (
                            <div className="tv37-photos">
                              {idsOf(docs[i])
                                .slice(0, 3)
                                .map((id) => (
                                  <img key={id} alt="" src={path(byId[id])} />
                                ))}
                            </div>
                          ) : (
                            <span>
                              {k === 'type'
                                ? summaries[i].type.split(' · ')[0]
                                : summaries[i].layout.split(' · ')[0]}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
              {truncated(assembled) > 0 && (
                <p className="tv37-error">
                  {t(
                    '部分文字超出画框，可在工作台调整。',
                    'Text clips in this frame. Adjust it in the studio.',
                  )}
                </p>
              )}
              {(storageInfo || error) && (
                <p className="tv37-error" role="alert">
                  {storageInfo || error}
                </p>
              )}
              <div className="tv37-row">
                <button
                  className="tv37-text"
                  onClick={() => setSelection((s) => ({ ...s, mix: savedMix }))}
                >
                  <RotateCcw />
                  {t('重置', 'Reset')}
                </button>
                {saveButton}
              </div>
            </div>
          </div>
        </Dialog>
      )}
      {(modal === 'preview' || modal === 'export') && exportDoc && (
        <MoodExport
          doc={exportDoc}
          zh={zh}
          images={exportImages}
          colors={describeVariation(exportDoc, zh).palette}
          clipped={truncated(exportDoc)}
          preview={modal === 'preview'}
          close={() => {
            show(returnMix ? 'mix' : '')
            backToMix(false)
          }}
        />
      )}
    </main>
  )
}
