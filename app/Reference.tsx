'use client'

import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import {
  ImagePlus,
  LockKeyhole,
  Layers,
  Check,
  Plus,
  Repeat2,
  X,
  Images,
  Shuffle,
  Paintbrush,
} from 'lucide-react'
import { all, axes, byId, categories, category, desc, path, label, tags } from '../lib/gallery'
import type { Art, Cat } from '../lib/engine'
import index from '../lib/reference-index.json'
import type { Mode, PhotoProblem } from '../lib/reference'
import { inspect, messages, fromGallery, type Result, type Input } from './readVisual'
import PhotoComparison from './PhotoComparison'
import PaletteEdit from './PaletteEdit'
import SampleLibrary from './SampleLibrary'
import { series } from '../lib/samples'
import { Grid, Palette, type Tools } from './ui'
import {
  describeReferences,
  frequentLabels,
  rankReferences,
  referenceLimit,
} from '../lib/visualSet'
import './reference.css'

type Props = {
  tools: Tools
  onBack: () => void
  onColor: (hex: string) => void
  target?: number[]
  onBoard: (ids: string[], title?: string) => void
  initialPhotos?: Art[]
  hidden?: string[]
}
type Issue = PhotoProblem | 'duplicate'
const library = Object.values(index)
const none: string[] = []

export default function Reference({
  tools,
  onBack,
  onColor,
  target,
  onBoard,
  hidden = none,
  initialPhotos = [],
}: Props) {
  const zh = tools.zh
  const t = (cn: string, en: string) => (zh ? cn : en)
  const input = useRef<HTMLInputElement>(null)
  const replace = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)
  const [photos, setPhotos] = useState<Result[]>(() =>
    initialPhotos.slice(0, referenceLimit).map(fromGallery),
  )
  const [seriesId, setSeries] = useState(() =>
    Math.max(
      0,
      series.findIndex((s) => s.ids.join() === initialPhotos.map((a) => a.id).join()),
    ),
  )
  const theme = series[seriesId]
  const samples = theme.ids.map((id) => byId[id])
  const themeName = zh ? theme.zh : theme.en
  const onScreen = useRef<HTMLDivElement>(null)
  const [focus, setFocus] = useState<number | null>(null)
  const [progress, setProgress] = useState('')
  const [issues, setIssues] = useState<Issue[]>([])
  const [over, setOver] = useState(false)
  const [cat, setCat] = useState<Cat | ''>('')
  const [mode, setMode] = useState<Mode>('balanced')
  const [count, setCount] = useState(12)
  const [picks, setPicks] = useState<string[] | null>(null)
  const [showSamples, toggleSamples] = useState(false)
  const [editing, setEditing] = useState(false)
  const busy = !!progress
  const active = useMemo(() => (focus === null ? photos : [photos[focus]]), [focus, photos])
  const visual = useMemo(() => active.map((item) => item.data), [active])
  const selected = active.length === 1 ? active[0] : null
  const analysis = useMemo(() => describeReferences(visual, library, target), [visual, target])
  const ranked = useMemo(
    () =>
      rankReferences(visual, index, mode, [
        ...photos.flatMap((photo) => (photo.example ? [photo.example.id] : [])),
        ...hidden,
      ])
        .map((id) => byId[id])
        .filter(Boolean),
    [visual, mode, photos, hidden],
  )
  const items = ranked.filter((a) => !cat || a.cat === cat)
  const neighbors = items.slice(0, 8)
  const recurring = frequentLabels(neighbors.map(tags))
  const colors = selected?.example?.palette ?? analysis?.colors ?? []
  const labels = axes(zh)
  const choose = t('选择图片', 'Choose photos')
  const used = photos.flatMap((photo) => (photo.example ? [photo.example.id] : []))
  const fullTheme = used.length === photos.length && theme.ids.join() === used.join()
  function inspectOne(i: number | null) {
    setFocus(i)
    setCount(12)
    onScreen.current?.scrollIntoView({ block: 'start' })
  }
  const full = photos.length >= referenceLimit
  useEffect(() => {
    window.addEventListener('pagehide', clear)
    return () => {
      window.removeEventListener('pagehide', clear)
      request.current?.abort()
    }
  }, [])
  function cancel() {
    request.current?.abort()
    request.current = null
    setProgress('')
    setOver(false)
  }
  function update(next: Result[], position: number | null = null) {
    setPhotos(next)
    setFocus(position)
    setCat('')
    setCount(12)
    setPicks(null)
    toggleSamples(false)
    setEditing(false)
    setIssues([])
  }
  function clear() {
    cancel()
    update([])
    setMode('balanced')
  }
  async function load(sources: Input[], replaceAt?: number) {
    if (!sources.length || request.current) return
    if (replaceAt === undefined && photos.length + sources.length > referenceLimit) {
      setIssues(['multiple'])
      return
    }
    const controller = new AbortController()
    request.current = controller
    setIssues([])
    const next = [...photos]
    const failures = new Set<Issue>()
    // Decode serially. Cancel discards this batch but keeps previously analyzed photos.
    for (const [i, source] of sources.entries()) {
      setProgress(i + 1 + ' / ' + sources.length)
      const photo = await inspect(source, controller.signal).catch(() => 'decode' as const)
      if (controller.signal.aborted) return
      if (typeof photo === 'string') failures.add(photo)
      else if (next.some((x) => JSON.stringify(x.data) === JSON.stringify(photo.data)))
        failures.add('duplicate')
      else if (replaceAt !== undefined) next[replaceAt] = photo
      else next.push(photo)
    }
    request.current = null
    setProgress('')
    if (next.length > photos.length) update(next)
    else if (replaceAt !== undefined && !failures.size) update(next, focus)
    setIssues([...failures])
  }
  function accept(files: FileList | null) {
    if (!files?.length || busy) return
    if (files.length > referenceLimit - photos.length) return setIssues(['multiple'])
    void load(Array.from(files, (file) => ({ file })))
  }
  const drag = (e: DragEvent) => {
    e.preventDefault()
    if (e.dataTransfer.types.includes('Files') && !busy) {
      e.dataTransfer.dropEffect = 'copy'
      setOver(true)
    }
  }
  const privacy = (
    <span className="ref-private">
      <LockKeyhole />
      {t(
        '仅在本机分析，离开页面后清除参考图。',
        'Analyzed on this device. Photos are discarded when you leave.',
      )}
    </span>
  )
  const modes: [Mode, string][] = [
    ['balanced', t('综合', 'Balanced')],
    ['color', t('色彩优先', 'Color')],
    ['layout', t('构图优先', 'Layout')],
  ]
  const examples = (
    <div className="ref-examples">
      <div className="between">
        <span className="select">
          <select
            aria-label={t('主题样图', 'Photo set')}
            value={seriesId}
            onChange={(e) => setSeries(Number(e.target.value))}
            disabled={busy}
          >
            {series.map((s, i) => (
              <option key={s.en} value={i}>
                {zh ? s.zh : s.en}
              </option>
            ))}
          </select>
        </span>
        <button
          type="button"
          className="textBtn"
          onClick={() => setSeries((seriesId + 1) % series.length)}
          disabled={busy}
        >
          <Shuffle size={16} />
          {t('换一组', 'Next set')}
        </button>
      </div>
      <div className="ref-samples">
        {samples.map((art, i) => (
          <button
            key={art.id}
            onClick={() => load([{ example: art }])}
            disabled={busy}
            aria-label={t('分析样图', 'Analyze example') + ' ' + (i + 1) + ' · ' + desc(art, zh)}
          >
            <img src={path(art)} alt={desc(art, zh)} draggable={false} />
          </button>
        ))}
      </div>
      <div className="ref-demo-actions">
        <button
          className="primary"
          onClick={() => load(samples.map((example) => ({ example })))}
          disabled={busy}
        >
          <Layers size={17} />
          {t('一起分析 4 张', 'Try all four')}
        </button>
        <button className="outline" onClick={() => toggleSamples(true)} disabled={busy}>
          <Images size={17} />
          {t('自选样图', 'Choose examples')} · {all.length}
        </button>
      </div>
    </div>
  )
  return (
    <main className="wrap inner reference">
      <button className="textBtn ref-back" onClick={onBack}>
        {t('返回风格探索', 'Back to Explore')}
      </button>
      <a href="#photos" className="textBtn ref-back" style={{ marginInlineStart: 18 }}>
        <Images />
        {t('个人图库', 'My photos')}
      </a>
      <input
        hidden
        multiple
        type="file"
        ref={input}
        aria-label={choose}
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          accept(e.currentTarget.files)
          e.currentTarget.value = ''
        }}
      />
      <input
        hidden
        type="file"
        ref={replace}
        aria-label={t('更换图片', 'Replace photo')}
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          if (file && selected) void load([{ file }], focus ?? 0)
          e.currentTarget.value = ''
        }}
      />
      <div
        ref={onScreen}
        className={'ref-panel' + (over ? ' ref-over' : '')}
        onDragEnter={drag}
        onDragOver={drag}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
            setOver(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          accept(e.dataTransfer.files)
        }}
        aria-busy={busy}
      >
        {busy && (
          <div className="actions ref-progress">
            <span role="status">
              {t('正在分析', 'Analyzing')} · {progress}
            </span>
            <button className="textBtn" onClick={cancel}>
              {t('取消', 'Cancel')}
            </button>
          </div>
        )}
        {!!issues.length && (
          <p role="alert" className="ref-error">
            {issues.map((issue) => messages[issue][zh ? 0 : 1]).join(' ')}
          </p>
        )}
        {!analysis ? (
          <section className="ref-intro">
            <div className="ref-copy">
              <h1>
                {zh ? (
                  '以图找灵感'
                ) : (
                  <>
                    Find by <em>photo</em>
                  </>
                )}
              </h1>
              <p>
                {t(
                  '用自己的照片，或从图库中选 1–6 张样图。比较色彩、光影和构图，把喜欢的画面做成灵感板。',
                  'Choose 1–6 photos from your device or the gallery. Compare color, light and composition, then build a moodboard.',
                )}
              </p>
            </div>
            <button
              aria-label={choose}
              className="ref-drop"
              onClick={() => input.current?.click()}
              disabled={busy}
            >
              <span className="ref-symbol">
                <ImagePlus />
              </span>
              <span className="ref-drag">
                {over ? (
                  t('松开以分析图片', 'Drop to analyze')
                ) : (
                  <>
                    <span className="ref-drag-desktop">
                      {t('拖放图片到这里', 'Drop photos here')}
                    </span>
                    <span className="ref-drag-touch">
                      {t('从相册选择参考图', 'Pick reference photos')}
                    </span>
                  </>
                )}
              </span>
              <small>JPG · PNG · WebP　/　{t('每张最多 15 MB', '15 MB each')}</small>
              <span className="primary">{busy ? t('正在分析…', 'Analyzing…') : choose}</span>
            </button>
            {examples}
            <div className="ref-foot">{privacy}</div>
          </section>
        ) : (
          <section className="ref-details">
            <div>
              {fullTheme && <h3 className="ref-theme-name">{themeName}</h3>}
              <div className={'ref-preview ref-n' + photos.length}>
                {photos.map((photo, i) => {
                  const caption = t('参考图 ', 'Photo ') + (i + 1)
                  const img = (
                    <img
                      src={photo.preview}
                      alt={photo.example ? desc(photo.example, zh) : caption}
                      draggable={false}
                    />
                  )
                  return (
                    <div className="ref-slot" key={i}>
                      {photos.length > 1 ? (
                        <button
                          className="ref-zoom"
                          aria-label={t('单独分析', 'Inspect') + ' · ' + caption}
                          aria-pressed={focus === i}
                          disabled={busy}
                          onClick={() => {
                            setFocus(focus === i ? null : i)
                            setCount(12)
                          }}
                        >
                          {img}
                          <span>{i + 1}</span>
                        </button>
                      ) : (
                        img
                      )}
                      <button
                        className="round ref-delete"
                        disabled={busy}
                        aria-label={t('移除', 'Remove') + ' · ' + caption}
                        onClick={() =>
                          photos.length === 1 ? clear() : update(photos.filter((_, j) => j !== i))
                        }
                      >
                        <X size={16} />
                      </button>
                    </div>
                  )
                })}
              </div>
              <div className="actions">
                {!full && (
                  <button
                    className="textBtn"
                    onClick={() => input.current?.click()}
                    disabled={busy}
                  >
                    <ImagePlus />
                    {t('添加图片', 'Add photos')} · {photos.length}/6
                  </button>
                )}
                {selected && (
                  <button
                    className="textBtn"
                    onClick={() => replace.current?.click()}
                    disabled={busy}
                  >
                    <Repeat2 />
                    {t('更换图片', 'Replace photo')}
                  </button>
                )}
                {!full && (
                  <button
                    className="textBtn"
                    onClick={() => toggleSamples(!showSamples)}
                    aria-haspopup="dialog"
                    disabled={busy}
                  >
                    <Plus />
                    {t('添加样图', 'Add example')}
                  </button>
                )}
                {selected?.example && (
                  <button className="textBtn" onClick={() => tools.open(selected.example!)}>
                    {t('样图详情', 'Photo details')}
                  </button>
                )}
                <button className="textBtn" onClick={clear}>
                  {t('清空', 'Clear all')}
                </button>
              </div>
              {photos.length > 1 && (
                <p className="note ref-guide">
                  {focus === null ? (
                    t(
                      '点击任意图片，单独查看它的色卡和匹配结果。',
                      'Choose a photo to view its own palette and matches.',
                    )
                  ) : (
                    <button className="textBtn" disabled={busy} onClick={() => inspectOne(null)}>
                      <Layers />
                      {t('返回全部 ', 'Show all ')}
                      {photos.length}
                      {t(' 张', ' photos')}
                    </button>
                  )}
                </p>
              )}
            </div>
            <div className="ref-readout">
              <div className="pe-heading">
                <h1>
                  {active.length > 1
                    ? t('共同色卡', 'Shared palette')
                    : t('画面色卡', 'Photo palette')}
                  {focus !== null && <small> / {focus + 1}</small>}
                </h1>
                {!!colors.length && (
                  <button
                    className="outline"
                    aria-haspopup="dialog"
                    disabled={busy}
                    onClick={() => setEditing(true)}
                  >
                    <Paintbrush aria-hidden />
                    {t('调配色卡', 'Edit palette')}
                  </button>
                )}
              </div>
              <Palette key={colors.join()} colors={colors} zh={zh} />
              <p className="note">
                {active.length > 1
                  ? t(
                      '每张权重相同，合并近似色后按占比排序。点击复制 HEX 色值。',
                      'Each photo counts equally. Similar shades are grouped by share. Tap to copy HEX.',
                    )
                  : t(
                      '按颜色占比排序，点击复制 HEX 色值。',
                      'Most frequent colors first. Tap to copy HEX.',
                    )}
              </p>
              <div className="between ref-traits-title">
                <h3>
                  {active.length > 1
                    ? t('共同特征', 'Shared traits')
                    : t('画面特征', 'Visual traits')}
                </h3>
                {analysis.match !== null && (
                  <span>
                    {t('与我的 DNA 匹配', 'My DNA match')} <b>{analysis.match}</b> / 100
                  </span>
                )}
              </div>
              <p className="ref-tendencies">
                {analysis.common.length
                  ? analysis.common.map(({ i, direction, support }) => (
                      <span key={i}>
                        {labels[i][direction]}{' '}
                        {active.length > 1 && (
                          <small>
                            {support}/{active.length}
                          </small>
                        )}
                      </span>
                    ))
                  : active.length > 1
                    ? t('风格各异，尚无明显共性。', 'No strong shared direction.')
                    : t('各项特征较均衡。', 'Balanced visual traits.')}
              </p>
              {analysis.means.map((x, i) => (
                <div className="axis" key={i}>
                  <span>{labels[i][0]}</span>
                  <div
                    role="meter"
                    aria-label={labels[i].join(' – ')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(x * 100)}
                    title={t('图库百分位', 'Percentile') + ' ' + Math.round(x * 100)}
                  >
                    <i style={{ left: 100 * x + '%' }} />
                  </div>
                  <span>{labels[i][1]}</span>
                </div>
              ))}
              <p className="note">
                {active.length > 1
                  ? t(
                      '圆点为图库百分位的平均值。至少三分之二的图片有相同倾向时，显示对应张数。',
                      'Dots show mean gallery percentiles. Counts mark traits shared by at least two thirds of the set.',
                    )
                  : t(
                      '圆点表示该图在图库中的相对位置。',
                      'Dots show this photo’s gallery percentiles.',
                    )}{' '}
                {analysis.match !== null
                  ? t(
                      '匹配只比较这五项，取逐张得分的平均值。',
                      'Match averages each photo’s similarity on these five traits only.',
                    )
                  : t(
                      '完成审美测试后可对比个人档案。',
                      'Take the taste test to compare with your profile.',
                    )}
              </p>
              {privacy}
            </div>
          </section>
        )}
      </div>
      {showSamples && !full && (
        <SampleLibrary
          zh={zh}
          taken={photos.length}
          used={used}
          saved={tools.saved}
          close={() => toggleSamples(false)}
          apply={(arts) => {
            toggleSamples(false)
            void load(arts.map((example) => ({ example })))
          }}
        />
      )}
      {!!colors.length && (
        <PaletteEdit
          key={colors.join()}
          visible={editing}
          zh={zh}
          colors={colors}
          hasUploads={used.length < photos.length}
          close={() => setEditing(false)}
          onColor={onColor}
        />
      )}
      {photos.length > 1 && (
        <PhotoComparison photos={photos} zh={zh} target={target} inspect={inspectOne} />
      )}
      {analysis && used.length > 0 && (
        <div className="ref-direct">
          <p>
            {t(
              '样图默认计入偏好，可在灵感板切换为「仅用于项目」。个人照片只在本机分析。',
              'Gallery examples inform your taste unless you switch the board to Project only. Personal photos stay on this device.',
            )}
          </p>
          <button
            className="outline"
            disabled={busy}
            onClick={() => onBoard(used, fullTheme ? themeName : undefined)}
          >
            <Layers size={17} />
            {t('用样图建板', 'Save examples to board')} · {used.length}
          </button>
        </div>
      )}
      {analysis && (
        <section className="ref-matches">
          <div className="between">
            <h2>{t('相近的画面', 'Visually similar')}</h2>
            <div className="switch" role="group" aria-label={t('匹配方式', 'Search priority')}>
              {modes.map(([key, name]) => (
                <button
                  key={key}
                  aria-pressed={mode === key}
                  className={mode === key ? 'selected' : ''}
                  onClick={() => {
                    setMode(key)
                    setCount(12)
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
          <p className="note">
            {mode === 'color'
              ? t(
                  '优先匹配主色、饱和度、冷暖与明暗。',
                  'Prioritizes dominant colors, saturation, warmth and brightness.',
                )
              : mode === 'layout'
                ? t(
                    '优先匹配明暗分布、画面繁简和左右对称程度。',
                    'Prioritizes the placement of light and dark, visual detail and symmetry.',
                  )
                : t(
                    '按色彩与构图一起匹配，不识别人物或物品。',
                    'Matches color and composition together, without identifying people or objects.',
                  )}
            {active.length > 1 &&
              t(
                '综合每张参考图的相似作品排名。',
                ' Rankings from all reference photos are combined.',
              )}
          </p>
          <div className="between ref-filter-bar">
            <div className="filters">
              {(['', ...categories] as const).map((c) => (
                <button
                  key={c}
                  className={cat === c ? 'active' : ''}
                  aria-pressed={cat === c}
                  onClick={() => {
                    setCat(c)
                    setCount(12)
                  }}
                >
                  {c ? category(c, zh) : t('全部', 'All')}
                </button>
              ))}
            </div>
            {!picks && !!items.length && (
              <button className="outline" onClick={() => setPicks([])}>
                <Layers size={17} />
                {t('选图建板', 'Start a moodboard')}
              </button>
            )}
          </div>
          {recurring.length > 0 && (
            <p className="ref-recurrence">
              {zh
                ? '前 ' + neighbors.length + ' 张相似作品的常见标签'
                : 'Recurring tags in the first ' + neighbors.length + ' matches'}
              {recurring.map(([tag, num]) => (
                <span key={tag}>
                  {label(tag, zh)} · {num}
                </span>
              ))}
            </p>
          )}
          {picks && (
            <div className="ref-picker">
              <div className="between">
                <div className="actions">
                  {picks.map((id, i) => (
                    <button
                      key={id}
                      onClick={() => setPicks(picks.filter((v) => v !== id))}
                      aria-label={t('移除已选作品 ', 'Unpick ') + (i + 1)}
                    >
                      <img src={path(byId[id])} alt={desc(byId[id], zh)} />
                      <X size={14} />
                    </button>
                  ))}
                  {!picks.length && !!items.length && (
                    <button
                      className="textBtn"
                      onClick={() => setPicks(items.slice(0, 6).map((a) => a.id))}
                    >
                      {t('选前 ', 'Pick top ')}
                      {Math.min(6, items.length)}
                      {t(' 张', '')}
                    </button>
                  )}
                </div>
                <div className="actions">
                  <button className="textBtn" onClick={() => setPicks(null)}>
                    {t('取消', 'Cancel')}
                  </button>
                  <button
                    className="primary"
                    disabled={!picks.length || busy}
                    onClick={() => onBoard(picks)}
                  >
                    {t('创建灵感板', 'Create board')} · {picks.length}/6
                  </button>
                </div>
              </div>
              <p className="note">
                {t(
                  '只保存选中的图库作品。默认计入偏好，可在灵感板切换为「仅用于项目」。',
                  'Only selected gallery photos are saved. They inform your taste unless you switch the board to Project only.',
                )}
              </p>
            </div>
          )}
          {!items.length ? (
            <p className="note">
              {t(
                '没有可显示的作品，试试其他领域。',
                'No available images. Try a different category.',
              )}
            </p>
          ) : picks ? (
            <div className="masonry ref-selection">
              {items.slice(0, count).map((a) => {
                const i = picks.indexOf(a.id)
                return (
                  <article key={a.id} className="tile" style={{ background: a.palette[0] }}>
                    <button
                      className="frame"
                      aria-pressed={i >= 0}
                      disabled={i < 0 && picks.length >= 6}
                      onClick={() =>
                        setPicks(i >= 0 ? picks.filter((id) => id !== a.id) : [...picks, a.id])
                      }
                    >
                      <img
                        src={path(a)}
                        width={a.w}
                        height={a.h}
                        alt={desc(a, zh)}
                        loading="lazy"
                      />
                      <span className="round" aria-hidden="true">
                        {i >= 0 ? <Check size={17} /> : <Plus size={17} />}
                      </span>
                    </button>
                  </article>
                )
              })}
            </div>
          ) : (
            <Grid items={items.slice(0, count)} {...tools} server={undefined} />
          )}
          {items.length > count && (
            <button className="outline ref-more" onClick={() => setCount(count + 12)}>
              {t('查看更多', 'Show more')}
            </button>
          )}
        </section>
      )}
    </main>
  )
}
