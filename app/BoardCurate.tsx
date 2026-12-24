'use client'
import { useMemo, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Plus, RefreshCw, Undo2, X } from 'lucide-react'
import { arrange, suggest, type Direction, type Sequence, type Suggestion } from '../lib/curate'
import type { Art } from '../lib/engine'
import { category, desc, label, path } from '../lib/gallery'
import { Dialog } from './ui'
import './boardCurate.css'

type Props = {
  photos: Art[]
  projectOnly?: boolean
  zh: boolean
  title: string
  hidden: string[]
  muted: string[]
  apply: (ids: string[]) => void
  close: () => void
}
type Draft = { sequence: Sequence; picks: Art[] }
const original: Draft = { sequence: 'original', picks: [] }
const pageSize = 6
const batchSize = 4

export default function BoardCurate({
  photos,
  zh,
  title,
  hidden,
  muted,
  apply,
  close,
  projectOnly,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [direction, setDirection] = useState<Direction>('echo')
  const [batch, setBatch] = useState(0)
  const [page, setPage] = useState<number | Art>(0)
  const [drafts, setDrafts] = useState<Draft[]>([original])
  const { sequence, picks } = drafts.at(-1)!
  const preview = useMemo(() => arrange([...photos, ...picks], sequence), [photos, picks, sequence])
  const changed = picks.length > 0 || preview.some((art, i) => art.id !== photos[i].id)
  const pageCount = Math.ceil(preview.length / pageSize)
  const index =
    typeof page === 'number'
      ? Math.min(page, pageCount - 1)
      : Math.floor(preview.indexOf(page) / pageSize)
  const suggestions = useMemo(
    () => suggest(photos, hidden, muted, direction),
    [photos, hidden, muted, direction],
  )
  const batchCount = Math.ceil(suggestions.length / batchSize)
  const choices: [Sequence, string][] = [
    ['original', t('原顺序', 'Original')],
    ['colors', t('相邻色', 'Similar colors')],
    ['light', t('由暗到亮', 'Dark to light')],
    ['alternate', t('领域交错', 'Alternate categories')],
  ]
  const nextBatch = t('换一批', 'More picks')
  const heading = t('整理与补图', 'Curate board')
  const axis = zh
    ? ['饱和度', '冷暖', '明暗', '细节密度', '对称度', '年代感', '工业感', '动感']
    : [
        'saturation',
        'warmth',
        'brightness',
        'detail',
        'symmetry',
        'era',
        'industrial feel',
        'energy',
      ]
  function reason({ art, anchor, tag, axis: i }: Suggestion) {
    const n = '#' + (preview.indexOf(anchor) + 1)
    if (tag) return t('呼应 ' + n + ' · ' + label(tag, true), label(tag, false) + ' like ' + n)
    if (Math.abs(art.v[i] - anchor.v[i]) <= 0.1)
      return t('与 ' + n + ' ' + axis[i] + '接近', 'Similar ' + axis[i] + ' to ' + n)
    return t('最接近 ' + n, 'Closest to ' + n)
  }
  function chooseDirection(next: Direction) {
    setDirection(next)
    setBatch(0)
  }
  function stage(next: Draft, reveal?: Art) {
    setDrafts([...drafts, next])
    setPage(reveal ?? (sequence !== next.sequence || next === original ? 0 : index))
  }
  function toggle(art: Art) {
    if (picks.includes(art)) stage({ sequence, picks: picks.filter((a) => a.id !== art.id) })
    else stage({ sequence, picks: [...picks, art] }, art)
  }
  return (
    <Dialog title={heading} name="bc-dialog" close={close}>
      <div className="bc-title">
        <h2>{heading}</h2>
        <span>{title}</span>
      </div>
      <div className="bc-body">
        <div className="bc-line">
          <h3 aria-live="polite">
            {t('顺序预览', 'Preview')}{' '}
            <small>
              {photos.length}
              {picks.length ? ' + ' + picks.length : ''}
            </small>
          </h3>
          {pageCount > 1 && (
            <div className="bc-pages">
              <button
                aria-label={t('上一页', 'Previous page')}
                disabled={!index}
                onClick={() => setPage(index - 1)}
              >
                <ChevronLeft />
              </button>
              <select
                value={index}
                aria-label={t('预览页码', 'Preview page')}
                onChange={(e) => setPage(Number(e.target.value))}
              >
                {Array.from({ length: pageCount }, (_, i) => (
                  <option key={i} value={i}>
                    {i + 1} / {pageCount}
                  </option>
                ))}
              </select>
              <button
                aria-label={t('下一页', 'Next page')}
                disabled={index === pageCount - 1}
                onClick={() => setPage(index + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          )}
        </div>
        <div className="bc-buttons" role="group" aria-label={t('图片顺序', 'Photo sequence')}>
          {choices.map(([mode, text]) => (
            <button
              key={mode}
              aria-pressed={mode === sequence}
              disabled={mode !== 'original' && preview.length < 2}
              onClick={() => {
                if (mode !== sequence) stage({ sequence: mode, picks })
              }}
            >
              {text}
            </button>
          ))}
        </div>
        <div className="bc-roll">
          {preview.slice(index * pageSize, (index + 1) * pageSize).map((art, i) => {
            const n = index * pageSize + i + 1
            const pending = picks.includes(art)
            return (
              <div key={art.id} className={pending ? 'bc-new' : ''}>
                <img src={path(art)} alt={desc(art, zh)} />
                <span>#{n}</span>
                {pending && (
                  <button
                    aria-label={t('取消补入 #', 'Remove pick #') + n}
                    onClick={() => toggle(art)}
                  >
                    <X />
                  </button>
                )}
              </div>
            )
          })}
        </div>
        <div className="bc-line bc-direction">
          <div className="bc-buttons" role="group" aria-label={t('补图方式', 'Suggestion type')}>
            <button aria-pressed={direction === 'echo'} onClick={() => chooseDirection('echo')}>
              {t('延续风格', 'Similar style')}
            </button>
            <button aria-pressed={direction === 'across'} onClick={() => chooseDirection('across')}>
              {t('跨领域', 'Across categories')}
            </button>
          </div>
          {batchCount > 1 && (
            <button className="bc-more" onClick={() => setBatch((batch + 1) % batchCount)}>
              <RefreshCw />
              {nextBatch}
            </button>
          )}
        </div>
        {suggestions.length ? (
          <>
            <p className="bc-note">
              {direction === 'echo'
                ? t(
                    '按原图的配色和风格推荐，点选要补入的图片。',
                    'Select photos that echo your original colors and style.',
                  )
                : t(
                    '跨领域寻找相似画面，优先推荐板上还没有的领域。',
                    'Match photos across categories, starting with categories missing from the board.',
                  )}
            </p>
            <div className="bc-options">
              {suggestions.slice(batch * batchSize, (batch + 1) * batchSize).map((suggestion) => {
                const { art } = suggestion
                const selected = picks.includes(art)
                return (
                  <button
                    key={art.id}
                    aria-label={desc(art, zh) + ' · ' + reason(suggestion) + ' · ' + art.id}
                    aria-pressed={selected}
                    onClick={() => toggle(art)}
                  >
                    <span className="bc-photo">
                      <img alt="" src={path(art)} />
                      <i>{selected ? <Check /> : <Plus />}</i>
                    </span>
                    <strong>{category(art.cat, zh)}</strong>
                    <small>{reason(suggestion)}</small>
                  </button>
                )
              })}
            </div>
          </>
        ) : (
          <p className="bc-note">
            {t(
              '没有更多符合条件的作品。隐藏的图片和风格已排除。',
              'No more matches. Hidden photos and styles are excluded.',
            )}
          </p>
        )}
      </div>
      <div className="bc-line bc-footer">
        <div className="bc-undo">
          <button
            disabled={drafts.length < 2}
            onClick={() => {
              setDrafts(drafts.slice(0, -1))
              setPage(0)
            }}
          >
            <Undo2 />
            {t('撤销', 'Undo')}
          </button>
          <button
            disabled={!picks.length && sequence === 'original'}
            onClick={() => stage(original)}
          >
            {t('重置', 'Reset')}
          </button>
        </div>
        <div className="mb-actions">
          <button className="mb-pill" onClick={close}>
            {t('取消', 'Cancel')}
          </button>
          <button
            className="mb-pill mb-solid"
            disabled={!changed}
            title={
              picks.length
                ? projectOnly
                  ? t(
                      '仅用于项目，补图不影响个人偏好',
                      'Project only. Added photos won’t affect your preferences.',
                    )
                  : t('新增图片会计入个人偏好', 'Added photos will count towards your preferences')
                : undefined
            }
            onClick={() => apply(preview.map((a) => a.id))}
          >
            {!changed && sequence !== 'original'
              ? t('已是此顺序', 'Already sorted')
              : t('应用更改', 'Apply')}
            {picks.length > 0 && ' · +' + picks.length}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
