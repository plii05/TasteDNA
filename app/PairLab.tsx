'use client'
import { useState, type CSSProperties } from 'react'
import {
  BookmarkPlus,
  BookOpen,
  Check,
  ChevronDown,
  Contrast,
  GalleryHorizontal,
  Heart,
  Images,
  Palette,
  Pin,
  RefreshCw,
  Search,
  Shapes,
  Shuffle,
  X,
} from 'lucide-react'
import type { Art, Cat } from '../lib/engine'
import { category, desc, details, path, workTitle } from '../lib/gallery'
import {
  editPair,
  firstPair,
  pairPool,
  pairEvidence,
  type PairAction,
  type PairSet,
} from '../lib/pairLab'
import type { Tools } from './ui'
import './pairLab.css'

type Props = {
  tools: Tools
  anchor?: Art
  focus: Art[]
  positive: Art[]
  target: number[]
  hidden: string[]
  muted: string[]
  book: (ids: string[], title: string) => void
  save: (ids: string[], title: string, intro: string, asBook: boolean) => void
  find: () => void
}
const modes = [
  ['color', Palette, '同色呼应', 'Color echo'],
  ['mood', Shapes, '相似气质', 'Shared mood'],
  ['contrast', Contrast, '明暗对照', 'Light contrast'],
] as const
export default function PairLab(p: Props) {
  return <Workspace key={JSON.stringify([p.anchor?.id, p.hidden, p.muted])} {...p} />
}
function Workspace(p: Props) {
  const data = pairPool(p)
  const { tools, find, book, save } = p
  const { zh } = tools
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [history, setHistory] = useState<PairSet[]>(() => {
    const start = firstPair(data)
    return start ? [start] : []
  })
  const [open, show] = useState(false)
  const active = history.at(-1)
  if (!active)
    return (
      <section className="pl-empty">
        <p>
          {t(
            '没有可用的主图。请检查隐藏作品和屏蔽风格。',
            'No anchor available. Check your hidden works and muted styles.',
          )}
        </p>
        <button className="outline" onClick={find}>
          <Search />
          {t('去找图', 'Find a work')}
        </button>
      </section>
    )
  const { main, mode, ink, pieces, fixed } = active
  const works = [main, ...pieces]
  const ids = works.map((a) => a.id)
  const alternate = [...data.pool.keys()].filter((cat) => works.every((a) => a.cat !== cat))
  const canRotate = (a: Art) => !fixed.includes(a.id) && (data.pool.get(a.cat)?.length ?? 0) > 1
  const swatch = ink.toUpperCase()
  const lead = (zh && details[main.id]?.author) || main.credit
  const label = workTitle(main, zh)
  const heading = modes.find(([id]) => id === mode)![zh ? 2 : 3]
  const title = heading + ' · ' + (mode === 'color' ? swatch : label)
  const info =
    mode === 'color'
      ? t(
          '点主图色板重新搭配。下方色值取自各幅作品，显示最接近 ' + swatch + ' 的颜色。',
          'Choose an anchor color. Each pairing shows its closest swatch to ' + swatch + '.',
        )
      : mode === 'mood'
        ? t(
            '按色彩、明暗、繁复度等七项特征和风格标签搭配，标出共同标签或最接近的一项。',
            'Compare seven visual traits and style tags. Each work shows a shared tag or its closest trait.',
          )
        : t(
            '优先搭配明暗反差大的作品。数值表示比主图亮或暗多少，明暗指数范围为 0 到 100。',
            'Favor a change in light. Values compare each work with the anchor on a 100-point brightness scale.',
          )
  const apply = (action: PairAction) => {
    const next = editPair(data, active, action)
    if (active !== next) setHistory([...history.slice(-24), next])
  }
  const summary = t(
    '以「' + label + '」为主图，搭配' + pieces.map((a) => category(a.cat, true)).join('、') + '。',
    'Paired with ' +
      label +
      ' across ' +
      pieces.map((a) => category(a.cat, false)).join(', ') +
      '.',
  )
  const intro = summary + ' ' + (mode === 'color' ? t('取色 ', 'Accent ') + swatch : heading)
  const hasSaved = tools.saved.includes(main.id)
  const pinLabel = (a: Art) =>
    (fixed.includes(a.id) ? t('取消固定', 'Unpin') : t('固定', 'Pin')) + ' · ' + category(a.cat, zh)
  return (
    <section className="pl" style={{ '--pl-ink': ink } as CSSProperties}>
      <div className="pl-toolbar">
        <div className="pl-modes" role="group" aria-label={t('搭配方式', 'Pairing approach')}>
          {modes.map(([id, Icon, cn, en]) => (
            <button
              key={id}
              aria-pressed={id === mode}
              onClick={() => apply({ type: 'mode', mode: id })}
            >
              <Icon />
              {t(cn, en)}
            </button>
          ))}
        </div>
        <div className="pl-switches">
          {history.length > 1 && (
            <button className="textBtn" onClick={() => setHistory(history.slice(0, -1))}>
              {t('撤销', 'Undo')}
            </button>
          )}
          <button className="textBtn" aria-expanded={open} onClick={() => show(!open)}>
            <Images />
            {t('换主图', 'Change anchor')}
          </button>
          <button
            className="textBtn"
            onClick={() => apply({ type: 'rotate' })}
            disabled={!pieces.some(canRotate)}
          >
            <Shuffle />
            {t('换一组', 'New set')}
          </button>
        </div>
      </div>
      {open && (
        <div className="pl-picker">
          <div className="pl-caption">
            <strong>{t('从这里换一张主图', 'Choose an anchor')}</strong>
            <button className="textBtn" onClick={find}>
              <Search />
              {t('去找图', 'Find a work')}
            </button>
            <button
              className="pl-icon"
              aria-label={t('关闭主图选择', 'Close anchor chooser')}
              onClick={() => show(false)}
            >
              <X />
            </button>
          </div>
          {fixed.length > 0 && (
            <p>
              {t(
                '换主图会取消固定并重新搭配，可撤销。',
                'Changing the anchor releases all pins and starts a new set. You can undo this.',
              )}
            </p>
          )}
          <div className="pl-ribbon">
            {data.choices.map((a) => (
              <button
                key={a.id}
                aria-pressed={main.id === a.id}
                title={desc(a, zh)}
                onClick={() => {
                  apply({ type: 'main', id: a.id })
                  show(false)
                }}
              >
                <img src={path(a)} alt={desc(a, zh)} />
                <span>
                  {p.anchor?.id === a.id
                    ? t('带入作品', 'Original')
                    : p.focus.some((f) => f.id === a.id)
                      ? t('已选', 'Selected')
                      : p.positive.some((f) => f.id === a.id)
                        ? t('偏好', 'Liked')
                        : category(a.cat, zh)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="pl-guide" aria-live="polite">
        {info}
      </p>
      <div className="pl-stage">
        <div className="pl-main">
          <button
            className="pl-anchor"
            aria-label={t('查看主图', 'View anchor') + ' · ' + desc(main, zh)}
            onClick={() => tools.open(main, works)}
          >
            <img src={path(main)} alt={desc(main, zh)} />
          </button>
          <div className="pl-caption">
            <div>
              <h2 title={label}>{label}</h2>
              <p>
                {t('主图', 'Anchor')} · {lead}
              </p>
            </div>
            <button
              className="pl-icon"
              aria-pressed={hasSaved}
              aria-label={
                hasSaved ? t('取消收藏主图', 'Unsave anchor') : t('收藏主图', 'Save anchor')
              }
              onClick={() => tools.toggle(main)}
            >
              <Heart fill={hasSaved ? 'currentColor' : 'none'} />
            </button>
          </div>
          <div className="pl-chips" role="group" aria-label={t('主图取色', 'Sample the anchor')}>
            {main.palette.map((c, i) => (
              <button
                key={i}
                aria-pressed={mode === 'color' && c === ink}
                title={c.toUpperCase()}
                aria-label={t('按此色搭配 ', 'Pair with ') + c.toUpperCase()}
                onClick={() => apply({ type: 'ink', ink: c })}
              >
                <i style={{ background: c }}>{mode === 'color' && c === ink && <Check />}</i>
              </button>
            ))}
            <span>{mode === 'color' ? swatch : t('点色搭配', 'Pick a color')}</span>
          </div>
        </div>
        {pieces.length > 0 ? (
          <div className="pl-grid">
            {pieces.map((a) => {
              const locked = fixed.includes(a.id)
              const reason = pairEvidence(active, a, zh)
              const domain = category(a.cat, zh)
              const swap = t('换一张', 'Replace') + ' · ' + domain
              const choose = t('更换领域', 'Change field') + ' · ' + domain
              return (
                <article className="pl-piece" key={a.cat}>
                  <div className="pl-window">
                    <button
                      className="pl-photo"
                      title={desc(a, zh)}
                      onClick={() => tools.open(a, works)}
                    >
                      <img src={path(a)} alt={desc(a, zh)} />
                    </button>
                    <button
                      className="pl-icon pl-pin"
                      title={pinLabel(a)}
                      aria-pressed={locked}
                      aria-label={pinLabel(a)}
                      onClick={() => apply({ type: 'pin', cat: a.cat })}
                    >
                      <Pin fill={locked ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <div className="pl-meta">
                    <div>
                      {alternate.length > 0 ? (
                        <label title={choose} className="pl-field">
                          <select
                            aria-label={choose}
                            value={a.cat}
                            disabled={locked}
                            onChange={(e) =>
                              apply({ type: 'change', cat: a.cat, next: e.target.value as Cat })
                            }
                          >
                            {[a.cat, ...alternate].map((cat) => (
                              <option key={cat} value={cat}>
                                {category(cat, zh)}
                              </option>
                            ))}
                          </select>
                          <span aria-hidden="true">{domain}</span>
                          {!locked && <ChevronDown />}
                        </label>
                      ) : (
                        <strong>{domain}</strong>
                      )}
                      <span className="pl-reason" title={reason.detail}>
                        {reason.hex && <i style={{ background: reason.hex }} />}
                        {reason.copy}
                      </span>
                    </div>
                    <button
                      className="pl-icon"
                      title={swap}
                      aria-label={swap}
                      disabled={!canRotate(a)}
                      onClick={() => apply({ type: 'rotate', cat: a.cat })}
                    >
                      <RefreshCw />
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <div className="pl-empty">
            <p>
              {t(
                '其他领域暂时没有可见作品。可检查屏蔽设置，或把主图加入画册。',
                'No other fields available. Review your filters or use the anchor in a book.',
              )}
            </p>
          </div>
        )}
      </div>
      <div className="pl-footer">
        <div>
          <p>
            {pieces.length && alternate.length
              ? t(
                  '用图钉固定搭配，点领域名可换领域。',
                  'Pin a work to keep it. Use its field name to change fields.',
                )
              : pieces.length
                ? t('点图钉可以保留搭配。', 'Pin a work to keep it.')
                : t('只保留主图', 'Anchor only')}
          </p>
          {pieces.length > 0 && (
            <p>
              {data.target && t('排序会参考你的偏好。', 'Ranking considers your taste. ')}
              {t(
                '换图时轮流展示各领域排名前十的作品。',
                'Cycle through up to ten matches per field.',
              )}
            </p>
          )}
        </div>
        <div className="actions">
          <button className="textBtn" onClick={find}>
            <Search />
            {t('去找图', 'Find a work')}
          </button>
          {tools.immerse && (
            <button className="textBtn" onClick={() => tools.immerse?.(works, main, title)}>
              <GalleryHorizontal />
              {t('沉浸看展', 'View set')}
            </button>
          )}
          <button
            className="outline"
            onClick={() => save(ids, title, pieces.length ? intro : label, false)}
          >
            <BookmarkPlus />
            {t('保存灵感板', 'Save board')}
          </button>
          <button className="primary" onClick={() => book(ids, title)}>
            <BookOpen />
            {t('制作主题画册', 'Make a book')}
          </button>
        </div>
      </div>
    </section>
  )
}
