'use client'
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  ChevronUp,
  ChevronDown,
  ArrowLeft,
  Unlock,
  Lock,
  Replace,
  RotateCcw,
  Trash2,
  Type,
  Bold,
  Paintbrush,
  Layers,
  SlidersHorizontal,
  Palette,
  Check,
  Copy,
} from 'lucide-react'
import { useBrands } from './useBrands'
import { brandMood } from '../lib/brandStore'
import { byId, path, workTitle } from '../lib/studioGallery'
import { order, withLayer, recolor, reflow } from '../lib/moodProject'
import type { Mood, Layer, Layout } from '../lib/moodTypes'
import type { moodStyle } from '../lib/moodStyle'

function Pattern({ name }: { name: Layout }) {
  const frames =
    name === 'editorial'
      ? [
          [1, 1, 21, 27],
          [24, 1, 15, 12],
          [24, 15, 15, 13],
        ]
      : name === 'grid'
        ? [
            [1, 1, 18, 12],
            [21, 1, 18, 12],
            [1, 15, 18, 13],
            [21, 15, 18, 13],
          ]
        : [
            [1, 4, 19, 20],
            [24, 1, 15, 16],
            [12, 12, 22, 16],
          ]
  return (
    <svg aria-hidden viewBox="0 0 40 29" width="40" height="29">
      {frames.map(([x, y, width, height], i) => (
        <rect
          key={i}
          x={x}
          y={y}
          width={width}
          height={height}
          rx={1}
          fill="currentColor"
          opacity={[0.86, 0.45, 0.66, 0.8][i]}
        />
      ))}
    </svg>
  )
}

function slider(
  title: string,
  value: number,
  min: number,
  max: number,
  change: (n: number) => void,
  unit = '%',
) {
  return (
    <label className="mw-slide">
      <span>
        {title}
        <small>
          {value}
          {unit}
        </small>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => change(+e.target.value)}
      />
    </label>
  )
}

export default function MoodInspector({
  zh,
  doc,
  commit,
  look,
  item,
  select,
  replace,
  remove,
  addStrip,
  brand,
  variations,
  tab,
  setTab,
  clipped,
  toast,
}: {
  zh: boolean
  doc: Mood
  commit: (next: Mood, key?: string) => void
  look: ReturnType<typeof moodStyle>
  item?: Layer
  select: (key: string) => void
  replace: () => void
  remove: () => void
  addStrip: () => void
  brand?: () => void
  variations: () => void
  tab: string
  setTab: (name: string) => void
  clipped: string[]
  toast: (message: string) => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const { shelf: brandShelf } = useBrands()
  const locked = doc.layers.some((l) => l.locked)
  const strip = doc.layers.find((l) => l.kind === 'palette')
  const name = (l: Layer) =>
    l.kind === 'image'
      ? workTitle(byId[l.id], zh)
      : l.kind === 'palette'
        ? t('主题色条', 'Color strip')
        : l.text || t('空白文字', 'Empty text')
  const index = doc.layers.findIndex((l) => l === item)
  const edit = (l: Layer, field?: string) =>
    commit(withLayer(doc, l), field ? l.key + '-' + field : undefined)
  const field = (title: string, value: string, action: (n: string) => void) => (
    <label className="mw-color">
      <input
        type="color"
        aria-label={title}
        value={value}
        onChange={(e) => action(e.target.value)}
      />
      <span>{title}</span>
      <small>{value.toUpperCase()}</small>
    </label>
  )
  const swatches = look.colors.length ? (
    <div className="mw-swatches">
      {look.colors.map((c, i) => (
        <button
          key={i}
          style={{ background: c }}
          title={t('用作底色 ', 'Use as background ') + c}
          aria-label={t('用作底色 ', 'Use as background ') + c}
          onClick={() => commit(recolor(doc, c))}
        >
          {c.toLowerCase() === doc.bg.toLowerCase() && <Check />}
        </button>
      ))}
    </div>
  ) : null
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(look.colors.join(' '))
      toast(t('已复制色值', 'Palette copied'))
    } catch {
      window.prompt(t('复制以下色值', 'Copy palette'), look.colors.join(' '))
    }
  }
  return (
    <div className="mw-inspector">
      <div className="mw-seg">
        {[<SlidersHorizontal key="edit" />, <Layers key="layers" />].map((icon, i) => (
          <button
            key={i}
            aria-pressed={tab === ['style', 'layers'][i]}
            onClick={() => setTab(['style', 'layers'][i])}
          >
            {icon}
            {i === 0
              ? item
                ? t('编辑', 'Edit')
                : t('样式', 'Style')
              : t('图层', 'Layers') + ' ' + doc.layers.length}
          </button>
        ))}
      </div>
      <div className="mw-scroller" key={tab === 'layers' ? tab : (item?.key ?? 'style')}>
        {tab === 'layers' ? (
          <>
            <p className="mw-hint">
              {t('上方图层显示在前。点选以编辑。', 'Front layers appear first. Click to edit.')}
            </p>
            {!doc.layers.length && (
              <p>{t('从图库添加第一张图片。', 'Start by adding an image.')}</p>
            )}
            {[...doc.layers].reverse().map((l) => (
              <div key={l.key} className="mw-layer" data-sel={l === item}>
                <button onClick={() => select(l.key)}>
                  {l.kind === 'image' ? (
                    <img alt="" src={path(byId[l.id])} />
                  ) : l.kind === 'text' ? (
                    <Type />
                  ) : (
                    <Palette />
                  )}
                  <span>{name(l)}</span>
                </button>
                <button
                  className="mw-icon"
                  title={(l.locked ? t('解锁', 'Unlock') : t('锁定', 'Lock')) + ' · ' + name(l)}
                  onClick={() => edit({ ...l, locked: !l.locked })}
                >
                  {l.locked ? <Lock /> : <Unlock />}
                </button>
              </div>
            ))}
          </>
        ) : item ? (
          <>
            <div className="mw-between">
              <button className="mw-link" onClick={() => select('')}>
                <ArrowLeft />
                {t('画布样式', 'Canvas style')}
              </button>
              <small>
                {index + 1} / {doc.layers.length}
              </small>
            </div>
            <div className="mw-selection">
              <strong>
                {item.kind === 'image'
                  ? name(item)
                  : item.kind === 'text'
                    ? t('文字标注', 'Text')
                    : name(item)}
              </strong>
              <button
                className="mw-icon"
                title={item.locked ? t('解锁', 'Unlock') : t('锁定', 'Lock')}
                onClick={() => edit({ ...item, locked: !item.locked })}
              >
                {item.locked ? <Lock /> : <Unlock />}
              </button>
            </div>
            {item.locked ? (
              <button
                className="mw-outline mw-wide"
                onClick={() => edit({ ...item, locked: false })}
              >
                <Unlock />
                {t('解锁后编辑', 'Unlock to edit')}
              </button>
            ) : (
              <>
                {item.kind === 'image' ? (
                  <>
                    <button onClick={replace} className="mw-outline mw-wide">
                      <Replace />
                      {t('替换图片', 'Replace image')}
                    </button>
                    <div className="mw-between mw-rule">
                      <h3>{t('画面裁切', 'Crop')}</h3>
                      <button
                        className="mw-link"
                        onClick={() => edit({ ...item, zoom: 1, fx: 0.5, fy: 0.5 })}
                      >
                        <RotateCcw />
                        {t('复位', 'Reset')}
                      </button>
                    </div>
                    {slider(t('缩放', 'Zoom'), Math.round(item.zoom * 100), 100, 300, (n) =>
                      edit({ ...item, zoom: n / 100 }, 'zoom'),
                    )}
                    {slider(
                      t('水平焦点', 'Horizontal focus'),
                      Math.round(item.fx * 100),
                      0,
                      100,
                      (n) => edit({ ...item, fx: n / 100 }, 'fx'),
                    )}
                    {slider(
                      t('垂直焦点', 'Vertical focus'),
                      Math.round(item.fy * 100),
                      0,
                      100,
                      (n) => edit({ ...item, fy: n / 100 }, 'fy'),
                    )}
                    <p className="mw-hint">
                      {t(
                        '放大后可调整两个方向的取景。',
                        'Zoom in to adjust the crop on both axes.',
                      )}
                    </p>
                  </>
                ) : item.kind === 'text' ? (
                  <>
                    <textarea
                      className="mw-text"
                      maxLength={240}
                      rows={3}
                      aria-label={t('文字内容', 'Edit text')}
                      value={item.text}
                      onChange={(e) => edit({ ...item, text: e.target.value }, 'text')}
                    />
                    {clipped.includes(item.key) && (
                      <p className="mw-alert">
                        {t(
                          '文字未显示完整，请拉高文字框或调小字号。',
                          'Some text is clipped. Increase the frame height or reduce the font size.',
                        )}
                      </p>
                    )}
                    {slider(
                      t('字号', 'Type size'),
                      Math.round(item.font),
                      12,
                      140,
                      (n) => edit({ ...item, font: n }, 'font'),
                      ' px',
                    )}
                    <div className="mw-actions">
                      <button
                        aria-pressed={item.serif}
                        className="mw-outline"
                        onClick={() => edit({ ...item, serif: !item.serif })}
                      >
                        {item.serif ? t('衬线', 'Serif') : t('无衬线', 'Sans')}
                      </button>
                      <button
                        className="mw-icon"
                        title={t('加粗', 'Bold')}
                        aria-pressed={item.bold}
                        onClick={() => edit({ ...item, bold: !item.bold })}
                      >
                        <Bold />
                      </button>
                      {(['left', 'center', 'right'] as const).map((align, i) => (
                        <button
                          key={align}
                          className="mw-icon"
                          aria-pressed={item.align === align}
                          title={zh ? ['左对齐', '居中', '右对齐'][i] : align}
                          onClick={() => edit({ ...item, align })}
                        >
                          {
                            [
                              <AlignLeft key="l" />,
                              <AlignCenter key="c" />,
                              <AlignRight key="r" />,
                            ][i]
                          }
                        </button>
                      ))}
                    </div>
                    {field(t('字色', 'Text color'), item.color, (color) =>
                      edit({ ...item, color }, 'color'),
                    )}
                  </>
                ) : (
                  <>
                    {swatches}
                    <p className="mw-hint">
                      {t(
                        doc.swatches
                          ? '已保留混搭色条，可在画布样式恢复自动提色。'
                          : '色条随选图自动更新。拖动四角调整尺寸。',
                        doc.swatches
                          ? 'Custom palette. Reset it under Canvas style.'
                          : 'Updates with the images. Drag corners to resize.',
                      )}
                    </p>
                  </>
                )}
                <div className="mw-actions mw-rule">
                  <button
                    className="mw-link"
                    disabled={index === doc.layers.length - 1}
                    onClick={() => commit(order(doc, item.key, 1))}
                  >
                    <ChevronUp />
                    {t('上移', 'Raise')}
                  </button>
                  <button
                    className="mw-link"
                    disabled={index === 0}
                    onClick={() => commit(order(doc, item.key, -1))}
                  >
                    <ChevronDown />
                    {t('下移', 'Lower')}
                  </button>
                  <button className="mw-link mw-danger" onClick={remove}>
                    <Trash2 />
                    {t('移除', 'Remove')}
                  </button>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <div className="mw-between">
              <h3>{t('版式', 'Layout')}</h3>
              <small>{t('点击重排', 'Click to reflow')}</small>
            </div>
            <div className="mw-patterns">
              {(['editorial', 'grid', 'collage'] as const).map((k, i) => (
                <button
                  key={k}
                  disabled={locked}
                  aria-pressed={doc.layout === k}
                  onClick={() => commit(reflow(doc, k))}
                >
                  <Pattern name={k} />
                  {zh ? ['杂志', '网格', '拼贴'][i] : ['Editorial', 'Grid', 'Collage'][i]}
                </button>
              ))}
            </div>
            <button
              className="mw-outline"
              disabled={locked || !doc.layers.some((x) => x.kind === 'image')}
              onClick={variations}
            >
              {t('用这组图试排三版', 'Try three layouts')}
            </button>
            {brand && (
              <button
                className="mw-outline"
                disabled={!doc.layers.some((l) => l.kind === 'image')}
                onClick={brand}
              >
                <Palette />
                {t('用选图生成视觉品牌', 'Create a visual identity')}
              </button>
            )}
            {brandShelf.items.length > 0 && (
              <>
                <div className="mw-between mw-rule">
                  <h3>{t('个人视觉品牌', 'Visual identity')}</h3>
                </div>
                <p className="mw-hint">
                  {t(
                    '套用配色、字体与对齐方式。保留原布局，可撤销。',
                    'Apply colors, type and alignment. Keeps your layout and supports undo.',
                  )}
                </p>
                {brandShelf.items.map(({ id, project: { kit } }) => (
                  <button
                    key={id}
                    className="mw-outline"
                    disabled={locked}
                    onClick={() => {
                      commit(brandMood(doc, kit))
                      toast(t('已应用品牌风格', 'Identity applied'))
                    }}
                  >
                    <span style={{ display: 'flex', flexShrink: 0 }}>
                      {kit.colors.map((c, i) => (
                        <i key={i} style={{ background: c, width: 11, height: 17 }} />
                      ))}
                    </span>
                    <span
                      style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    >
                      {kit.name}
                    </span>
                  </button>
                ))}
              </>
            )}
            {locked && (
              <p className="mw-hint">
                {t(
                  '解锁所有图层后可重排或切换画幅。',
                  'Unlock all layers to reflow or resize the canvas.',
                )}
              </p>
            )}
            <div className="mw-between mw-rule">
              <h3>{doc.swatches ? t('混搭色板', 'Custom palette') : t('提取配色', 'Palette')}</h3>
              {swatches && (
                <button onClick={copy} className="mw-link">
                  <Copy />
                  {t('复制色值', 'Copy HEX')}
                </button>
              )}
            </div>
            {swatches}
            {doc.swatches && (
              <button
                className="mw-link"
                disabled={strip?.locked}
                onClick={() => {
                  const { swatches, ...next } = doc
                  commit(next)
                }}
              >
                {t('恢复自动提色', 'Reset to image colors')}
              </button>
            )}
            <p className="mw-hint">
              {!swatches
                ? t('添加图片后自动提取代表色。', 'Add an image to extract colors.')
                : t(
                    '点色块换底色，未锁定的文字会同步换色。',
                    'Choose a background. Unlocked text adapts for contrast.',
                  )}
            </p>
            {field(t('底色', 'Background'), doc.bg, (c) => commit(recolor(doc, c), 'bg'))}
            <button
              className="mw-outline mw-wide"
              disabled={!swatches}
              onClick={() => commit(recolor(doc, look.background, look.ink))}
            >
              <Paintbrush />
              {t('一键配色', 'Match palette')}
            </button>
            <div className="mw-between mw-rule">
              <span>{t('画布色条', 'Color strip')}</span>
              <button
                className="mw-switch"
                role="switch"
                aria-checked={!!strip}
                aria-label={t('画布色条', 'Color strip')}
                disabled={!!strip?.locked || (!strip && !swatches)}
                onClick={() =>
                  strip
                    ? commit({ ...doc, layers: doc.layers.filter((l) => l !== strip) })
                    : addStrip()
                }
              >
                <span />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
