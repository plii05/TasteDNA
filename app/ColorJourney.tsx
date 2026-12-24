'use client'

import { useState, useId, useEffect, useMemo, useRef } from 'react'
import {
  Check,
  Copy,
  Pipette,
  Search,
  Shuffle,
  LockKeyhole,
  LockKeyholeOpen,
  RefreshCw,
  GalleryHorizontalEnd,
  BookmarkPlus,
  Blend,
  Palette,
} from 'lucide-react'
import { all, byId, desc, path } from '../lib/gallery'
import type { Art } from '../lib/engine'
import { normalizeHex } from '../lib/colorMatch'
import { lettering } from '../lib/paletteEdit'
import { eligible } from '../lib/recipes'
import {
  composeJourney,
  journeys,
  presetFor,
  schemes,
  neutral,
  type Journey,
  type Scheme,
} from '../lib/colorJourney'
import PaletteEdit from './PaletteEdit'
import type { Tools } from './ui'
import './colorJourney.css'

type Props = {
  zh: boolean
  initial: string
  tools: Tools
  save: (ids: string[], name: string) => void
  explore: (hex: string) => void
  analyze: (arts: Art[]) => void
  hidden: string[]
  muted: string[]
}

export default function ColorJourney(props: Props) {
  return <JourneyPage key={normalizeHex(props.initial)} {...props} />
}

function JourneyPage({ zh, initial, tools, save, explore, analyze, hidden, muted }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const pool = useMemo(() => eligible(all, hidden, muted), [hidden, muted])
  const [sheet, show] = useState(() =>
    composeJourney(pool, undefined, { kind: 'palette', base: initial }),
  )
  const [previous, remember] = useState<Journey>()
  // The lightbox can hide a work while this page stays open. Reconcile both
  // snapshots before rendering any photo or exposing it in an export.
  const now = useMemo(() => composeJourney(pool, sheet), [pool, sheet])
  useEffect(() => {
    if (sheet.ids.join() !== now.ids.join()) show(now)
  }, [sheet, now])
  const { ids, colors, pinned, scheme } = now
  const base = colors[0],
    preset = presetFor(base),
    grey = neutral(base)
  const [draft, write] = useState(base.toUpperCase())
  const [error, fail] = useState(false)
  const [editing, edit] = useState(false)
  const [copied, mark] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hint = useId()
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  const name = preset ? t(preset.zh, preset.en) : t('自定色', 'Custom hue')
  const names: Record<Scheme, string> = {
    curated: t('精选', 'Curated'),
    mono: t('同色系', 'Tonal'),
    near: t('邻近色', 'Analogous'),
    opposite: t('互补色', 'Opposite'),
    triad: t('三角配色', 'Triad'),
  }
  const detail = {
    curated: t(
      '五种颜色取自这组原始选片。换图时，按色卡找相近的作品。',
      'These colors come from the original five photos. Replacements use close matches.',
    ),
    mono: grey
      ? t(
          '黑白灰没有明确色相，用不同明度做搭配。',
          'With a neutral base, vary lightness instead of hue.',
        )
      : t(
          '保留主色的色相，用四种不同明度拉开层次。',
          'Keep the same hue and vary the lightness across four shades.',
        ),
    near: t(
      '在主色两边各取 15° 和 30° 的邻近色，让颜色平缓过渡。',
      'Step 15° and 30° to each side of your base hue for a soft transition.',
    ),
    opposite: t(
      '在色环上旋转 180°，用一组对比色突出主体。',
      'Turn 180° on the color wheel for an accent that contrasts with the base.',
    ),
    triad: t(
      '沿色环每隔 120° 取一种颜色，让三种色相互相呼应。',
      'Space three hues 120° apart on the color wheel and vary their brightness.',
    ),
  }
  const noSpare = ids.length === pool.length
  const locked = ids.length > 0 && ids.length === pinned.length
  const remaining = ids.length - pinned.length
  const pick = t('自选主色', 'Choose base color')
  const currentLabel =
    (preset ? name : base.toUpperCase()) + (scheme === 'curated' ? '' : ' · ' + names[scheme])

  function change(next: Journey) {
    if (
      next.colors.join() !== colors.join() ||
      next.ids.join() !== ids.join() ||
      next.scheme !== scheme
    )
      remember(now)
    show(next)
    write(next.colors[0].toUpperCase())
    fail(false)
    mark('')
  }
  function paint(color: string, shape?: Scheme) {
    const base = normalizeHex(color)
    if (!base) {
      fail(true)
      return
    }
    change(composeJourney(pool, now, { kind: 'palette', base, scheme: shape }))
  }
  function swap(id?: string) {
    change(composeJourney(pool, now, { kind: 'swap', id }))
  }
  function pin(id: string) {
    show({ ...now, pinned: pinned.includes(id) ? pinned.filter((v) => v !== id) : [...pinned, id] })
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value.toUpperCase())
      if (timer.current) clearTimeout(timer.current)
      mark(value)
      timer.current = setTimeout(() => mark(''), 1700)
    } catch {
      window.prompt(t('复制色值', 'Copy colors'), value.toUpperCase())
    }
  }
  const available = schemes.filter((s) => (s === 'curated' ? !!preset : s === 'mono' || !grey))
  const palette = colors.join(' ')
  const shots = ids.map((id) => byId[id])
  return (
    <main className="wrap inner cj">
      <div className="between cj-heading">
        <h1>{t('色彩漫游', 'Color journey')}</h1>
        <div className="actions">
          <button className="outline" disabled={!ids.length} onClick={() => analyze(shots)}>
            <Blend />
            {t('分析这组', 'Analyze set')}
          </button>
          <button className="primary" disabled={!ids.length} onClick={() => save(ids, currentLabel)}>
            <BookmarkPlus />
            {t('存为灵感板', 'Save as board')}
          </button>
        </div>
      </div>
      <div className="cj-layout">
        <section className="cj-settings" aria-label={t('搭配设置', 'Palette settings')}>
          <div className="cj-picker">
            <div className="cj-base" style={{ backgroundColor: base, color: lettering(base) }}>
              <div className="between">
                <h2>{name}</h2>
                <label className="cj-well" title={pick}>
                  <Pipette aria-hidden />
                  <input
                    type="color"
                    aria-label={pick}
                    value={normalizeHex(draft) || base}
                    onChange={(e) => paint(e.target.value, scheme === 'curated' ? undefined : scheme)}
                  />
                </label>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  paint(draft, scheme === 'curated' ? undefined : scheme)
                }}
              >
                <input
                  aria-label={t('主色 HEX', 'Base HEX')}
                  aria-invalid={error}
                  aria-describedby={error ? hint : undefined}
                  type="text"
                  value={draft}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => {
                    write(e.target.value)
                    fail(false)
                  }}
                />
                <button type="submit">{t('应用', 'Apply')}</button>
              </form>
            </div>
            {error && (
              <p role="alert" id={hint}>
                {t(
                  '请输入三位或六位 HEX 色值，如 #7BC3F5。',
                  'Enter a three- or six-digit HEX code, such as #7BC3F5.',
                )}
              </p>
            )}
            <div className="cj-presets" role="group" aria-label={t('精选色卡', 'Curated palettes')}>
              {journeys.map((j) => {
                const title = t(j.zh, j.en)
                const selected = preset === j && scheme === 'curated'
                return (
                  <button
                    title={title}
                    type="button"
                    key={j.en}
                    aria-label={title}
                    aria-pressed={selected}
                    onClick={() => paint(j.colors[0], 'curated')}
                  >
                    <span style={{ background: j.colors[0], color: lettering(j.colors[0]) }}>
                      {selected && <Check />}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="cj-harmony">
            <div className="cj-tabs" role="group" aria-label={t('配色规则', 'Color harmony')}>
              {available.map((k) => (
                <button key={k} aria-pressed={scheme === k} onClick={() => paint(base, k)}>
                  {names[k]}
                </button>
              ))}
            </div>
            <p aria-live="polite">{detail[scheme]}</p>
          </div>
          <div className="cj-previous">
            {previous ? (
              <button className="textBtn" onClick={() => change(composeJourney(pool, previous))}>
                <GalleryHorizontalEnd aria-hidden />
                {t('切换到上一组', 'Swap with previous')}
                <span aria-hidden>
                  {previous.colors.map((c) => (
                    <i key={c} style={{ backgroundColor: c }} />
                  ))}
                </span>
              </button>
            ) : (
              <p>
                {t(
                  '点选圆形色卡，或用取色器换一个主色。',
                  'Choose a swatch or pick a new base color.',
                )}
              </p>
            )}
          </div>
        </section>
        <section className="cj-art" aria-label={t('配色选片', 'Matching images')}>
          {shots.length ? (
            <div className={'cj-mosaic cj-count-' + ids.length}>
              {shots.map((a, i) => {
                const fixed = pinned.includes(a.id)
                const pinLabel =
                  (fixed ? t('解锁第 ', 'Unlock photo ') : t('锁定第 ', 'Lock photo ')) +
                  (i + 1) +
                  t(' 张', '')
                const swapLabel = t('替换第 ', 'Replace photo ') + (i + 1) + t(' 张', '')
                return (
                  <div className="cj-tile" key={a.id} style={{ backgroundColor: a.palette[0] }}>
                    <button className="cj-photo" onClick={() => tools.open(a)}>
                      <img src={path(a)} alt={desc(a, zh)} width={a.w} height={a.h} />
                    </button>
                    <div className="cj-corner">
                      {!fixed && !noSpare && (
                        <button onClick={() => swap(a.id)} title={swapLabel} aria-label={swapLabel}>
                          <RefreshCw />
                        </button>
                      )}
                      <button
                        aria-pressed={fixed}
                        title={pinLabel}
                        aria-label={pinLabel}
                        onClick={() => pin(a.id)}
                      >
                        {fixed ? <LockKeyhole /> : <LockKeyholeOpen />}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="cj-empty">
              <Palette />
              <p>
                {t(
                  '没有可用的作品。可以在「为你推荐」中调整隐藏设置。',
                  'No works are available. Review hidden items in For you.',
                )}
              </p>
            </div>
          )}
          {ids.length > 0 && (
            <div className="between cj-tools">
              <p role="status">
                {locked
                  ? t('已锁定全部作品', 'All photos locked')
                  : noSpare
                    ? t('已展示全部可用作品', 'All available photos shown')
                    : pinned.length
                      ? t(
                          '已锁定 ' + pinned.length + ' 张，换色时保留。',
                          pinned.length + ' locked across color changes.',
                        )
                      : t('点图看详情，锁定喜欢的作品。', 'Open a photo or lock it to keep it.')}
              </p>
              <div className="actions">
                {pinned.length > 0 && (
                  <button className="textBtn" onClick={() => show({ ...now, pinned: [] })}>
                    {t('全部解锁', 'Unlock all')}
                  </button>
                )}
                {remaining > 0 && !noSpare && (
                  <button className="textBtn" onClick={() => swap()}>
                    <Shuffle />
                    {t('换一组', 'Shuffle')}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
      <section className="cj-palette">
        <div className="between">
          <h2>{t('搭配色卡', 'Palette')}</h2>
          <div className="actions">
            <button className="textBtn" onClick={() => copy(palette)}>
              {copied === palette ? <Check /> : <Copy />}
              {copied === palette ? t('已复制', 'Copied') : t('复制整组', 'Copy all')}
            </button>
            <button className="textBtn" onClick={() => edit(true)}>
              <Palette />
              {t('调色与导出', 'Edit & export')}
            </button>
          </div>
        </div>
        <div className="cj-swatches">
          {colors.map((color) => (
            <div key={color}>
              <button
                type="button"
                onClick={() => copy(color)}
                aria-label={t('复制色值 ', 'Copy ') + color.toUpperCase()}
              >
                <i style={{ backgroundColor: color, color: lettering(color) }}>
                  {copied === color ? <Check /> : <Copy />}
                </i>
                <span>{copied === color ? t('已复制', 'Copied') : color.toUpperCase()}</span>
              </button>
              <button
                onClick={() => explore(color)}
                aria-label={t('用此色找图 ', 'Find photos in ') + color.toUpperCase()}
              >
                <Search />
                {t('找图', 'Find')}
              </button>
            </div>
          ))}
        </div>
        <p>
          {t(
            '点击色块可复制色值。找图会打开完整图库，按颜色相近程度排序。',
            'Select a swatch to copy its HEX code. Find opens the full gallery sorted by color similarity.',
          )}
        </p>
      </section>
      <PaletteEdit
        key={palette}
        visible={editing}
        colors={colors}
        hasUploads={false}
        zh={zh}
        close={() => edit(false)}
        onColor={explore}
      />
    </main>
  )
}
