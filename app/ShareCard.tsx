'use client'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Download,
  Fingerprint,
  Share,
  GalleryVerticalEnd,
  PanelsTopLeft,
  Palette,
  ShieldCheck,
} from 'lucide-react'
import { type Art } from '../lib/engine'
import { desc, path } from '../lib/gallery'
import {
  captionLimit,
  encodedPNG,
  cardProfile,
  cardSizes,
  loadCardImages,
  paintCard,
  printCaption,
  shareablePNG,
  setCardImage,
  visiblePicks,
  type CardFormat,
  type CardLayout,
} from '../lib/shareCard'
import { Dialog } from './ui'
import './shareCard.css'

type Props = {
  personaFirst?: boolean
  zh: boolean
  target: number[]
  positive: Art[]
  close: () => void
}
export default function ShareCard({ zh, target, positive, close, personaFirst = false }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const { choices, info } = useMemo(() => cardProfile(target, positive, zh), [target, positive, zh])
  const [layout, design] = useState<CardLayout>(
    personaFirst ? 'persona' : choices.length >= 2 ? 'spread' : 'cover',
  )
  const [format, resize] = useState<CardFormat>('portrait')
  const [dark, tint] = useState(false)
  const [paper, pickPaper] = useState<number>()
  const [draft, write] = useState<string>()
  const poster = layout === 'persona'
  const caption = poster ? printCaption(draft ?? info.subtitle) : undefined
  const swatch = poster ? paper : undefined
  const [fit, contain] = useState(false)
  const [slot, focus] = useState(0)
  const [chosen, choose] = useState(() => choices.slice(0, 3))
  const [page, turn] = useState(0)
  const [retry, refresh] = useState(0)
  const [exporting, busy] = useState(false)
  const [failed, problem] = useState<'save' | 'share'>()
  const stage = useRef<HTMLCanvasElement>(null)
  const active = visiblePicks(layout, chosen)
  const perPage = 6
  const pageCount = Math.ceil(choices.length / perPage)
  const [w, h] = cardSizes[format]
  // Decode only when the artwork changes. Repaint the same images when
  // the user types a caption or adjusts the paper, without a loading flash.
  const source = useMemo(() => ({ layout, chosen, retry }), [layout, chosen, retry])
  const [loaded, decoded] = useState<{ source: typeof source; images?: HTMLImageElement[] }>()
  useEffect(() => {
    if (!source.chosen.length) return
    let stale = false
    loadCardImages(source.layout, source.chosen)
      .then((images) => {
        if (!stale) decoded({ source, images })
      })
      .catch(() => {
        if (!stale) decoded({ source })
      })
    return () => {
      stale = true
    }
  }, [source])
  const plan = useMemo(
    () => ({ info, options: { layout, format, dark, fit, caption, swatch }, source }),
    [info, layout, format, dark, fit, caption, swatch, source],
  )
  const [result, rendered] = useState<{
    plan: typeof plan
    ok: boolean
    file?: File
    url?: string
  }>()
  const ready = result?.plan === plan && result.ok
  const error = result?.plan === plan && !result.ok
  useLayoutEffect(() => {
    problem(undefined)
    const cv = stage.current
    if (!cv || loaded?.source !== plan.source) return
    if (!loaded.images) return rendered({ plan, ok: false })
    try {
      paintCard(cv, plan.info, plan.options, plan.source.chosen, loaded.images)
      rendered({ plan, ok: true })
    } catch {
      rendered({ plan, ok: false })
      return
    }
    // Use one PNG for long-press, the browser download and the system share sheet.
    let stale = false
    let url: string | undefined
    const timer = window.setTimeout(async () => {
      try {
        const blob = await encodedPNG(cv)
        if (stale) return
        if (!blob) throw new Error('PNG export failed')
        url = URL.createObjectURL(blob)
        const file = await shareablePNG(cv, plan.options.format, blob)
        if (!stale) rendered({ plan, ok: true, file, url })
      } catch {
        if (!stale) problem('save')
      }
    }, 150)
    return () => {
      stale = true
      window.clearTimeout(timer)
      if (url) URL.revokeObjectURL(url)
    }
  }, [plan, loaded])
  const title = poster
    ? t('制作人格海报', 'Make a persona poster')
    : t('制作分享卡', 'Make a share card')
  const description = [
    info.title,
    info.line,
    caption,
    ...active.map((a) => desc(a, zh)),
    ...info.palette,
  ]
    .filter(Boolean)
    .join(' · ')
  const change = (value: CardLayout) => {
    design(value)
    focus(0)
  }
  async function share() {
    if (!ready || exporting || !result.file) return
    busy(true)
    problem(undefined)
    try {
      await navigator.share({ files: [result.file] })
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) problem('share')
    } finally {
      busy(false)
    }
  }
  const png = ready && result.url
  const saveLabel = poster
    ? t('保存海报 PNG', 'Save poster as PNG')
    : t('保存分享卡 PNG', 'Save card as PNG')
  return (
    <Dialog name="sc-studio" title={title} close={close}>
      <div className="sc-heading">
        <h2>{title}</h2>
      </div>
      {!info.palette.length ? (
        <p className="sc-empty">
          {t(
            '先收藏一张作品或在测试中选出喜欢的画面。',
            'Save a work or choose an image in a test to make your card.',
          )}
        </p>
      ) : (
        <div className="sc-work">
          <div className="sc-preview">
            <div className="sc-surface" aria-busy={!ready && !error}>
              <canvas
                ref={stage}
                role="img"
                aria-label={description}
                style={{ visibility: ready && !png ? 'visible' : 'hidden' }}
              />
              {png && <img className="sc-png" alt={description} src={png} width={w} height={h} />}
              {!ready && !error && <span role="status">{t('正在排版…', 'Composing…')}</span>}
              {error && (
                <div role="alert">
                  {layout === 'colors'
                    ? t('无法生成图片，请重试。', 'Unable to render. Please retry.')
                    : t(
                        '图片加载失败，请换图或使用无图色谱。',
                        'Image unavailable. Try a different work or the color print.',
                      )}
                  <button className="outline" onClick={() => refresh((n) => n + 1)}>
                    {t('重试', 'Retry')}
                  </button>
                </div>
              )}
            </div>
            <span className="sc-resolution">
              PNG　{w} × {h} px {png && t(' · 可长按或右键保存', ' · Hold or right-click to save')}
            </span>
          </div>
          <div className="sc-sheet">
            <div className="sc-controls">
              <div className="sc-field">
                <h3>{t('版式', 'Layout')}</h3>
                <div
                  className="sc-options sc-layout"
                  role="group"
                  aria-label={t('卡片版式', 'Card layout')}
                >
                  {(
                    [
                      ['persona', t('人格海报', 'Persona'), Fingerprint],
                      ['cover', t('单图封面', 'Cover'), GalleryVerticalEnd],
                      ['spread', t('拼图', 'Collage'), PanelsTopLeft],
                      ['colors', t('无图色谱', 'Colors only'), Palette],
                    ] as const
                  ).map(([key, name, Icon]) => (
                    <button
                      key={key}
                      disabled={key === 'spread' && choices.length < 2}
                      aria-pressed={key === layout}
                      onClick={() => change(key)}
                    >
                      <Icon aria-hidden />
                      {name}
                    </button>
                  ))}
                </div>
                {choices.length < 2 && (
                  <p>{t('再选一张作品即可使用拼图。', 'Pick one more work to use Collage.')}</p>
                )}
              </div>
              <div className="sc-pair">
                <div className="sc-field">
                  <h3>{t('画幅', 'Size')}</h3>
                  <div className="sc-options" role="group" aria-label={t('画幅', 'Size')}>
                    {(['portrait', 'square', 'story'] as const).map((k) => (
                      <button key={k} aria-pressed={format === k} onClick={() => resize(k)}>
                        {k === 'portrait' ? '3:4' : k === 'story' ? '9:16' : '1:1'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sc-field">
                  <h3>{t('纸色', 'Paper')}</h3>
                  <div className="sc-options" role="group" aria-label={t('纸色', 'Paper')}>
                    <button
                      aria-pressed={!dark && swatch === undefined}
                      onClick={() => {
                        tint(false)
                        pickPaper(undefined)
                      }}
                    >
                      {t('米白', 'Ivory')}
                    </button>
                    <button
                      aria-pressed={dark && swatch === undefined}
                      onClick={() => {
                        tint(true)
                        pickPaper(undefined)
                      }}
                    >
                      {t('墨黑', 'Ink')}
                    </button>
                  </div>
                </div>
              </div>
              {poster && (
                <div className="sc-field">
                  <div className="sc-line">
                    <h3>{t('用我的配色做底色', 'Use a profile color')}</h3>
                    {swatch !== undefined && (
                      <span className="sc-code">{info.palette[swatch]?.toUpperCase()}</span>
                    )}
                  </div>
                  <div
                    className="sc-swatches"
                    role="group"
                    aria-label={t('海报底色', 'Poster background')}
                  >
                    {info.palette.map((hex, i) => (
                      <button
                        key={hex}
                        style={{ backgroundColor: hex }}
                        aria-label={hex.toUpperCase()}
                        title={hex.toUpperCase()}
                        aria-pressed={swatch === i}
                        onClick={() => pickPaper(i)}
                      >
                        {swatch === i && (
                          <span>
                            <Check aria-hidden />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {layout !== 'colors' ? (
                <div className="sc-field">
                  <div className="sc-line">
                    <h3>
                      {poster ? t('海报主图', 'Featured image') : t('选取作品', 'Choose images')}
                    </h3>
                    <label>
                      <input
                        type="checkbox"
                        checked={fit}
                        onChange={(e) => contain(e.currentTarget.checked)}
                      />
                      {t('保留完整画面', 'Fit to frame')}
                    </label>
                  </div>
                  {active.length > 1 && (
                    <div
                      className="sc-slots"
                      role="group"
                      aria-label={t('要替换的位置', 'Frame to replace')}
                    >
                      {active.map((a, i) => (
                        <button key={a.id} aria-pressed={slot === i} onClick={() => focus(i)}>
                          <img src={path(a)} alt="" />
                          {[t('主图', 'Main'), t('配图一', 'Second'), t('配图二', 'Third')][i]}
                        </button>
                      ))}
                    </div>
                  )}
                  <div
                    className="sc-choices"
                    role="group"
                    aria-label={t('从喜欢的作品中选择', 'Choose from your picks')}
                  >
                    {choices.slice(page * perPage, (page + 1) * perPage).map((a, i) => {
                      const selected = a.id === active[slot]?.id
                      return (
                        <button
                          aria-pressed={selected}
                          key={a.id}
                          aria-label={page * perPage + i + 1 + ' · ' + desc(a, zh)}
                          onClick={() => choose((old) => setCardImage(old, slot, a))}
                        >
                          <img src={path(a)} alt="" />
                          {selected && (
                            <span>
                              <Check aria-hidden />
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                  {pageCount > 1 && (
                    <div className="sc-line sc-pages">
                      <button onClick={() => turn((p) => (p + pageCount - 1) % pageCount)}>
                        {t('上一组', 'Previous')}
                      </button>
                      <span aria-live="polite">
                        {page + 1} / {pageCount}
                      </span>
                      <button onClick={() => turn((p) => (p + 1) % pageCount)}>
                        {t('下一组', 'Next')}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="sc-field">
                  <h3>{t('我的配色', 'My palette')}</h3>
                  <div className="sc-palette">
                    {info.palette.map((c) => (
                      <i key={c} style={{ background: c }} title={c.toUpperCase()} />
                    ))}
                  </div>
                  <p>
                    {t(
                      '使用所有偏好作品的代表色绘制图案，不含原图与署名。',
                      'The print uses your profile palette, with no images or artist names.',
                    )}
                  </p>
                </div>
              )}
              {poster && (
                <div className="sc-field sc-writing">
                  <div className="sc-line">
                    <label htmlFor="sc-draft">{t('写一句话', 'Add a line')}</label>
                    <button
                      disabled={draft === undefined || draft === info.subtitle}
                      onClick={() => write(undefined)}
                    >
                      {t('恢复原句', 'Reset text')}
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={captionLimit}
                    id="sc-draft"
                    value={draft ?? info.subtitle}
                    placeholder={t('留空可隐藏这一行', 'Leave blank to hide the line')}
                    onChange={(e) => write(e.currentTarget.value)}
                  />
                </div>
              )}
              <div className="sc-note">
                <ShieldCheck aria-hidden />
                <p>
                  {t(
                    '仅保存预览内容，不包含原始答案、灵感板名称或个人链接。',
                    'Only the preview is saved. Answers, board names and personal links stay private.',
                  )}
                </p>
              </div>
            </div>
            <div className="sc-bottom">
              {failed && (
                <p role="alert">
                  {failed === 'share'
                    ? t(
                        '当前无法直接分享，请先将 PNG 保存到设备。',
                        'Sharing is unavailable. Save the PNG instead.',
                      )
                    : t(
                        '保存失败，请重试或长按预览另存。',
                        'Save failed. Try again or save the preview manually.',
                      )}
                </p>
              )}
              <div className="sc-export">
                {png ? (
                  <a
                    className="primary"
                    href={png}
                    download={'TasteDNA-' + info.en + ' ' + format + '.png'}
                  >
                    <Download aria-hidden />
                    {saveLabel}
                  </a>
                ) : failed === 'save' ? (
                  <button className="primary" onClick={() => refresh((n) => n + 1)}>
                    {t('重新生成 PNG', 'Retry PNG')}
                  </button>
                ) : (
                  <button disabled className="primary">
                    <Download aria-hidden />
                    {saveLabel}
                  </button>
                )}
                {ready && result.file && (
                  <button className="outline" disabled={exporting} onClick={share}>
                    <Share aria-hidden />
                    {t('分享', 'Share')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  )
}
