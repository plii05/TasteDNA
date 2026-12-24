'use client'
import { useState, type CSSProperties } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  Heart,
  Images,
  Layers,
  Pin,
  RefreshCw,
  Search,
  Shuffle,
  X,
} from 'lucide-react'
import type { Art, Cat } from '../lib/engine'
import type { CollectionIndex } from '../lib/folio'
import { byId, category, desc, details, path, workTitle } from '../lib/gallery'
import { findWorks } from '../lib/space'
import {
  colorPair,
  matchExamples,
  matchSource,
  mediums,
  priorities,
  rankMatches,
  targetMedium,
  transferNotes,
  transferSelection,
  type Priority,
} from '../lib/translate'
import { Dialog, type Tools } from './ui'
import './translate.css'

type Props = {
  tools: Tools
  anchor: string
  index: CollectionIndex
  positive: Art[]
  hidden: string[]
  muted: string[]
  curate: (ids: string[]) => void
  portfolio: (ids: string[]) => void
}
type Inventory = ReturnType<typeof mediums>

function title(a: Art, z: boolean) {
  if (a.title) return workTitle(a, z)
  const slug = a.url.split('/').at(-1)
  return slug?.replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase()) || workTitle(a, z)
}

function SourceDialog({
  data,
  index,
  zh,
  current,
  choose,
  close,
}: {
  data: Inventory
  index: CollectionIndex
  zh: boolean
  current: string
  choose: (a: Art) => void
  close: () => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [query, search] = useState(''),
    [cat, filter] = useState<Cat | ''>(''),
    [limit, more] = useState(30)
  const [scope, setScope] = useState('all')
  const options = [
    { key: 'all', title: t('全部作品', 'All works'), ids: data.visible.map((a) => a.id) },
    { key: 'picks', title: t('我的选图', 'My picks'), ids: index.groups.works },
    { key: 'favorites', title: t('我的收藏', 'Saved'), ids: index.groups.saved },
    { key: 'recent', title: t('最近看过', 'Recent'), ids: index.groups.recent },
  ]
  const candidates = options.find((p) => p.key === scope)!.ids.filter((id) => data.ids.has(id))
  const items = findWorks(candidates, cat, query, '')
  // Older Burst titles only exist in the image URL. Include the displayed
  // wording when searching, alongside titles, authors and style metadata.
  if (query.trim()) {
    const terms = query.trim().toLowerCase().split(/\s+/)
    const shown = new Set(items.map((a) => a.id))
    for (const id of candidates) {
      const art = byId[id]
      if (art.title || shown.has(id) || (cat && art.cat !== cat)) continue
      const caption = title(art, zh).toLowerCase()
      if (terms.every((term) => caption.includes(term))) items.push(art)
    }
  }
  const prompt = t('选择参考图', 'Choose reference')
  return (
    <Dialog name="txf-picker" title={prompt} close={close}>
      <h2>{prompt}</h2>
      <div className="txf-inputs">
        <label>
          <select
            aria-label={t('选图来源', 'Source')}
            value={scope}
            onChange={(e) => {
              setScope(e.target.value)
              more(30)
            }}
          >
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.title}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <label>
          <select
            value={cat}
            aria-label={t('筛选参考领域', 'Filter references')}
            onChange={(e) => {
              filter(e.target.value as Cat | '')
              more(30)
            }}
          >
            <option value="">{t('全部领域', 'All categories')}</option>
            {data.genres.map((c) => (
              <option key={c} value={c}>
                {category(c, zh)}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <label>
          <Search />
          <input
            type="search"
            aria-label={t('搜索参考图', 'Search references')}
            value={query}
            onChange={(e) => {
              search(e.target.value)
              more(30)
            }}
            placeholder={t('作品、作者、风格', 'Title, artist, style')}
          />
        </label>
      </div>
      <div className="txf-results" key={[scope, cat, query].join('/')}>
        {items.slice(0, limit).map((a) => (
          <button
            type="button"
            key={a.id}
            onClick={() => choose(a)}
            aria-pressed={current === a.id}
            aria-label={[title(a, zh), a.credit].join(' · ')}
          >
            <img alt="" src={path(a)} loading="lazy" />
            {current === a.id && <Check />}
          </button>
        ))}
        {!items.length && (
          <p>
            {t(
              '没有符合条件的作品，试试其他来源或关键词。',
              'No matches. Try another source or search.',
            )}
          </p>
        )}
        {limit < items.length && (
          <button className="outline" onClick={() => more(limit + 30)}>
            {t('查看更多', 'Show more')}
          </button>
        )}
      </div>
    </Dialog>
  )
}

export default function Translate(p: Props) {
  const data = mediums(p.hidden, p.muted)
  const source = matchSource(
    data,
    p.anchor,
    p.positive.map((a) => a.id),
  )
  return (
    <main className="wrap txf-page">
      {source ? (
        <Studio
          key={JSON.stringify([p.anchor, p.hidden, p.muted])}
          {...p}
          data={data}
          initial={source}
        />
      ) : (
        <>
          <h1>{p.tools.zh ? '风格迁移' : 'Style transfer'}</h1>
          <p>
            {p.tools.zh
              ? '全部作品均已过滤。调整隐藏或风格设置后再试。'
              : 'All works are filtered. Adjust hidden works or styles first.'}
          </p>
        </>
      )}
    </main>
  )
}

function Studio({
  tools,
  initial,
  index,
  data,
  curate,
  portfolio,
}: Props & { initial: Art; data: Inventory }) {
  const z = tools.zh,
    t = (cn: string, en: string) => (z ? cn : en)
  const [source, setSource] = useState(initial)
  const [genre, setGenre] = useState<Cat>()
  const [priority, focus] = useState<Priority>('balance')
  const [strength, emphasize] = useState(80)
  const [ink, setInk] = useState('')
  const [offset, paginate] = useState(0)
  const [choice, show] = useState('')
  const [picking, pick] = useState(false)
  const [pins, setPins] = useState<string[]>([])
  const chosen = targetMedium(data.genres, source.cat, genre)
  const matches = chosen ? rankMatches(source, data.visible, chosen, priority, ink, strength) : []
  const active = matches.find((a) => a.id === choice) ?? matches[0]
  const pair = active && colorPair(source, active, ink)
  const notes = active && transferNotes(source, active, z)
  const near = matches.slice(offset, offset + 6)
  const output = transferSelection(source.id, active?.id, pins, data.ids)
  const kept = active && pins.includes(active.id)
  const hasRoom = pins.length < 4
  function resetResults() {
    show('')
    paginate(0)
  }
  function selectSource(a: Art) {
    if (source.id !== a.id) {
      setSource(a)
      if (a.cat === chosen) setGenre(source.cat)
      setInk('')
      setPins((old) => old.filter((id) => id !== a.id))
      resetResults()
    }
    pick(false)
  }
  const samples = matchExamples.filter((id) => data.ids.has(id))
  const example = byId[samples[(samples.indexOf(source.id) + 1) % samples.length]]
  const labels = {
    balance: t('均衡', 'Balanced'),
    palette: t('色彩', 'Palette'),
    shape: t('构图', 'Form'),
    mood: t('氛围', 'Mood'),
  }
  const descriptions = {
    balance: t(
      '综合比较配色、构图和氛围。点参考图下的色块可指定颜色。',
      'Balance palette, form and mood. Tap a reference swatch to focus on one color.',
    ),
    palette: ink
      ? t(
          '优先寻找接近 ' + ink.toUpperCase() + ' 的颜色。再次点击色块取消。',
          'Prioritize shades near ' + ink.toUpperCase() + '. Tap the swatch again to clear.',
        )
      : t(
          '比较整组配色、冷暖和饱和度。也可点击参考图下的色块。',
          'Compare the palette, warmth and saturation, or tap one reference swatch.',
        ),
    shape: t(
      '优先保留画面密度、对称度与画幅比例。',
      'Prioritize visual complexity, symmetry and aspect ratio.',
    ),
    mood: t(
      '优先保留明暗、活力、年代感与自然或工业气质。',
      'Prioritize light, energy, era and organic or industrial qualities.',
    ),
  }
  const ratio = (a: Art) => Math.max(0.64, Math.min(1.65, a.w / a.h))
  function picture(a: Art, reference: boolean) {
    const liked = tools.saved.includes(a.id)
    const name = title(a, z)
    const author = (z && details[a.id]?.author) || a.credit
    return (
      <div className="txf-print">
        <div className="txf-caption">
          <span>{reference ? t('参考', 'Source') : t('匹配', 'Match')}</span>
          <b>{category(a.cat, z)}</b>
          <button
            className="round"
            aria-label={(liked ? t('取消收藏', 'Unsave') : t('收藏', 'Save')) + ' · ' + name}
            aria-pressed={liked}
            onClick={() => tools.toggle(a)}
          >
            <Heart fill={liked ? 'currentColor' : 'none'} />
          </button>
        </div>
        <button
          type="button"
          className="txf-image"
          aria-label={t('查看大图 · ', 'View · ') + name}
          onClick={() => tools.open(a, [source, ...matches])}
        >
          <img
            src={path(a)}
            alt={desc(a, z)}
            style={{ objectFit: ['art', 'design'].includes(a.cat) ? 'contain' : 'cover' }}
          />
        </button>
        <div className="txf-inks">
          {a.palette.map((hex, i) =>
            reference ? (
              <button
                key={i}
                title={hex.toUpperCase()}
                style={{ backgroundColor: hex }}
                aria-pressed={ink === hex}
                aria-label={t('指定参考色 ', 'Focus on ') + hex}
                onClick={() => {
                  focus('palette')
                  setInk(ink === hex ? '' : hex)
                  resetResults()
                }}
              >
                {hex === ink && <Check />}
              </button>
            ) : (
              <span key={i} title={hex.toUpperCase()} style={{ backgroundColor: hex }}>
                {ink && pair.to === hex && <Check />}
              </span>
            ),
          )}
        </div>
        <p className="txf-title" title={name}>
          {name}
        </p>
        <p className="txf-by" title={author}>
          {author}
        </p>
      </div>
    )
  }
  return (
    <>
      <div className="txf-mast">
        <div>
          <h1>{t('风格迁移', 'Style transfer')}</h1>
          <p>
            {t(
              '从一张参考图出发，在其他领域找出风格相似的馆藏。',
              'Choose a reference and find a visual echo in another part of the gallery.',
            )}
          </p>
        </div>
        <div className="txf-actions">
          {example && example.id !== source.id && (
            <button className="textBtn" onClick={() => selectSource(example)}>
              <Shuffle />
              {t('换个示例', 'Try an example')}
            </button>
          )}
          <button className="outline" onClick={() => pick(true)}>
            <Images />
            {t('更换参考图', 'Change reference')}
          </button>
        </div>
      </div>
      <div className="txf-desk">
        <div className="txf-side">
          <div
            className="txf-pair"
            style={
              {
                '--txf-left': ratio(source) + 'fr',
                '--txf-right': active ? ratio(active) + 'fr' : '1fr',
                '--txf-size': active ? ratio(source) + ratio(active) : 2,
              } as CSSProperties
            }
          >
            {picture(source, true)}
            {active ? (
              picture(active, false)
            ) : (
              <p>
                {t(
                  '至少需要两个领域的作品，请调整屏蔽设置。',
                  'At least two categories must be visible. Adjust your filters.',
                )}
              </p>
            )}
          </div>
          {active && (
            <div className="txf-choicebar">
              <button className="textBtn" onClick={() => selectSource(active)}>
                <RefreshCw />
                {t('用匹配图继续', 'Use match as source')}
              </button>
              <button
                className="textBtn"
                aria-pressed={kept}
                disabled={!kept && !hasRoom}
                onClick={() =>
                  setPins(kept ? pins.filter((id) => id !== active.id) : [...pins, active.id])
                }
              >
                {kept ? <Check /> : <Pin />}
                {kept
                  ? t('取消保留', 'Unpin')
                  : hasRoom
                    ? t('保留匹配图', 'Pin match')
                    : t('已保留 4 张', '4 pinned')}
              </button>
            </div>
          )}
        </div>
        {active && (
          <div className="txf-panel">
            <div className="txf-controls">
              <fieldset>
                <legend>{t('目标领域', 'Target category')}</legend>
                <div className="txf-buttons txf-domains">
                  {data.genres
                    .filter((c) => c !== source.cat)
                    .map((c) => (
                      <button
                        key={c}
                        aria-pressed={c === chosen}
                        onClick={() => {
                          setGenre(c)
                          resetResults()
                        }}
                      >
                        {category(c, z)}
                      </button>
                    ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>{t('优先保留', 'Emphasize')}</legend>
                <div className="txf-buttons txf-priorities">
                  {priorities.map((key) => (
                    <button
                      key={key}
                      aria-pressed={priority === key}
                      onClick={() => {
                        focus(key)
                        if (key !== 'palette') setInk('')
                        resetResults()
                      }}
                    >
                      {labels[key]}
                    </button>
                  ))}
                </div>
                {priority !== 'balance' && (
                  <label className="txf-range">
                    {t('权重', 'Weight')}
                    <input
                      aria-label={t('优先维度权重', 'Emphasis weight')}
                      type="range"
                      min={35}
                      max={100}
                      step={5}
                      value={strength}
                      onChange={(e) => {
                        emphasize(+e.target.value)
                        resetResults()
                      }}
                    />
                    <output>{strength}%</output>
                  </label>
                )}
                <p>{descriptions[priority]}</p>
              </fieldset>
            </div>
            <div className="txf-evidence" aria-live="polite">
              <div className="txf-color">
                <b>
                  {ink ? t('指定色对照', 'Color focus') : t('最接近的色块', 'Closest swatches')}
                </b>
                <span>
                  <i style={{ background: pair.from }} />
                  {pair.from.toUpperCase()}
                </span>
                <span>
                  <i style={{ background: pair.to }} />
                  {pair.to.toUpperCase()}
                </span>
              </div>
              <p>{notes.summary}</p>
            </div>
            <details className="txf-details">
              <summary>
                {t('查看 8 项对比', 'Compare all eight traits')}
                <ChevronDown />
              </summary>
              <table>
                <thead>
                  <tr>
                    <th>{t('维度', 'Trait')}</th>
                    <th>{t('参考', 'Source')}</th>
                    <th>{t('匹配', 'Match')}</th>
                  </tr>
                </thead>
                <tbody>
                  {notes.dimensions.map((d) => (
                    <tr key={d.i}>
                      <th>{d.label}</th>
                      <td>{d.from}</td>
                      <td>{d.to}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                {t(
                  '各项以图库特征值换算为 0 至 100。排序还会考虑色板和画幅，数值仅用于比较。',
                  'Gallery features are scaled from 0 to 100 for comparison. Ranking also considers swatches and framing.',
                )}
              </p>
            </details>
          </div>
        )}
        {active && (
          <div className="txf-alternatives">
            <div className="txf-caption">
              <b>{t('同领域候选', 'Other matches')}</b>
              <span>
                {offset + 1}–{offset + near.length} / {matches.length}
              </span>
              {matches.length > 6 && (
                <button
                  className="textBtn"
                  onClick={() => {
                    const next = offset + 6 >= matches.length ? 0 : offset + 6
                    paginate(next)
                    show(matches[next].id)
                  }}
                >
                  <Shuffle />
                  {t('换一组', 'Next set')}
                </button>
              )}
            </div>
            <div className="txf-strip">
              {near.map((a) => (
                <button
                  key={a.id}
                  aria-label={t('对比 ', 'Compare ') + title(a, z)}
                  aria-pressed={a.id === active.id}
                  onClick={() => show(a.id)}
                >
                  <img src={path(a)} alt="" />
                  {pins.includes(a.id) && <Pin />}
                </button>
              ))}
            </div>
          </div>
        )}
        {active && (
          <section className="txf-transfer">
            <div className="txf-saved">
              {pins.length > 0 && (
                <div>
                  {pins.map((id) => (
                    <button
                      key={id}
                      aria-label={t('取消保留 ', 'Unpin ') + title(byId[id], z)}
                      onClick={() => setPins(pins.filter((k) => k !== id))}
                    >
                      <img src={path(byId[id])} alt="" />
                      <X />
                    </button>
                  ))}
                </div>
              )}
              <span>
                {pins.length
                  ? t('参考、当前匹配与保留图', 'Source, match and pins')
                  : t('参考与当前匹配', 'Source and match')}{' '}
                · {output.length}
              </span>
            </div>
            <div className="txf-actions">
              <button className="outline" onClick={() => portfolio(output)}>
                <BookOpen />
                {t('制作作品集', 'Portfolio')}
              </button>
              <button className="primary" onClick={() => curate(output)}>
                <Layers />
                {t('智能策展', 'Smart curation')}
              </button>
            </div>
          </section>
        )}
      </div>
      {picking && (
        <SourceDialog
          zh={z}
          data={data}
          index={index}
          current={source.id}
          choose={selectSource}
          close={() => pick(false)}
        />
      )}
    </>
  )
}
