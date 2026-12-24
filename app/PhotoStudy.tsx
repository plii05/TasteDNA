'use client'

import { useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Check,
  Copy,
  Heart,
  Layers,
  Pencil,
  Plus,
  ScanEye,
  SwatchBook,
  GalleryHorizontalEnd,
  Columns2,
} from 'lucide-react'
import { photoName } from '../lib/photoShelf'
import type { PersonalPhoto } from '../lib/photoTypes'
import type { CollectionIndex } from '../lib/folio'
import { byId, desc, path, workTitle } from '../lib/gallery'
import { galleryMatches, nearbyPhotos, photoTraits, tagKeys, tagLabel } from '../lib/photoStyle'
import catalogue from '../lib/reference-index.json'
import { traits, type Mode, type Visual } from '../lib/reference'
import { Dialog } from './ui'
import './photoStudy.css'

type Props = {
  photo: PersonalPhoto
  photos: PersonalPhoto[]
  zh: boolean
  index: CollectionIndex
  chosen: boolean
  choose: () => void
  close: () => void
  view: (id: string) => void
  save: (patch: Partial<Pick<PersonalPhoto, 'label' | 'album' | 'favorite'>>) => Promise<boolean>
  advisor?: () => void
  mix: () => void
  color: (hex: string) => void
  guest?: boolean
}
type Page = 'study' | 'personal' | 'gallery'
type Plate = { id: string; src: string; title: string; caption: string; visual: Visual }
const gallery: Record<string, Visual> = catalogue
const library = Object.values(gallery)
const words = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const pct = (v: number) => Math.round(v * 100)
function asPlate(p: PersonalPhoto, zh: boolean): Plate {
  const sampleId = p.id.startsWith('local-sample-') ? p.id.slice('local-sample-'.length) : ''
  const sample = Object.hasOwn(byId, sampleId) ? byId[sampleId] : undefined
  return {
    id: p.id,
    src: p.src,
    title: p.label || (sample ? workTitle(sample, zh) : photoName(p, zh)),
    caption: [p.album, p.w + ' × ' + p.h, sample?.credit].filter(Boolean).join(' · '),
    visual: p.visual,
  }
}
function picture(id: string, zh: boolean): Plate {
  const a = byId[id]
  return { id, src: path(a), title: workTitle(a, zh), caption: a.credit, visual: gallery[id] }
}

function Palette({ visual, zh, color }: { visual: Visual; zh: boolean; color: Props['color'] }) {
  const t = words(zh)
  const [swatch, pick] = useState(0),
    [copy, status] = useState<'copied' | 'manual'>()
  const active = visual.palette[swatch]
  return (
    <div className="ps20-palette">
      <h3>{t('画面配色', 'Color palette')}</h3>
      <div className="ps20-swatches">
        {visual.palette.map(({ hex, weight }, i) => (
          <button
            key={i}
            aria-pressed={swatch === i}
            aria-label={hex.toUpperCase() + ' · ' + pct(weight) + '%'}
            onClick={() => {
              pick(i)
              status(undefined)
            }}
          >
            <span style={{ backgroundColor: hex }} />
            <small>{weight < 0.005 ? '<1' : pct(weight)}%</small>
          </button>
        ))}
      </div>
      <div className="ps20-color-ops">
        <button
          className="textBtn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(active.hex.toUpperCase())
              status('copied')
            } catch {
              status('manual')
            }
          }}
          title={t('复制色值', 'Copy color')}
        >
          {copy === 'copied' ? <Check /> : <Copy />}
          <span>{active.hex.toUpperCase()}</span>
        </button>
        <button className="textBtn" onClick={() => color(active.hex)}>
          <SwatchBook />
          {t('用此色找图', 'Find this color')}
        </button>
      </div>
      <span className="ps20-note" role="status">
        {copy === 'manual'
          ? t('请选中色值手动复制。', 'Select the color code to copy it.')
          : copy === 'copied'
            ? t('已复制色值', 'Color copied')
            : ''}
      </span>
    </div>
  )
}
function Axes({ a, b, zh }: { a: PersonalPhoto; b?: Plate; zh: boolean }) {
  const t = words(zh)
  const axes = [
    [
      t('柔和', 'Muted'),
      t('浓郁', 'Vivid'),
      t('饱和度', 'Saturation'),
      t('颜色越接近灰色，饱和度越低。', 'Colors close to gray have lower saturation.'),
    ],
    [
      t('冷色', 'Cool'),
      t('暖色', 'Warm'),
      t('冷暖', 'Warmth'),
      t(
        '红色分量比蓝色分量越多，画面越偏暖。',
        'A higher share of red than blue shifts the image toward warm tones.',
      ),
    ],
    [
      t('暗调', 'Dark'),
      t('明亮', 'Bright'),
      t('亮度', 'Brightness'),
      t(
        '亮度取决于整张图的平均明暗。',
        'Brightness measures the average light level across the frame.',
      ),
    ],
    [
      t('简洁', 'Simple'),
      t('繁复', 'Detailed'),
      t('细节', 'Detail'),
      t(
        '相邻像素的亮度起伏越大，边缘和纹理越明显。',
        'Larger shifts in light between nearby pixels suggest stronger edges and texture.',
      ),
    ],
    [
      t('自由', 'Freeform'),
      t('对称', 'Symmetric'),
      t('对称度', 'Symmetry'),
      t(
        '画面左右镜像位置的亮度越接近，对称度越高。',
        'Similar light levels at mirrored positions on the left and right give a higher score.',
      ),
    ],
  ]
  const one = photoTraits(a).map(pct),
    two = b ? traits(b.visual, library).map(pct) : undefined
  const [selected, set] = useState<number>()
  const focus =
    selected ??
    one.reduce((best, v, i) => {
      const gap = (i: number, n: number) => Math.abs(n - (two?.[i] ?? 50))
      return gap(i, v) > gap(best, one[best]) ? i : best
    }, 0)
  return (
    <div className="ps20-axes">
      <div className="ps20-row">
        <h3>{t('画面特征', 'Visual traits')}</h3>
        <div className="ps20-key">
          {two ? (
            <>
              <b>A</b>
              <b>B</b>
            </>
          ) : (
            t('百分位', 'Percentile')
          )}
        </div>
      </div>
      {axes.map(([from, to, name], i) => (
        <button
          key={i}
          aria-pressed={i === focus}
          onClick={() => set(i)}
          aria-label={name + ' · ' + (two ? 'A ' + one[i] + ' · B ' + two[i] : one[i])}
        >
          <span>{from}</span>
          <span className="ps20-track">
            <i style={{ left: one[i] + '%' }} />
            {two && <i style={{ left: two[i] + '%' }} />}
          </span>
          <span>{to}</span>
          <strong>{one[i]}</strong>
          {two && <strong>{two[i]}</strong>}
        </button>
      ))}
      <p className="ps20-note" aria-live="polite">
        <b>{axes[focus][2]}</b>
        {' · '}
        {axes[focus][3]}
      </p>
      <p className="ps20-note">
        {t(
          '以 ' + library.length + ' 件馆藏为参照，数值越高越靠近右侧描述。',
          'Values are percentiles across ' +
            library.length +
            ' works. Higher values lean toward the right label.',
        )}
      </p>
    </div>
  )
}
function Stage({ a, b, zh, view }: { a: Plate; b?: Plate; zh: boolean; view?: () => void }) {
  const t = words(zh)
  const [overlay, toggle] = useState(false)
  const [split, slide] = useState(50)
  const plates = b ? [a, b] : [a]
  return (
    <div className="ps20-view">
      <div className={'ps20-stage' + (b ? (overlay ? ' ps20-stack' : ' ps20-pair') : '')}>
        {plates.map((p, i) => (
          <div
            key={p.id}
            className="ps20-image"
            style={
              overlay && b && i === 1 ? { clipPath: 'inset(0 0 0 ' + split + '%)' } : undefined
            }
          >
            <img src={p.src} alt={p.title} draggable={false} />
            {b && <b>{i === 0 ? 'A' : 'B'}</b>}
          </div>
        ))}
        {overlay && b && (
          <>
            <i style={{ left: split + '%' }} />
            <input
              type="range"
              min={0}
              max={100}
              value={split}
              aria-label={t('移动对比线', 'Move comparison divider')}
              onChange={(e) => slide(+e.target.value)}
            />
          </>
        )}
      </div>
      <div className="ps20-legends">
        {plates.map((p, i) => (
          <div key={p.id}>
            <div className="ps20-inks">
              {p.visual.palette.map((color, j) => (
                <span key={j} style={{ background: color.hex, flex: color.weight }} />
              ))}
            </div>
            <strong>
              {b ? (i ? 'B · ' : 'A · ') : ''}
              {p.title}
            </strong>
            <span>{p.caption}</span>
          </div>
        ))}
      </div>
      {b && (
        <div className="ps20-compare-ops">
          <button className="textBtn" aria-pressed={overlay} onClick={() => toggle(!overlay)}>
            {overlay ? <Columns2 /> : <GalleryHorizontalEnd />}
            {overlay ? t('并排查看', 'Side by side') : t('滑动对比', 'Wipe comparison')}
          </button>
          {view && (
            <button className="textBtn" onClick={view}>
              {t('查看 B 图详情', 'Study photo B')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function StudyPair({ photo, id, zh }: { photo: PersonalPhoto; id: string; zh: boolean }) {
  const a = asPlate(photo, zh),
    b = picture(id, zh)
  if (!photo.id.startsWith('local-sample-')) a.title = zh ? '本次照片' : 'Current photo'
  else if (photo.src.startsWith('data:')) a.title += zh ? ' · 裁剪试作' : ' · Crop study'
  return (
    <div className="av-compare">
      <Stage a={a} b={b} zh={zh} />
      <Axes a={photo} b={b} zh={zh} />
    </div>
  )
}

export default function PhotoStudy({
  photo,
  photos,
  zh,
  index,
  chosen,
  choose,
  close,
  view,
  save,
  advisor,
  mix,
  color,
  guest,
}: Props) {
  const t = words(zh)
  const [page, switchTo] = useState<Page>('study'),
    [compare, select] = useState(''),
    [mode, prioritize] = useState<Mode>('balanced')
  const [edit, editing] = useState(false),
    [name, title] = useState(photo.label),
    [album, group] = useState(photo.album),
    [busy, wait] = useState(false),
    [message, say] = useState('')
  const albums = Array.from(new Set(photos.map((item) => item.album).filter(Boolean)))
  const listing = useMemo(() => {
    if (page === 'gallery')
      return galleryMatches(photo, index.visible, mode)
        .slice(0, 12)
        .map((id) => picture(id, zh))
    if (page === 'personal')
      return nearbyPhotos(photo, photos)
        .slice(0, 12)
        .map((p) => asPlate(p, zh))
    return []
  }, [photo, photos, page, mode, zh, index.visible])
  const first = asPlate(photo, zh)
  const second = listing.find((p) => p.id === compare) ?? listing[0]
  const dialog = t('照片详情', 'Photo details')
  const tabs = [
    ['study', t('配色与风格', 'Style')],
    ['personal', t('相似照片', 'Similar photos')],
    ['gallery', t('馆藏匹配', 'Gallery')],
  ] as const
  const modes = [
    ['balanced', t('综合', 'Overall')],
    ['color', t('配色', 'Color')],
    ['layout', t('构图', 'Layout')],
  ] as const
  const panel = useRef<HTMLDivElement>(null)
  const tags = tagKeys(photo)
  async function commit(patch: Parameters<Props['save']>[0]) {
    wait(true)
    say('')
    try {
      if (await save(patch)) {
        if ('label' in patch) editing(false)
        say(
          guest
            ? t('已更新示例，离开后不保存。', 'Sample updated for this session.')
            : t('已在本机保存', 'Saved on this device'),
        )
      } else say(t('保存失败，请重试。', 'Could not save. Try again.'))
    } catch {
      say(t('保存失败，请重试。', 'Could not save. Try again.'))
    } finally {
      wait(false)
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    if (
      [name, album].some((value) => /[\u0000-\u001f\u007f\u2028\u2029\ud800-\udfff]/u.test(value))
    )
      return say(t('请移除不支持的字符。', 'Remove unsupported characters.'))
    void commit({ label: name.trim(), album: album.trim() })
  }
  function cancel() {
    title(photo.label)
    group(photo.album)
    editing(false)
    say('')
  }
  function backToPicture() {
    const popup = panel.current?.closest('dialog')
    if (popup && popup.scrollTop > 0) popup.scrollTop = 0
  }
  return (
    <Dialog name="ps20-dialog" title={dialog} close={close}>
      <div className="ps20-head" ref={panel}>
        <h2>{dialog}</h2>
        <button
          className="textBtn"
          onClick={() => {
            if (edit) cancel()
            else {
              editing(true)
              say('')
            }
          }}
          disabled={busy}
        >
          <Pencil />
          {edit ? t('取消编辑', 'Cancel') : t('编辑信息', 'Edit info')}
        </button>
        <button
          className="round ps20-fave"
          aria-pressed={photo.favorite}
          disabled={busy}
          aria-label={
            photo.favorite ? t('取消收藏', 'Remove favorite') : t('收藏照片', 'Favorite photo')
          }
          onClick={() => commit({ favorite: !photo.favorite })}
        >
          <Heart fill={photo.favorite ? 'currentColor' : 'none'} />
        </button>
      </div>
      {edit && (
        <form className="ps20-edit" onSubmit={submit}>
          <label>
            {t('照片名称', 'Photo name')}
            <input
              maxLength={36}
              disabled={busy}
              value={name}
              onChange={(e) => title(e.target.value)}
              placeholder={t('可留空', 'Optional')}
            />
          </label>
          <label>
            {t('相册', 'Album')}
            <input
              maxLength={20}
              list="ps20-albums"
              disabled={busy}
              value={album}
              onChange={(e) => group(e.target.value)}
              placeholder={t('新建或选择相册', 'New or existing album')}
            />
          </label>
          <datalist id="ps20-albums">
            {albums.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          <button type="submit" className="primary" disabled={busy}>
            <Check />
            {guest ? t('应用', 'Apply') : t('保存信息', 'Save info')}
          </button>
        </form>
      )}
      <div className="ps20-message" role="status">
        {message}
      </div>
      <div className="ps20-main">
        <Stage
          a={first}
          b={second}
          zh={zh}
          view={second && page === 'personal' ? () => view(second.id) : undefined}
        />
        <div className="ps20-report">
          <div className="ps20-tabs">
            {tabs.map(([key, label]) => (
              <button
                key={key}
                aria-pressed={key === page}
                onClick={() => {
                  switchTo(key)
                  select('')
                  backToPicture()
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {page === 'study' ? (
            <>
              <div className="ps20-tags">
                {tags.map((key) => (
                  <span key={key}>{tagLabel(key, zh)}</span>
                ))}
              </div>
              <details className="ps20-guide">
                <summary>{t('标签是怎么来的？', 'How are tags assigned?')}</summary>
                <p className="ps20-note">
                  {t(
                    '先对比图库，取各项特征的最高或最低四分之一作为标签。近黑白按平均饱和度不超过 4.5% 判断，冷暖还需红蓝分量差异足够明显。没有突出特征时显示「均衡」。',
                    'Tags flag traits in the upper or lower quarter of the gallery. Monochrome means average saturation at or below 4.5%. Warm and cool also need a clear red or blue cast. Balanced marks photos without a standout trait.',
                  )}
                </p>
              </details>
              <Palette visual={photo.visual} zh={zh} color={color} />
            </>
          ) : (
            <>
              {page === 'gallery' && (
                <div className="ps20-modes">
                  {modes.map(([key, label]) => (
                    <button
                      key={key}
                      aria-pressed={key === mode}
                      onClick={() => {
                        prioritize(key)
                        select('')
                        backToPicture()
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {listing.length ? (
                <>
                  <p className="ps20-note">
                    {page === 'gallery'
                      ? t(
                          '按视觉相似度排列，点图切换对照。',
                          'Closest visual matches first. Choose a work to compare.',
                        )
                      : t(
                          '按色彩、构图和画幅接近程度排列。',
                          'Sorted by color, composition and proportions.',
                        )}
                  </p>
                  <div className="ps20-strip">
                    {listing.map((p, i) => (
                      <button
                        key={p.id}
                        aria-pressed={second?.id === p.id}
                        aria-label={
                          t('对比 ', 'Compare ') +
                          (i + 1) +
                          ' · ' +
                          (page === 'gallery' ? desc(byId[p.id], zh) : p.title)
                        }
                        onClick={() => {
                          select(p.id)
                          backToPicture()
                        }}
                      >
                        <img src={p.src} alt="" loading="lazy" />
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <p className="ps20-note">
                  {page === 'gallery'
                    ? t(
                        '没有符合当前筛选条件的馆藏。',
                        'No gallery works match the active filters.',
                      )
                    : t(
                        '再导入一张照片，就可以并排比较。',
                        'Import another photo to compare the pair.',
                      )}
                </p>
              )}
            </>
          )}
          <Axes key={page} a={photo} b={second} zh={zh} />
        </div>
      </div>
      <div className="ps20-actions">
        <button className="textBtn" onClick={close}>
          {t('继续选图', 'Keep choosing')}
        </button>
        <button className="outline" aria-pressed={chosen} onClick={choose}>
          {chosen ? <Check /> : <Plus />}
          {chosen ? t('移出选图', 'Deselect') : t('加入选图', 'Select')}
        </button>
        {advisor && (
          <button className="outline" onClick={advisor}>
            <ScanEye />
            {t('点评这张', 'Critique photo')}
          </button>
        )}
        <button className="primary" onClick={mix}>
          <Layers />
          {t('混合策展', 'Mix works')}
        </button>
      </div>
    </Dialog>
  )
}
