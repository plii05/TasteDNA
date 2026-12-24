'use client'

import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { GalleryHorizontal, Image as ImageIcon, Maximize } from 'lucide-react'
import { titleFont, bodyFont, type Kit } from '../lib/brandTypes'
import { folioTheme } from '../lib/brandStore'
import type { Art } from '../lib/engine'
import type { Folio } from '../lib/folio'
import { frameOf, frameStyle } from '../lib/composition'
import {
  folioArt,
  folioPath,
  type PrivatePlates,
  customEdition,
  folioPaper,
  folioPNG,
  folioPlates,
  folioRatios,
} from '../lib/folioPrint'
import { desc as galleryDesc, workTitle as galleryTitle } from '../lib/gallery'
import type { Tools } from './ui'
import './folioView.css'

function Poster({
  folio,
  zh,
  privateArt,
  brand,
}: {
  brand?: Kit
  folio: Folio
  zh: boolean
  privateArt?: PrivatePlates
}) {
  const [state, setState] = useState<'ready' | 'busy' | 'error' | { url: string }>('ready')
  const task = useRef<AbortController | null>(null)
  const url = useRef('')
  useEffect(
    () => () => {
      task.current?.abort()
      if (url.current) URL.revokeObjectURL(url.current)
    },
    [],
  )
  async function save() {
    if (state === 'busy') return
    if (!url.current) {
      const run = new AbortController()
      task.current = run
      setState('busy')
      try {
        const png = await folioPNG(folio, zh, run.signal, privateArt, brand)
        if (run.signal.aborted) return
        url.current = URL.createObjectURL(png)
        setState({ url: url.current })
      } catch {
        if (!run.signal.aborted) setState('error')
        return
      }
    }
    const link = document.createElement('a')
    link.href = url.current
    link.download = 'TasteDNA-Portfolio.png'
    document.body.append(link)
    link.click()
    link.remove()
  }
  return (
    <>
      <button
        type="button"
        className="fv-action"
        onClick={save}
        disabled={state === 'busy'}
        aria-busy={state === 'busy'}
      >
        <ImageIcon aria-hidden />
        {state === 'busy'
          ? zh
            ? '正在生成…'
            : 'Preparing…'
          : zh
            ? '保存长图 PNG'
            : 'Save PNG poster'}
      </button>
      {state === 'error' && (
        <p role="alert" className="fv-notice">
          {zh
            ? '长图生成失败，请确认图片已加载后重试。'
            : 'Could not create the poster. Check that the images have loaded and try again.'}
        </p>
      )}
      {typeof state === 'object' && (
        <p role="status" className="fv-notice">
          {zh ? '长图已生成。' : 'Poster ready. '}
          <a href={state.url} target="_blank" rel="noopener noreferrer">
            {zh ? '打开图片，长按可保存' : 'Open image to save manually'}
          </a>
        </p>
      )}
    </>
  )
}

function jump(node?: HTMLElement | null) {
  if (!node) return
  node.focus({ preventScroll: true })
  node.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    block: 'start',
    inline: 'start',
  })
}

export default function FolioView({
  folio,
  tools,
  privateArt,
  brand,
}: {
  brand?: Kit
  folio: Folio
  tools: Pick<Tools, 'zh' | 'open' | 'immerse'> & Partial<Tools>
  privateArt?: PrivatePlates
}) {
  const resolve = (key: string) => folioArt(key, privateArt)
  const workTitle = (art: Art, zh: boolean) =>
    privateArt?.has(art.id) ? (art.title ?? '') : galleryTitle(art, zh)
  const desc = (art: Art, zh: boolean) =>
    privateArt?.has(art.id) ? workTitle(art, zh) : galleryDesc(art, zh)
  const { zh, open, immerse } = tools
  const { title, name, bio, layout, sections } = folio
  const { paper, ink, muted, line } = brand ? folioTheme(brand) : folioPaper[folio.paper]
  const works = sections.flatMap((section) => section.ids.map(resolve))
  const lead = works.find((art) => art.id === folio.cover) ?? works[0]
  const designed = customEdition(folio)
  const style = folio.coverStyle ?? 'inset'
  const bleed = style === 'bleed'
  const photoStyle = (art: Art): CSSProperties =>
    designed
      ? frameStyle(frameOf(folio, art.id))
      : { objectPosition: art.cat === 'fashion' ? '50% 22%' : '50% 50%' }
  const solo = works.length === 1
  const id = useId()
  const chapter = useRef<Array<HTMLHeadingElement | null>>([])
  const frames = useRef<Record<string, HTMLButtonElement | null>>({})
  const artButton = (art: Art, cover = false, position?: CSSProperties) => {
    const caption = workTitle(art, zh)
    const description = desc(art, zh)
    return (
      <button
        type="button"
        key={art.id}
        className={cover ? 'fv-cover' : 'fv-art'}
        style={position}
        data-wide={(!cover && folio.frames?.[art.id]?.span === 2) || undefined}
        aria-label={[zh ? '查看详情' : 'View details', description, art.credit].join(' · ')}
        ref={
          cover
            ? undefined
            : (el) => {
                frames.current[art.id] = el
              }
        }
        onClick={() => open(art, works)}
      >
        <span
          className="fv-image"
          style={
            designed && cover
              ? { aspectRatio: folioRatios(folio, art.id).cover }
              : designed && layout === 'film'
                ? { aspectRatio: folioRatios(folio, art.id).chapter }
                : undefined
          }
        >
          <img
            src={folioPath(art)}
            alt={description}
            width={art.w}
            height={art.h}
            loading={cover ? 'eager' : 'lazy'}
            style={photoStyle(art)}
          />
          <span className="fv-expand">
            <Maximize aria-hidden />
          </span>
        </span>
        {!position && !(cover && bleed) && (
          <span className="fv-caption">
            {cover && !solo ? (
              <span aria-hidden className="fv-colors">
                {art.palette.map((color, i) => (
                  <span key={i} style={{ backgroundColor: color }} />
                ))}
              </span>
            ) : (
              <span>{caption}</span>
            )}
            <span className="fv-credit">{art.credit}</span>
          </span>
        )}
      </button>
    )
  }

  return (
    <article
      aria-labelledby={id}
      className={'fv-page fv-' + (layout === 'cover' ? 'poster' : layout)}
      data-layout={layout}
      data-cover={style}
      data-edition={designed || undefined}
      style={
        {
          ...(brand ? { '--serif': titleFont(brand), fontFamily: bodyFont(brand) } : {}),
          '--fv-paper': paper,
          '--fv-ink': ink,
          '--fv-muted': muted,
          '--fv-line': line,
        } as CSSProperties
      }
    >
      <div className="fv-sheet">
        <div className="fv-hero">
          <div className="fv-copy">
            <div className="fv-mast">
              <p className="fv-kicker">{zh ? '视觉作品集' : 'Visual portfolio'}</p>
              <h2 id={id} className={title.length > 18 ? 'fv-long' : ''} dir="auto">
                {title}
              </h2>
            </div>
            <div className="fv-details">
              {bleed && (
                <div className="fv-strip">
                  <span className="fv-colors" aria-hidden>
                    {lead.palette.map((color, i) => (
                      <span key={i} style={{ backgroundColor: color }} />
                    ))}
                  </span>
                  <span className="fv-credit">{lead.credit}</span>
                </div>
              )}
              {solo && bleed && <h3 dir="auto">{sections[0].title}</h3>}
              {name && (
                <p className="fv-by">
                  {zh ? '策展' : 'Curated by'} <bdi>{name}</bdi>
                </p>
              )}
              {bio && (
                <p className="fv-bio" dir="auto">
                  {bio}
                </p>
              )}
            </div>
            <div className="fv-actions">
              {immerse && (
                <button
                  type="button"
                  className="fv-action fv-primary"
                  onClick={() => immerse(works, works[0], title)}
                >
                  <GalleryHorizontal aria-hidden />
                  {zh ? '沉浸看展' : 'Immersive view'}
                </button>
              )}
              <Poster
                key={JSON.stringify([folio, zh, brand])}
                brand={brand}
                folio={folio}
                zh={zh}
                privateArt={privateArt}
              />
            </div>
          </div>
          {solo && !bleed ? (
            <section className="fv-solo">
              <h3 dir="auto">{sections[0].title}</h3>
              {artButton(lead, true)}
            </section>
          ) : (
            artButton(lead, true)
          )}
        </div>
        {sections.length > 1 && (
          <div
            className="fv-index"
            role="navigation"
            aria-label={zh ? '章节目录' : 'Portfolio sections'}
          >
            {sections.map((section, i) => (
              <button
                type="button"
                key={i}
                aria-controls={id + '-' + i}
                onClick={() => jump(chapter.current[i])}
              >
                <span aria-hidden style={{ backgroundColor: resolve(section.ids[0]).palette[0] }} />
                <bdi>{section.title}</bdi>
              </button>
            ))}
          </div>
        )}
        {!solo &&
          sections.map((section, i) => {
            const multiple = section.ids.length > 1
            return (
              <section className="fv-chapter" key={i} aria-labelledby={id + '-' + i}>
                <h3
                  id={id + '-' + i}
                  tabIndex={-1}
                  dir="auto"
                  ref={(el) => {
                    chapter.current[i] = el
                  }}
                >
                  {section.title}
                  {layout === 'cover' && (
                    <span className="fv-rule" aria-hidden>
                      {resolve(section.ids[0]).palette.map((color, j) => (
                        <span key={j} style={{ backgroundColor: color }} />
                      ))}
                    </span>
                  )}
                </h3>
                {designed && layout !== 'film' ? (
                  <div className="fv-plates">
                    {folioPlates(folio, section.ids).map((plate, n) => (
                      <div className="fv-plate" key={n}>
                        <div className="fv-mount" style={{ aspectRatio: plate.w / plate.h }}>
                          {plate.tiles.map((tile) =>
                            artButton(resolve(tile.id), false, {
                              left: (tile.x / plate.w) * 100 + '%',
                              top: (tile.y / plate.h) * 100 + '%',
                              width: (tile.w / plate.w) * 100 + '%',
                              height: (tile.h / plate.h) * 100 + '%',
                            }),
                          )}
                        </div>
                        <div className="fv-legend">
                          {plate.tiles.map(({ id: key }) => {
                            const art = resolve(key)
                            return (
                              <div
                                key={key}
                                className="fv-caption"
                                title={workTitle(art, zh) + ' · ' + art.credit}
                              >
                                <span>{workTitle(art, zh)}</span>
                                <span className="fv-credit">{art.credit}</span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    className={'fv-works' + (multiple ? '' : ' fv-single')}
                    style={
                      designed && multiple
                        ? {
                            gridTemplateColumns: section.ids
                              .map((key) =>
                                folio.frames?.[key]?.span === 2 ? '100%' : 'var(--fv-slide)',
                              )
                              .join(' '),
                          }
                        : undefined
                    }
                  >
                    {section.ids.map((key) => artButton(resolve(key)))}
                  </div>
                )}
                {layout === 'film' && multiple && (
                  <div className="fv-stills">
                    {section.ids.map((key) => {
                      const art = resolve(key)
                      return (
                        <button
                          type="button"
                          key={key}
                          aria-label={[
                            zh ? '定位作品' : 'Go to work',
                            desc(art, zh),
                            art.credit,
                          ].join(' · ')}
                          onClick={() => jump(frames.current[key])}
                        >
                          <img alt="" src={folioPath(art)} loading="lazy" style={photoStyle(art)} />
                        </button>
                      )
                    })}
                  </div>
                )}
              </section>
            )
          })}
      </div>
    </article>
  )
}
