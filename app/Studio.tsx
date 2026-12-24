'use client'

import { useState, useMemo, useRef } from 'react'
import {
  BookmarkPlus,
  Check,
  Columns2,
  Download,
  Lock,
  Pin,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Undo2,
  Unlock,
} from 'lucide-react'
import type { Art, Cat } from '../lib/engine'
import { all, axes, byId, categories, category, desc, path } from '../lib/gallery'
import { cleanBoardText } from '../lib/boards'
import { boardColors } from '../lib/poster'
import {
  compareRecipes,
  creativeBrief,
  eligible,
  fill,
  fromBoard,
  ideas,
  looks,
  nextRecent,
  restoreRecipe,
  seedRecipe,
  titleFor,
  type Recipe,
} from '../lib/recipes'
import { Dialog, Palette } from './ui'
import './studio.css'

type Props = {
  zh: boolean
  target?: number[]
  hidden: string[]
  muted: string[]
  start: { ids: string[]; recipe?: Recipe }
  open: (a: Art) => void
  save: (name: string, recipe: Recipe) => void
}

function Snapshot({ r, heading, zh }: { r: Recipe; heading: string; zh: boolean }) {
  return (
    <div className="st-shot">
      <h3>
        {heading} <small>{titleFor(r, zh)}</small>
      </h3>
      <div>
        {r.ids.map((id) => (
          <img key={id} src={path(byId[id])} alt={desc(byId[id], zh)} />
        ))}
      </div>
      <div className="st-strip">
        {boardColors(r.ids.map((id) => byId[id])).map((color) => (
          <i key={color} style={{ background: color }} title={color} />
        ))}
      </div>
      <p>
        {r.cat ? category(r.cat, zh) : zh ? '所有领域' : 'All categories'} ·{' '}
        {zh ? '多样性 ' : 'Variety '}
        {r.diversity}%
      </p>
    </div>
  )
}

function Range({
  value,
  labels,
  name,
  update,
  commit,
}: {
  value: number
  labels: string[]
  name: string
  update: (v: number) => void
  commit: () => void
}) {
  return (
    <label className="st-control">
      <span>{labels[0]}</span>
      <input
        type="range"
        min="0"
        max="100"
        aria-label={name}
        value={value}
        onChange={(e) => update(e.target.valueAsNumber)}
        onBlur={commit}
        onPointerUp={commit}
        onKeyUp={commit}
      />
      <span>{labels[1]}</span>
      <output>{value}</output>
    </label>
  )
}

export default function Studio({ zh, target, hidden, muted, start, open, save }: Props) {
  const t = (a: string, b: string) => (zh ? a : b)
  const pool = useMemo(() => eligible(all, hidden, muted), [hidden, muted])
  const [origin] = useState(() =>
    start.recipe
      ? restoreRecipe(start.recipe, pool)
      : start.ids.length
        ? fromBoard(start.ids, pool)
        : fill(seedRecipe(target), pool),
  )
  const [current, show] = useState(origin)
  const [past, keep] = useState<Recipe[]>([])
  const [base, setBase] = useState(origin)
  const [name, rename] = useState('')
  const [panel, pop] = useState<null | 'save' | 'compare'>(null)
  const [feedback, tell] = useState(
    (start.recipe?.ids ?? start.ids).some((id) => !pool.some((a) => a.id === id))
      ? t('已跳过当前隐藏的图片和风格。', 'Skipped hidden photos and styles.')
      : '',
  )
  const [recent, remember] = useState<string[]>([])
  const sliding = useRef(false)
  const live = useRef<HTMLElement>(null)
  // A detail dialog can hide an image mid-session. Reconcile all views before acting.
  const r = restoreRecipe(current, pool)
  const ref = restoreRecipe(base, pool)
  const images = r.ids.map((id) => byId[id])
  const colors = boardColors(images)
  const labels = axes(zh)
  const comparison = compareRecipes(ref, r)
  const activeLook = looks.find((l) => l.values.every((v, i) => r.axes[i] === v))
  const title = titleFor(r, zh)
  const canSwap = pool.some((a) => (!r.cat || a.cat === r.cat) && !r.ids.includes(a.id))
  const hasOpen = r.ids.length > r.pinned.length
  function change(next: Recipe, drag = false, history: string[] = []) {
    if (!drag || !sliding.current) keep((old) => [...old.slice(-29), r])
    sliding.current = drag
    show(next)
    remember(history)
    tell('')
  }
  function adjust(p: Partial<Recipe>, drag = false) {
    change(fill({ ...r, ...p }, pool), drag)
  }
  function commit() {
    sliding.current = false
  }
  function swap(id?: string) {
    const history = nextRecent(recent, r.ids)
    change(fill(r, pool, history, id), false, history)
  }
  function reset() {
    change(restoreRecipe(origin, pool))
  }
  const pin = (id: string) =>
    change(
      { ...r, pinned: r.pinned.includes(id) ? r.pinned.filter((i) => i !== id) : [...r.pinned, id] },
      false,
      recent,
    )
  function download() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob(['\ufeff' + creativeBrief(r, zh)], { type: 'text/markdown;charset=utf-8' }),
    )
    a.download = 'TasteDNA-brief.md'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2500)
  }
  const choiceTitle = t('对比方案', 'Compare looks')
  const saveTitle = t('存为灵感板', 'Save as board')
  const rangeProps = (i: number) => ({
    name: labels[i].join(' / '),
    value: r.axes[i],
    labels: labels[i],
    commit,
    update: (n: number) => adjust({ axes: r.axes.map((x, j) => (j === i ? n : x)) }, true),
  })
  const currentName = cleanBoardText(name).trim()
  return (
    <main className="wrap inner studio">
      <div className="between st-head">
        <div>
          <h1>{t('风格实验室', 'Style studio')}</h1>
          <p>
            {t(
              '调节画面，锁住喜欢的照片，再比较两种搭配。',
              'Tune the look, lock your favorites and compare two edits.',
            )}
          </p>
        </div>
        <div className="actions">
          <button
            className="outline"
            disabled={!ref.ids.length || !images.length}
            onClick={() => pop('compare')}
          >
            <Columns2 />
            {choiceTitle}
          </button>
          <button
            className="primary"
            disabled={!images.length}
            onClick={() => {
              rename(title)
              pop('save')
            }}
          >
            <BookmarkPlus />
            {saveTitle}
          </button>
        </div>
      </div>
      <div className="st-layout">
        <section className="st-controls">
          <div className="between">
            <h2>{t('调整风格', 'Adjust')}</h2>
            {images.length > 0 && (
              <button
                className="st-mini"
                aria-label={t('回到搭配预览', 'Return to preview')}
                onClick={() => live.current?.scrollIntoView({ block: 'start' })}
              >
                {images.map((a) => (
                  <img key={a.id} src={path(a)} alt="" />
                ))}
              </button>
            )}
            <div className="actions">
              <button
                className="textBtn"
                disabled={!past.length}
                onClick={() => {
                  commit()
                  show(past.at(-1)!)
                  keep(past.slice(0, -1))
                  remember([])
                  tell('')
                }}
              >
                <Undo2 />
                {t('撤销', 'Undo')}
              </button>
              <button className="textBtn" onClick={reset}>
                <RotateCcw />
                {t('重置', 'Reset')}
              </button>
            </div>
          </div>
          <div className="st-looks">
            {target && (
              <button
                aria-pressed={r.axes.every((x, i) => x === Math.round(100 * target[i]))}
                onClick={() => adjust({ axes: seedRecipe(target).axes })}
              >
                {t('我的 DNA', 'My DNA')}
              </button>
            )}
            {looks.map((l) => (
              <button
                key={l.en}
                aria-pressed={l === activeLook}
                onClick={() => adjust({ axes: l.values })}
              >
                {t(l.zh, l.en)}
              </button>
            ))}
          </div>
          <div className="st-values">
            {labels.map((_, i) => (
              <Range key={i} {...rangeProps(i)} />
            ))}
          </div>
          <div className="st-variety">
            <Range
              value={r.diversity}
              labels={[t('统一', 'Cohesive'), t('多样', 'Varied')]}
              name={t('多样性', 'Variety')}
              update={(v) => adjust({ diversity: v }, true)}
              commit={commit}
            />
          </div>
          <p>
            {t(
              '只调整预览。保存后，板上的作品会参与个人画像计算。',
              'Adjustments are a preview. Saving adds the board’s photos to your profile.',
            )}
          </p>
        </section>
        <section className="st-live" ref={live}>
          <div className="between st-line">
            <div className="select">
              <select
                aria-label={t('实验领域', 'Studio category')}
                value={r.cat}
                onChange={(e) => adjust({ cat: e.target.value as Cat | '' })}
              >
                <option value="">{t('所有领域', 'All categories')}</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {category(c, zh)}
                  </option>
                ))}
              </select>
            </div>
            <div className="actions">
              {r.pinned.length > 0 && (
                <button className="textBtn" onClick={() => change({ ...r, pinned: [] })}>
                  <Unlock />
                  {t('全部解锁', 'Unlock all')} · {r.pinned.length}
                </button>
              )}
              <button className="textBtn" disabled={!canSwap || !hasOpen} onClick={() => swap()}>
                <Shuffle />
                {t('换一组', 'Shuffle')}
              </button>
            </div>
          </div>
          {images.length ? (
            <div className="st-pics">
              {images.map((art, i) => {
                const locked = r.pinned.includes(art.id)
                const lockText = (locked ? t('解锁', 'Unlock') : t('锁定', 'Lock')) + ' ' + (i + 1)
                return (
                  <div className="st-pic" key={i}>
                    <button className="st-main" onClick={() => open(art)}>
                      <img draggable={false} src={path(art)} alt={desc(art, zh)} />
                    </button>
                    <button
                      className="st-lock"
                      aria-pressed={locked}
                      aria-label={lockText}
                      title={lockText}
                      onClick={() => pin(art.id)}
                    >
                      {locked ? <Lock /> : <Unlock />}
                    </button>
                    {!locked && canSwap && (
                      <button
                        className="st-swap"
                        aria-label={t('替换', 'Replace') + ' ' + (i + 1)}
                        title={t('替换这张', 'Replace this photo')}
                        onClick={() => swap(art.id)}
                      >
                        <RefreshCw />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="st-missing">
              {t(
                '没有可用作品，请换个领域或在推荐页调整隐藏设置。',
                'No available images. Change category or check your hidden items in For you.',
              )}
            </p>
          )}
          <div className="between st-under">
            <span role="status">
              {feedback ||
                (!hasOpen && images.length
                  ? t('全部已锁定，解锁后可更换。', 'Unlock a photo to change it.')
                  : r.pinned.length
                    ? t('锁定的图不受调节和领域切换影响。', 'Locked images stay across changes.')
                    : t(
                        '点击图片看详情，用锁形按钮保留它。',
                        'Open a photo for details or lock it to keep it.',
                      ))}
            </span>
            <button
              disabled={!images.length}
              className="textBtn"
              onClick={() => {
                setBase(r)
                tell(t('已记为 A，调整后可对比。', 'A saved. Make a change, then compare.'))
              }}
            >
              <Pin />
              {t('记为方案 A', 'Set as A')}
            </button>
          </div>
          {images.length > 0 && <Palette colors={colors} zh={zh} />}
        </section>
      </div>
      {images.length > 0 && (
        <section className="st-brief">
          <div className="between">
            <h2>{t('创作清单', 'Creative brief')}</h2>
            <button className="outline" onClick={download}>
              <Download />
              {t('导出清单', 'Download')} · MD
            </button>
          </div>
          <p>
            {t(
              '按当前参数和色卡整理。导出文件包含每张作品的署名和原图链接。',
              'Based on this edit and palette. The download includes photo credits and source links.',
            )}
          </p>
          <div>
            {ideas(r, zh).map(([k, v]) => (
              <div key={k}>
                <h3>{k}</h3>
                <p>{v}</p>
              </div>
            ))}
          </div>
        </section>
      )}
      {panel === 'compare' && (
        <Dialog name="st-compare" title={choiceTitle} close={() => pop(null)}>
          <h2>{choiceTitle}</h2>
          <p>
            {t(
              'A 默认为进入实验室时的搭配，B 为当前预览。',
              'A starts as your opening look. B is the current preview.',
            )}
          </p>
          <div className="st-duo">
            <Snapshot r={ref} heading="A" zh={zh} />
            <Snapshot r={r} heading="B" zh={zh} />
          </div>
          <p>
            {t(
              '两组共用 ' + comparison.shared + ' 张照片。',
              'The two looks share ' + comparison.shared + ' photos.',
            )}{' '}
            {comparison.changes.length === 0 && t('八项风格参数相同。', 'All eight traits match.')}
          </p>
          <div className="st-diff">
            {comparison.changes.map(({ i, from, to, delta }) => (
              <div key={i}>
                <span>{labels[i].join(' / ')}</span>
                <b>
                  {from} → {to}
                </b>
                <span>
                  {t('更偏', 'More ')}
                  {labels[i][Number(delta > 0)]} · {Math.abs(delta)}
                </span>
              </div>
            ))}
          </div>
          <div className="actions">
            <button
              className="outline"
              onClick={() => {
                change(ref)
                setBase(r)
                pop(null)
              }}
            >
              {t('选 A 继续调整', 'Continue with A')}
            </button>
            <button className="primary" onClick={() => pop(null)}>
              {t('保留 B', 'Keep B')}
            </button>
          </div>
        </Dialog>
      )}
      {panel === 'save' && (
        <Dialog name="st-save" title={saveTitle} close={() => pop(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (currentName && images.length) save(currentName, r)
            }}
          >
            <h2>{saveTitle}</h2>
            <Snapshot r={r} heading={t('当前搭配', 'Current look')} zh={zh} />
            <label>
              {t('灵感板名称', 'Board name')}
              <input required maxLength={40} value={name} onChange={(e) => rename(e.target.value)} />
            </label>
            <p>
              {t(
                '新建一张灵感板，保存照片、参数和锁定状态。以后可从板中重开原方案。',
                'Save a new board with these photos, settings and locks. Reopen this original look from the board.',
              )}
            </p>
            <button className="primary" disabled={!currentName || !images.length} type="submit">
              <Check />
              {t('保存方案', 'Save look')}
            </button>
          </form>
        </Dialog>
      )}
    </main>
  )
}
