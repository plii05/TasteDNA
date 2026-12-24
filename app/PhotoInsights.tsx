'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  Fingerprint,
  ImageDown,
  ImagePlus,
  Images,
  Layers,
  LockKeyhole,
  Palette,
  SlidersHorizontal,
} from 'lucide-react'
import type { PersonalPhoto } from '../lib/photoTypes'
import type { CollectionIndex } from '../lib/folio'
import type { CompareSource } from '../lib/insightCompare'
import { historySummary, type HistorySelection } from '../lib/insightHistory'
import { photoName } from '../lib/photoShelf'
import { signals, shares, type InsightSignals } from '../lib/insightSignals'
import {
  formatName,
  focusSummary,
  coverIds,
  scoped,
  scopeName,
  type Scope,
  lightPattern,
  toneName,
  summaryData,
  insightText,
} from '../lib/photoInsights'
import { insightPoster, type PosterData } from '../lib/insightPoster'
import InsightHistory from './InsightHistory'
import InsightCompare from './InsightCompare'
import { Dialog, type Tools } from './ui'
import StyleBook from './StyleBook'
import Evolution from './Evolution'
import { StyleActions, type Journal } from './StyleRecords'
import './photoInsights.css'

type Props = {
  zh: boolean
  photos: PersonalPhoto[]
  selected: string[]
  index: CollectionIndex
  guest: boolean
  tools?: Tools
  stylebook?: boolean
  evolution?: boolean
  journal?: Journal
  switchView?: () => void
  test: () => void
  library: () => void
  upload: () => void
  editable: boolean
  hasOwn: boolean
  study: (id: string) => void
  color: (code: string) => void
  mix: (ids: string[]) => void
}
type Panel = Pick<Props, 'photos' | 'zh' | 'study'> & { data: InsightSignals }
const translate = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)

function Evidence({
  photos,
  ids,
  zh,
  study,
}: {
  photos: PersonalPhoto[]
  ids: string[]
  zh: boolean
  study: (id: string) => void
}) {
  const byId = new Map(photos.map((p) => [p.id, p]))
  return (
    <div className="pi-evidence">
      {ids.map((id) => {
        const p = byId.get(id)
        return p ? (
          <button
            key={id}
            type="button"
            onClick={() => study(id)}
            aria-label={(zh ? '查看照片 ' : 'Open photo ') + photoName(p, zh)}
          >
            <img src={p.src} alt="" loading="lazy" />
          </button>
        ) : null
      })}
    </div>
  )
}

function PaletteView({
  zh,
  photos,
  data,
  study,
  color,
  mix,
}: Panel & Pick<Props, 'color' | 'mix'>) {
  const t = translate(zh)
  const [selected, setTone] = useState(0)
  const [copied, setCopied] = useState('')
  const i = Math.min(selected, data.palette.length - 1),
    tone = data.palette[i]
  const weights = shares(data.palette)
  const byId = new Map(photos.map((p) => [p.id, p]))
  const faces = Array.from(new Set(coverIds(data.palette)))
    .map((id) => byId.get(id))
    .filter((p): p is PersonalPhoto => !!p)
  const hex = tone.hex.toUpperCase()
  const trace = useRef<HTMLDetailsElement>(null)
  const months = historySummary(photos).months
  const covered =
    months > 1 ? historySummary(photos.filter((p) => tone.ids.includes(p.id))).months : 0
  useEffect(() => {
    if (copied) {
      const timer = setTimeout(() => setCopied(''), 1800)
      return () => clearTimeout(timer)
    }
  }, [copied])
  return (
    <section className="pi-feature" aria-label={t('配色偏好', 'Color palette')}>
      <div className="pi-lead">
        <h2>{t('配色偏好', 'Color palette')}</h2>
        <div aria-live="polite" className="pi-tone">
          <div>
            <span style={{ background: tone.hex }} />
            {toneName(tone.hex, zh)}
          </div>
          <strong>
            {weights[i]}
            <small>%</small>
          </strong>
          <p>
            {t(
              photos.length +
                ' 张中有 ' +
                tone.ids.length +
                ' 张含相近色' +
                (months > 1 ? '，覆盖 ' + covered + ' / ' + months + ' 个导入月份。' : '。'),
              'Related shades appear in ' +
                tone.ids.length +
                ' of ' +
                photos.length +
                (photos.length === 1 ? ' photo' : ' photos') +
                (months > 1 ? ' across ' + covered + ' of ' + months + ' import months.' : '.'),
            )}
          </p>
        </div>
        <div className="pi-tools">
          <button
            className="textBtn"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(hex)
                setCopied(hex)
              } catch {
                setCopied('error')
              }
            }}
            aria-label={t('复制色值 ', 'Copy hex ') + hex}
          >
            {copied === hex ? <Check /> : <Copy />}
            {copied === hex ? t('已复制', 'Copied') : hex}
          </button>
          <button className="textBtn" onClick={() => color(tone.hex)}>
            <Palette />
            {t('用此色找图', 'Find by color')}
          </button>
        </div>
        {copied === 'error' && (
          <input
            className="pi-fallback"
            aria-label={t('手动复制色值', 'Copy manually')}
            readOnly
            autoFocus
            onFocus={(e) => e.target.select()}
            value={hex}
          />
        )}
      </div>
      <div className="pi-contact">
        <div className="pi-prints">
          {faces.map((p) => (
            <button
              key={p.id}
              onClick={() => study(p.id)}
              aria-label={t('分析 ', 'Study ') + photoName(p, zh)}
            >
              <img src={p.src} alt={photoName(p, zh)} />
            </button>
          ))}
        </div>
        <div className="pi-chips" role="group" aria-label={t('选择色系', 'Choose a color')}>
          {data.palette.map((c, j) => (
            <button
              type="button"
              key={c.hex}
              aria-pressed={i === j}
              onClick={() => {
                if (trace.current) trace.current.open = true
                setTone(j)
                setCopied('')
              }}
              aria-label={toneName(c.hex, zh) + ' · ' + weights[j] + '% ' + c.hex.toUpperCase()}
            >
              <i style={{ background: c.hex }}>{i === j && <Check />}</i>
              <span>{weights[j]}%</span>
              <small>{c.hex.toUpperCase()}</small>
            </button>
          ))}
        </div>
        <p>
          {t(
            '点色卡查看对应照片。色系占比按画面面积估算，每张照片权重相同。',
            'Choose a swatch to see its photos. Area estimates give each image equal weight.',
          )}
        </p>
      </div>
      <details ref={trace} className="pi-trace">
        <summary>
          {t('包含相近色的照片', 'Photos with similar colors')} · {tone.ids.length}
          <ChevronDown />
        </summary>
        <Evidence photos={photos} ids={tone.ids} zh={zh} study={study} />
        <button className="outline" onClick={() => mix(tone.ids.slice(0, 12))}>
          <Layers />
          {t(
            '用其中 ' + Math.min(12, tone.ids.length) + ' 张策展',
            'Curate with ' + Math.min(12, tone.ids.length),
          )}
        </button>
      </details>
    </section>
  )
}

function Composition({ photos, zh, data, study }: Panel) {
  const t = translate(zh)
  const [focus, select] = useState<null | number>(null)
  const groups = [
    data.formats.landscape,
    data.formats.portrait,
    data.formats.square,
    data.symmetry,
    data.detail,
  ]
  const labels = [
    ...formatName(zh),
    t('明暗对称度高', 'High symmetry'),
    t('细节丰富', 'High detail'),
  ]
  const ratios = shares(groups.slice(0, 3).map((ids) => ({ share: ids.length })))
  const scale = Math.max(0.12, ...data.light.map(Math.abs))
  return (
    <section className="pi-compose">
      <h2>{t('画面构图', 'Composition')}</h2>
      <div className="pi-composition">
        <div>
          <h3>{focusSummary(data, zh)}</h3>
          <div className="pi-formats">
            {groups.slice(0, 3).map((ids, i) => (
              <button
                key={i}
                aria-pressed={focus === i}
                disabled={!ids.length}
                onClick={() => select(focus === i ? null : i)}
              >
                <i />
                <span>{labels[i]}</span>
                <span className="pi-meter">
                  <span style={{ width: ratios[i] + '%' }} />
                </span>
                <span>
                  {ids.length}
                  {t(' 张', '')}
                </span>
                <b>{ratios[i]}%</b>
              </button>
            ))}
          </div>
          <p>
            {t(
              '点画幅回看原图。短边达到长边的 95% 时计为近方形。',
              'Choose a format to inspect photos. A short side at least 95% of the long side counts as square.',
            )}
          </p>
        </div>
        <div className="pi-map-area">
          <div
            className="pi-map"
            role="img"
            aria-label={
              t('平均明暗分布', 'Mean light distribution') + ' · ' + lightPattern(data.light, zh)
            }
          >
            {data.light.map((v, i) => {
              const pct = Math.round(v * 100)
              const level = Math.round(146 + (v / scale) * 98)
              return (
                <i
                  key={i}
                  style={{ backgroundColor: 'rgb(' + level + ', ' + level + ', ' + level + ')' }}
                  title={
                    t(
                      '第 ' + (Math.floor(i / 4) + 1) + ' 行，第 ' + ((i % 4) + 1) + ' 列',
                      'Row ' + (Math.floor(i / 4) + 1) + ', column ' + ((i % 4) + 1),
                    ) +
                    ' · ' +
                    (pct > 0 ? '+' : '') +
                    pct +
                    '/100'
                  }
                />
              )
            })}
          </div>
          <div>
            <h3>{lightPattern(data.light, zh)}</h3>
            <p>
              {t(
                '每张图分成 16 格，比较各格与全图的亮度差，再对所有照片取平均。浅色格对应较亮的区域。',
                'Each cell averages brightness relative to its own photo. Lighter squares mark brighter areas across the group.',
              )}
            </p>
          </div>
        </div>
      </div>
      <div className="pi-quality">
        {[3, 4].map((i) => (
          <button
            className="outline"
            key={i}
            aria-pressed={focus === i}
            disabled={!groups[i].length}
            onClick={() => select(focus === i ? null : i)}
          >
            {labels[i]} · {groups[i].length}
          </button>
        ))}
        <p>
          {t(
            '两项均以 608 件馆藏的第 75 百分位为界。',
            'Each label uses the 75th percentile of the 608-work collection.',
          )}
        </p>
      </div>
      {focus !== null && <Evidence photos={photos} ids={groups[focus]} zh={zh} study={study} />}
    </section>
  )
}

function ExportPanel({ data, close }: { data: PosterData; close: () => void }) {
  const t = translate(data.zh)
  const [busy, wait] = useState(false),
    [failed, error] = useState(false)
  const [result, ready] = useState<{ url: string; ext: string }>()
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url)
    },
    [result],
  )
  const title = t('导出洞察报告', 'Export insights')
  async function make(ext: 'png' | 'md') {
    if (busy) return
    wait(true)
    error(false)
    try {
      const file =
        ext === 'png'
          ? await insightPoster(data)
          : new Blob([insightText(data)], { type: 'text/markdown;charset=utf-8' })
      if (!live.current) return
      const url = URL.createObjectURL(file)
      ready({ url, ext })
      const a = document.createElement('a')
      a.download = 'TasteDNA-Insights' + (data.guest ? '-Sample' : '') + '.' + ext
      a.href = url
      document.body.append(a)
      a.click()
      a.remove()
    } catch {
      error(true)
    } finally {
      if (live.current) wait(false)
    }
  }
  return (
    <Dialog title={title} name="pi-export" close={close}>
      <h2>{title}</h2>
      <div className="pi-preview">
        {data.colors.map((c) => (
          <span key={c.hex} style={{ background: c.hex, flex: c.share }} />
        ))}
      </div>
      <p>
        {data.guest ? t('样片示例', 'Sample report') : data.scope} · {data.count}
        {t(' 张', ' photos')} · {data.target.name} {data.target.count}
      </p>
      <p>
        {t(
          '两种文件均只含统计结果和所选对照组信息，不含照片、照片名称、相册名或分享链接。',
          'Both formats contain summary data and comparison groups only. Photos, names, albums and share links stay out of the files.',
        )}
      </p>
      <div className="pi-actions">
        <button className="primary" disabled={busy} onClick={() => void make('png')}>
          <ImageDown />
          {t('保存长图 PNG', 'Save PNG')}
        </button>
        <button className="outline" disabled={busy} onClick={() => void make('md')}>
          <FileText />
          {t('下载 Markdown', 'Save Markdown')}
        </button>
      </div>
      <div role="status">
        {busy ? (
          t('正在生成…', 'Creating…')
        ) : failed ? (
          t('生成失败，请重试。', 'Could not export. Try again.')
        ) : result ? (
          <a
            href={result.url}
            target="_blank"
            rel="noopener noreferrer"
            download={result.ext === 'md' ? 'TasteDNA-Insights.md' : undefined}
          >
            {result.ext === 'png'
              ? t('查看已生成的长图', 'View full image')
              : t('报告已生成，重新下载', 'Download again')}
          </a>
        ) : null}
      </div>
    </Dialog>
  )
}

export default function PhotoInsights({
  zh,
  photos,
  selected,
  index,
  guest,
  test,
  library,
  upload,
  editable,
  hasOwn,
  tools,
  stylebook,
  evolution,
  journal,
  switchView,
  study,
  color,
  mix,
}: Props) {
  const t = translate(zh)
  const [scope, setScope] = useState<Scope>(selected.length ? 'picked' : 'all')
  const [album, group] = useState('')
  const [source, compare] = useState<CompareSource>(
    guest || !index.groups.selected.length ? 'catalog' : 'selected',
  )
  const [period, track] = useState<HistorySelection | null>(null)
  const [file, exportData] = useState<PosterData>()
  const albums = useMemo(
    () => Array.from(new Set(photos.map((p) => p.album).filter(Boolean))).sort(),
    [photos],
  )
  const picked = useMemo(
    () => scoped(photos, scope, selected, album),
    [photos, scope, selected, album],
  )
  const dates = useMemo(() => historySummary(picked), [picked])
  const data = useMemo(() => signals(picked), [picked])
  const sections = ['palette', 'composition', 'history', 'compare']
  const [current, jump] = useState(0)
  const holder = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (stylebook || evolution) return
    const sec = Array.from(holder.current?.querySelectorAll('[data-insight]') ?? [])
    const active = () => {
      const top = window.innerWidth < 730 ? 148 : 112
      let i = 0
      sec.forEach((node, k) => {
        if (node.getBoundingClientRect().top <= top) i = k
      })
      if (
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 6 &&
        window.scrollY > 0
      )
        i = sec.length - 1
      jump(i)
    }
    active()
    window.addEventListener('scroll', active, { passive: true })
    window.addEventListener('resize', active)
    return () => {
      window.removeEventListener('scroll', active)
      window.removeEventListener('resize', active)
    }
  }, [!!data.count, stylebook, evolution])
  const analysisKey = picked.map((p) => p.id).join()
  const label = [
    t('配色偏好', 'Colors'),
    t('画面构图', 'Composition'),
    t('时间变化', 'Over time'),
    t('选图对照', 'Compare'),
  ]
  function scroll(i: number) {
    holder.current
      ?.querySelectorAll<HTMLElement>('[data-insight]')
      [i]?.scrollIntoView({ block: 'start' })
  }
  const canPick = selected.length > 0,
    favorite = photos.filter((p) => p.favorite).length
  const selectedAlbum = albums.indexOf(album)
  const contrast =
    photos.length >= 6 && photos.some((p) => p.visual.raw[1] !== photos[0].visual.raw[1])
  const selector = (
    <label>
      <SlidersHorizontal />
      <select
        aria-label={t('分析范围', 'Photo selection')}
        value={scope === 'album' ? 'album' + selectedAlbum : scope}
        onChange={(e) => {
          const v = e.target.value
          if (v.startsWith('album')) {
            setScope('album')
            group(albums[Number(v.slice(5))] || '')
          } else setScope(v as Scope)
          window.scrollTo(0, 0)
        }}
      >
        <option value="all">
          {scopeName('all', zh)} · {photos.length}
        </option>
        {(!!favorite || scope === 'likes') && (
          <option value="likes">
            {scopeName('likes', zh)} · {favorite}
          </option>
        )}
        {(canPick || scope === 'picked') && (
          <option value="picked">
            {scopeName('picked', zh)} · {selected.length}
          </option>
        )}
        {(contrast || scope === 'cooler' || scope === 'warmer') &&
          (['cooler', 'warmer'] as const).map((side) => (
            <option key={side} value={side} disabled={!contrast}>
              {scopeName(side, zh)} · {contrast ? Math.floor(photos.length / 2) : 0}
            </option>
          ))}
        {albums.map((a, i) => (
          <option key={a} value={'album' + i}>
            {t('相册 · ', 'Album · ') + a}
          </option>
        ))}
        {scope === 'album' && selectedAlbum < 0 && (
          <option value="album-1">{t('原相册已空', 'Empty album')}</option>
        )}
      </select>
      <ChevronDown />
    </label>
  )
  if (evolution && tools && journal && switchView)
    return (
      <Evolution
        data={data}
        photos={picked}
        excluded={guest ? photos.map((p) => p.id) : []}
        scope={scope}
        selector={photos.length ? selector : null}
        tools={tools}
        index={index}
        guest={guest}
        journal={journal}
        back={switchView}
        importPhotos={editable && !hasOwn ? upload : library}
        canImport={editable && !hasOwn}
      />
    )
  if (stylebook && tools && switchView)
    return (
      <StyleBook
        key={analysisKey}
        actions={
          journal && (
            <StyleActions data={data} scope={scope} zh={zh} journal={journal} guest={guest} />
          )
        }
        data={data}
        tools={tools}
        guest={guest}
        index={index}
        selector={selector}
        back={switchView}
        upload={guest && !hasOwn && editable ? upload : library}
        canImport={guest && !hasOwn && editable}
        reset={() => setScope('all')}
        excluded={guest ? photos.map((p) => p.id) : []}
      />
    )

  return (
    <>
      <div className="pi-top">
        <div>
          <div className="pi-meta">
            {guest ? (
              <>
                <Images />
                {t('公开样片示例', 'Public samples')}
              </>
            ) : (
              <>
                <LockKeyhole />
                {t('仅在本机分析', 'Analyzed locally')}
              </>
            )}
            <b>·</b>
            {data.count}
            {t(' 张', ' photos')}
            {!guest && !!dates.days && (
              <>
                <b>·</b>
                {dates.days > 1
                  ? dates.first + ' – ' + dates.last
                  : t('导入于 ', 'Imported ') + dates.first}
              </>
            )}
          </div>
          <h1>{t('个人审美洞察', 'Photo insights')}</h1>
        </div>
        <div className="pi-actions">
          {switchView && (
            <button className="outline" onClick={switchView}>
              <Fingerprint />
              {t('风格档案', 'Style profile')}
            </button>
          )}
          <button className="outline" onClick={guest && !hasOwn && editable ? upload : library}>
            {guest && !hasOwn && editable ? <ImagePlus /> : <Images />}
            {guest && !hasOwn && editable
              ? t('导入我的照片', 'Import photos')
              : t('我的图库', 'My photos')}
          </button>
          <button
            className="primary"
            disabled={!data.count}
            onClick={() =>
              exportData(
                summaryData(picked, data, zh, guest, scope, source, index.groups[source], period),
              )
            }
          >
            <Download />
            {t('导出报告', 'Export report')}
          </button>
        </div>
      </div>
      <div className="pi-nav">
        <div role="navigation" aria-label={t('报告章节', 'Report sections')}>
          {sections.map((key, i) => (
            <button
              key={key}
              aria-current={current === i ? 'location' : undefined}
              disabled={!data.count}
              onClick={() => scroll(i)}
            >
              {label[i]}
            </button>
          ))}
        </div>
        {selector}
      </div>
      {data.count ? (
        <div ref={holder} className="pi-body">
          <div data-insight="palette">
            {data.count < 5 && (
              <p className="pi-small">
                {t(
                  '照片较少，这份结果只代表当前选图。',
                  'This small selection describes only these images.',
                )}
              </p>
            )}
            <PaletteView
              key={analysisKey}
              data={data}
              zh={zh}
              photos={picked}
              study={study}
              color={color}
              mix={mix}
            />
          </div>
          <div data-insight="composition">
            <Composition key={analysisKey} data={data} zh={zh} photos={picked} study={study} />
          </div>
          <div data-insight="history">
            <InsightHistory photos={picked} zh={zh} guest={guest} study={study} onSummary={track} />
          </div>
          <div data-insight="compare">
            <InsightCompare
              axes={data.axes}
              count={data.count}
              zh={zh}
              index={index}
              guest={guest}
              test={test}
              source={source}
              selectSource={compare}
            />
          </div>
          <div className="pi-bottom">
            <p>
              <LockKeyhole />
              {t(
                '报告在此浏览器内生成，个人照片和结果不会随账号同步。',
                'Reports stay in this browser. Personal photos and results are excluded from account sync.',
              )}
            </p>
            <button className="textBtn" onClick={library}>
              <Images />
              {t('回到个人图库', 'Back to my photos')}
            </button>
          </div>
        </div>
      ) : (
        <div className="pi-empty">
          <p>{t('这个范围没有照片。', 'No photos in this selection.')}</p>
          <button className="outline" onClick={() => setScope('all')}>
            {t('分析全部照片', 'Analyze all photos')}
          </button>
        </div>
      )}
      {file && <ExportPanel data={file} close={() => exportData(undefined)} />}
    </>
  )
}
