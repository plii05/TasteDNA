'use client'
import { useMemo, useState, type ReactNode } from 'react'
import {
  Camera,
  ChartNoAxesColumn,
  ChevronDown,
  Heart,
  IdCard,
  ImagePlus,
  Images,
  LockKeyhole,
  RefreshCw,
  ScanLine,
  SwatchBook,
} from 'lucide-react'
import { byId, path, workTitle } from '../lib/gallery'
import type { CollectionIndex } from '../lib/folio'
import type { InsightSignals } from '../lib/insightSignals'
import { axisNames, toneName } from '../lib/photoInsights'
import { styleIdentity } from '../lib/styleIdentity'
import { inspiration } from '../lib/styleInspiration'
import { printData, type Motif } from '../lib/stylePrint'
import { ShelfButton, type Tools } from './ui'
import IdentityCard, { CopyText, MotifSwitch, Print } from './IdentityCard'
import './styleBook.css'

type Props = {
  data: InsightSignals
  guest: boolean
  tools: Tools
  index: CollectionIndex
  back: () => void
  upload: () => void
  reset: () => void
  canImport: boolean
  actions?: ReactNode
  selector: ReactNode
  excluded: string[]
}

function Inspiration({
  tools,
  data,
  index,
  excluded,
}: Pick<Props, 'tools' | 'data' | 'index' | 'excluded'>) {
  const { zh } = tools
  const t = (a: string, b: string) => (zh ? a : b)
  const [mode, choose] = useState<'echo' | 'stretch'>('echo')
  const [batch, next] = useState(0)
  const stretch = mode === 'stretch'
  const options = useMemo(() => {
    const visible = index.groups.catalog
    const echo = inspiration(data, visible, excluded, 'echo')
    // Keep full-size collections disjoint; a small filtered collection can
    // legitimately demonstrate two different readings of the same artwork.
    const omit =
      visible.length - excluded.length >= 48 ? [...excluded, ...echo.map((r) => r.id)] : excluded
    const stretch = inspiration(data, visible, omit, 'stretch')
    return { echo, stretch }
  }, [data, index.groups.catalog.join(), excluded.join()])
  const works = options[mode],
    pages = Math.ceil(works.length / 4),
    page = batch % Math.max(1, pages)
  const rows = works.slice(4 * page, 4 * page + 4)
  const axes = axisNames(zh)
  return (
    <section className="sk-picks">
      <div className="sk-heading">
        <h2>{t('为你选的灵感', 'Inspiration for you')}</h2>
        <div className="sk-controls">
          <div className="sk-switch" role="group" aria-label={t('推荐方向', 'Inspiration mode')}>
            <button
              aria-pressed={!stretch}
              onClick={() => {
                choose('echo')
                next(0)
              }}
            >
              {t('延续风格', 'Similar')}
            </button>
            <button
              aria-pressed={stretch}
              onClick={() => {
                choose('stretch')
                next(0)
              }}
            >
              {t('试点新意', 'Explore')}
            </button>
          </div>
          {pages > 1 && (
            <button className="textBtn" onClick={() => next((page + 1) % pages)}>
              <RefreshCw />
              {t('换一组', 'Next set')}
              <span aria-live="polite">
                {page + 1} / {pages}
              </span>
            </button>
          )}
        </div>
      </div>
      <p>
        {stretch
          ? t(
              '保留相近的配色和画面特征，试着在一个维度拉开差距。',
              'Explore a shift in one trait while keeping other features and colors close.',
            )
          : t(
              '从馆藏中挑选配色和画面特征相近的作品。',
              'Explore works with similar colors and visual traits.',
            )}{' '}
        {t(
          '下方数字依次为本组选图和推荐作品在馆藏中的百分位。',
          'Compare gallery percentiles for your selection first and each work second.',
        )}
      </p>
      {rows.length ? (
        <div className="sk-grid">
          {rows.map(({ id, axis, from, to, hex }) => {
            const art = byId[id],
              title = workTitle(art, zh),
              saved = tools.saved.includes(id)
            const label = (saved ? t('取消收藏', 'Unsave') : t('收藏', 'Save')) + ' ' + title
            return (
              <article key={id}>
                <button
                  className="sk-view"
                  onClick={() =>
                    tools.open(
                      art,
                      rows.map((w) => byId[w.id]),
                    )
                  }
                  aria-label={t('查看作品 ', 'View work ') + title}
                >
                  <img loading="lazy" src={path(art)} alt={title} />
                </button>
                <div className="sk-row">
                  <h3 title={title}>{title}</h3>
                  <button
                    className="round"
                    aria-pressed={saved}
                    aria-label={label}
                    title={label}
                    onClick={() => tools.toggle(art)}
                  >
                    <Heart fill={saved ? 'currentColor' : 'none'} />
                  </button>
                </div>
                <div className="sk-compare">
                  <i
                    style={{ background: hex }}
                    title={t('档案配色中的近似色', 'Closest profile swatch') + ' · ' + hex}
                  />
                  {axes[axis]}
                  <b>{from}</b>
                  <span>/</span>
                  <b>{to}</b>
                </div>
                {tools.pick && (
                  <ShelfButton art={art} zh={zh} ids={tools.shortlist ?? []} pick={tools.pick} />
                )}
              </article>
            )
          })}
        </div>
      ) : (
        <div className="pi-empty">
          <p>{t('当前可见的馆藏中没有符合条件的作品。', 'No matches among visible works.')}</p>
          {stretch && (
            <button
              className="outline"
              onClick={() => {
                choose('echo')
                next(0)
              }}
            >
              {t('查看相近作品', 'Try similar works')}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export default function StyleBook({
  data,
  tools,
  guest,
  selector,
  actions,
  index,
  back,
  upload,
  canImport,
  reset,
  excluded,
}: Props) {
  const { zh } = tools
  const t = (a: string, b: string) => (zh ? a : b)
  const identity = useMemo(() => styleIdentity(data, zh), [data, zh])
  const print = useMemo(
    () => (identity ? printData(data, identity, zh, guest) : null),
    [data, identity, zh, guest],
  )
  const [motif, setMotif] = useState<Motif>('tide')
  const [card, open] = useState(false)
  return (
    <div className="sk">
      <div className="sk-toolbar">
        <div>
          <h1>{t('个人风格档案', 'Style profile')}</h1>
          <span>
            {guest ? <Images /> : <LockKeyhole />}
            {guest
              ? t('公开样片示例', 'Public sample')
              : t('仅在本机分析', 'Analyzed locally')} · {data.count}
            {t(' 张', data.count === 1 ? ' photo' : ' photos')}
          </span>
        </div>
        <div className="sk-actions">
          {selector}
          <button className="textBtn" onClick={upload}>
            {canImport ? <ImagePlus /> : <Images />}
            {canImport ? t('导入我的照片', 'Import photos') : t('我的图库', 'My photos')}
          </button>
        </div>
      </div>
      {identity && print ? (
        <>
          <section className="sk-spread">
            <div className="sk-cover">
              <Print p={print} m={motif} />
              <div className="sk-under">
                <span>{t('按选图配色绘制', 'Drawn from your palette')}</span>
                <MotifSwitch zh={zh} value={motif} change={setMotif} />
              </div>
            </div>
            <div className="sk-copy">
              {zh && (
                <div className="sk-en" lang="en">
                  {identity.english}
                </div>
              )}
              <h2>{identity.name}</h2>
              <p>{identity.statement}</p>
              <div className="sk-words">
                {identity.keywords.map((word) => (
                  <span key={word}>{word}</span>
                ))}
              </div>
              <div className="sk-chips">
                {print.colors.map((color, i) => (
                  <div key={color}>
                    <i style={{ background: color }} />
                    <b>{toneName(color, zh)}</b>
                    <span>{print.portions[i]}%</span>
                  </div>
                ))}
              </div>
              {data.count < 5 && (
                <p className="sk-small">
                  {t(
                    '样本较少，风格只描述这次选图。',
                    'A small sample. This style describes only these photos.',
                  )}
                </p>
              )}
              <div className="sk-buttons">
                <button className="primary" onClick={() => open(true)}>
                  <IdCard />
                  {t('制作身份卡', 'Create style card')}
                </button>
                <button className="outline" onClick={back}>
                  <ChartNoAxesColumn />
                  {t('查看洞察', 'See insights')}
                </button>
              </div>
              {actions}
            </div>
          </section>
          <details className="sk-clues">
            <summary>
              <ScanLine />
              {t('为什么是「' + identity.name + '」？', 'Why this style?')}
              <ChevronDown />
            </summary>
            <div>
              {identity.clues.map(({ title, body, axis }, i) => (
                <article key={i}>
                  <h3>
                    {title}
                    {axis >= 0 && (
                      <span>
                        {t('第 ' + data.axes[axis] + ' 百分位', 'Percentile ' + data.axes[axis])}
                      </span>
                    )}
                  </h3>
                  <p>{body}</p>
                </article>
              ))}
            </div>
            <p>
              {t(
                '风格名由主色和最突出的画面特征组合而成。五项特征都接近馆藏中点时，改用画幅命名。更换选图后，结果会随之更新。',
                'The name pairs your leading color with the most distinctive trait, or with framing when all five traits sit near the midpoint. Change photos to recalculate it.',
              )}
            </p>
          </details>
          <Inspiration data={data} tools={tools} index={index} excluded={excluded} />
          <section className="sk-task">
            <div>
              <Camera />
              <h2>{t('下一张，试试这样拍', 'Try this shot')}</h2>
            </div>
            <p>{identity.prompt}</p>
            <CopyText
              key={identity.prompt}
              text={identity.prompt}
              label={t('复制拍摄题', 'Copy brief')}
              zh={zh}
            />
          </section>
          <div className="sk-note">
            <SwatchBook />
            {t(
              '档案描述本次选图。个人照片保留在此浏览器，收藏馆藏作品会更新你的收藏。',
              'This profile describes the selected photos, which stay in this browser. Saving a gallery work updates your collection.',
            )}
          </div>
          {card && <IdentityCard p={print} m={motif} change={setMotif} close={() => open(false)} />}
        </>
      ) : (
        <div className="pi-empty">
          <p>{t('当前范围没有可分析的照片。', 'No photos to analyze in this selection.')}</p>
          <button className="outline" onClick={reset}>
            {t('分析全部照片', 'Analyze all photos')}
          </button>
        </div>
      )}
    </div>
  )
}
