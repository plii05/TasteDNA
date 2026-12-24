'use client'
import { useRef, useState, type CSSProperties } from 'react'
import { Blend, Check, Heart, Images, Layers, ScanSearch, SlidersHorizontal, X } from 'lucide-react'
import type { Art } from '../lib/engine'
import { byId, categories, category, desc, details, path, workTitle } from '../lib/gallery'
import {
  initialScope,
  reviewStream,
  streamBatch,
  streamDay,
  streamPool,
  streamReason,
  streamSkip,
  undoStream,
  type Scope,
  type StreamInput,
  type StreamState,
} from '../lib/stream'
import { Dialog, type Tools } from './ui'
import './stream.css'

type Props = StreamInput & {
  tools: Tools
  portfolio: (ids: string[]) => void
  pair: (art: Art) => void
  start: () => void
}

const selectionLimit = 18
function title(art: Art, zh: boolean) {
  // Early Burst photographs only have the original descriptive URL in the catalogue.
  if (art.title) return workTitle(art, zh)
  const slug = art.url.split('/').at(-1)
  return slug?.replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase()) || workTitle(art, zh)
}

export default function Stream(p: Props) {
  return <Reading key={JSON.stringify([streamDay(p.now), p.hidden, p.muted])} {...p} />
}

function Reading(p: Props) {
  const { tools, start, pair, portfolio } = p
  const { zh } = tools
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [state, setState] = useState(() => streamBatch(p))
  const [selected, select] = useState<string[]>([])
  const [tuning, tune] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const { scope, basis, picks } = state.spread
  const works = picks.map((pick) => pick.art)
  // Give the two opening works the same height without slicing off poster lettering.
  const [left, right] = works.map((art, i) =>
    i === 0
      ? Math.min(1.75, Math.max(1.45, art.w / art.h))
      : Math.min(1, Math.max(0.65, art.w / art.h)),
  )
  const pairStyle = right
    ? ({
        '--stream-left': left + 'fr',
        '--stream-right': right + 'fr',
        '--stream-total': left + right,
      } as CSSProperties)
    : undefined
  const remaining = streamPool(p, scope, state).length
  const reviewable = !remaining && streamPool(p, scope, state, true).length > 0
  const handoff = selected.length ? selected : works.map((a) => a.id)
  const guest = basis.kind === 'guest'
  const focus = basis.kind === 'anchor'
  const source = basis.source && !state.skipped.includes(basis.source.id) && title(basis.source, zh)
  const replacedIndex =
    state.replaced && state.previous
      ? Math.min(
          picks.length - 1,
          state.previous.picks.findIndex((pick) => pick.art.id === state.replaced),
        )
      : -1
  const intro = guest
    ? basis.editorial
      ? t('编辑精选', 'Editor’s picks')
      : t('访客探索', 'Guest discoveries')
    : focus
      ? t('更多相似', 'More like this')
      : t('根据你的选择与收藏推荐', 'Based on your choices and saves')
  const back = state.replaced ? t('撤销跳过', 'Undo skip') : t('上一组', 'Previous set')
  const adjustLabel = t('调整发现偏好', 'Tune discovery')

  function display(next: StreamState) {
    tune(false)
    setState(next)
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      heading.current?.scrollIntoView({ block: 'start' })
    })
  }
  function next(scope: Scope) {
    display(streamBatch(p, scope, state))
  }
  function choose(id: string) {
    select((old) =>
      old.includes(id)
        ? old.filter((x) => x !== id)
        : old.length < selectionLimit
          ? [...old, id]
          : old,
    )
  }
  function backButton() {
    return (
      state.previous && (
        <button
          className="textBtn"
          onClick={() => {
            const previous = undoStream(state)
            if (state.replaced) setState(previous)
            else display(previous)
          }}
        >
          {back}
        </button>
      )
    )
  }
  function advance() {
    return remaining ? (
      <button className="primary" onClick={() => next(scope)}>
        <Layers />
        {t('换一组', 'Next set')}
      </button>
    ) : reviewable ? (
      <button className="primary" onClick={() => display(reviewStream(p, state))}>
        {t('重看已浏览的作品', 'Revisit seen works')}
      </button>
    ) : scope.cats.length > 0 ? (
      <button className="primary" onClick={() => next(initialScope)}>
        {t('查看全部领域', 'All interests')}
      </button>
    ) : null
  }
  function create() {
    return (
      handoff.length > 0 && (
        <button
          className={selected.length ? 'primary' : 'outline'}
          onClick={() => portfolio(handoff)}
        >
          <Images />
          {selected.length
            ? t('制作作品集', 'Create portfolio')
            : t('用这组制作作品集', 'Make a portfolio from this set')}
          {selected.length > 0 && <span>{selected.length}</span>}
        </button>
      )
    )
  }
  function work(index: number) {
    const { art, detour } = picks[index]
    const name = title(art, zh)
    const author = (zh && details[art.id]?.author) || art.credit
    const liked = tools.saved.includes(art.id)
    const checked = selected.includes(art.id)
    const full = !checked && selected.length >= selectionLimit
    const add = full
      ? t('已选满 18 张', '18 works selected')
      : checked
        ? t('取消选入作品集', 'Remove from selection')
        : t('选入作品集', 'Select for portfolio')
    const save = liked ? t('取消收藏', 'Unsave') : t('收藏', 'Save')
    const direction =
      art === basis.source
        ? t('今日起点', 'Starting point')
        : detour
          ? t('换个视角', 'A detour')
          : guest || focus
            ? t('相似之处', 'In common')
            : t('贴近偏好', 'Familiar')
    return (
      <article key={index} className="stream-work" aria-label={name}>
        <div className="stream-print" data-poster={art.cat === 'design' || undefined}>
          <button
            className="stream-photo"
            onClick={() => tools.open(art, works)}
            aria-label={t('查看大图', 'View work') + ' · ' + name}
            style={{
              backgroundColor: art.palette[0],
              aspectRatio:
                art.cat === 'design'
                  ? art.w / art.h
                  : Math.min(1.68, Math.max(0.78, art.w / art.h)),
            }}
          >
            <img
              src={path(art)}
              width={art.w}
              height={art.h}
              alt={desc(art, zh)}
              loading={index < 2 ? 'eager' : 'lazy'}
            />
          </button>
          <button
            className="stream-save"
            aria-label={save + ' · ' + name}
            title={save}
            aria-pressed={liked}
            onClick={() => tools.toggle(art)}
          >
            <Heart fill={liked ? 'currentColor' : 'none'} />
          </button>
        </div>
        <div className="stream-colors">
          {art.palette.map((hex, i) =>
            tools.colors ? (
              <button
                key={i}
                style={{ background: hex }}
                title={t('按颜色探索', 'Explore color') + ' ' + hex}
                aria-label={t('按颜色探索', 'Explore color') + ' ' + hex}
                onClick={() => tools.colors?.(hex)}
              />
            ) : (
              <span style={{ background: hex }} key={i} />
            ),
          )}
        </div>
        <div className="stream-caption">
          <div className="stream-context">
            <strong>{direction}</strong>
            {streamReason(picks[index], basis, zh)}
          </div>
          <h2>
            <button title={name} onClick={() => tools.open(art, works)}>
              {name}
            </button>
          </h2>
          <p>
            {author} · {category(art.cat, zh)}
          </p>
        </div>
        <div className="stream-tools">
          <button
            title={t('找更多相似作品', 'Find more like this')}
            aria-label={t('更多相似', 'More like this') + ' · ' + name}
            disabled={!remaining}
            onClick={() => next({ ...scope, anchor: art.id })}
          >
            <ScanSearch />
            {t('更多相似', 'More like this')}
          </button>
          <button
            title={t('智能搭配', 'Pair with this work')}
            aria-label={t('智能搭配', 'Pair with this work') + ' · ' + name}
            onClick={() => pair(art)}
          >
            <Blend />
            {t('搭配', 'Pair')}
          </button>
          <button
            title={t('只在本次发现中跳过', 'Skip just for this visit')}
            aria-label={t('跳过', 'Skip') + ' · ' + name}
            onClick={() => setState(streamSkip(p, state, art.id))}
          >
            {t('跳过', 'Skip')}
          </button>
          <button
            title={add}
            aria-label={add + ' · ' + name}
            aria-pressed={checked}
            disabled={full}
            onClick={() => choose(art.id)}
          >
            <span>{checked && <Check />}</span>
            {checked ? t('已选', 'Picked') : t('选入', 'Select')}
          </button>
        </div>
        {replacedIndex === index && (
          <div className="stream-undone" role="status">
            {t('仅本次跳过', 'Skipped this visit')}
            {backButton()}
          </div>
        )}
      </article>
    )
  }

  return (
    <main className="wrap stream-page">
      <div className="stream-top">
        <div className="stream-title">
          <h1 ref={heading} tabIndex={-1}>
            {t('发现', 'Discover')}
          </h1>
          <div className="stream-intro">
            <p aria-live="polite">
              {intro}
              {source && <span title={source}> · {source}</span>}
            </p>
            {focus ? (
              <button
                onClick={() => next(remaining ? { ...scope, anchor: undefined } : initialScope)}
              >
                {t('结束相似探索', 'End exploration')}
              </button>
            ) : (
              guest && <button onClick={start}>{t('测测我的偏好', 'Take the taste test')}</button>
            )}
          </div>
        </div>
        <div className="stream-controls">
          {replacedIndex < 0 && backButton()}
          <button
            className="outline"
            aria-haspopup="dialog"
            aria-label={adjustLabel}
            onClick={() => tune(true)}
          >
            <SlidersHorizontal />
            {scope.cats.length === 1 ? category(scope.cats[0], zh) : t('调整', 'Tune')}
            {scope.cats.length > 1 && ' · ' + scope.cats.length}
          </button>
          {advance()}
        </div>
      </div>
      {!remaining && (
        <p className="stream-end" role="status">
          {reviewable
            ? t(
                '已看完当前范围内的作品。可以调整领域，或重看之前浏览过的作品。',
                'You’ve reached the end of this selection. Try another interest or revisit earlier works.',
              )
            : scope.cats.length
              ? t(
                  '这些领域暂时没有更多作品，试试其他领域。',
                  'No more works here. Try another interest.',
                )
              : t(
                  '暂无可推荐的作品。可以在推荐页的「管理隐藏」中恢复作品或标签。',
                  'There are no works to recommend. Restore items or styles under Hidden items in the recommendation feed.',
                )}
        </p>
      )}
      {picks.length > 0 && (
        <div className="stream-grid">
          <section
            className="stream-pair"
            style={pairStyle}
            aria-label={t('本组主图', 'Opening works')}
          >
            {work(0)}
            {picks[1] && work(1)}
          </section>
          {picks.length > 2 && (
            <section className="stream-rest" aria-label={t('继续发现', 'More discoveries')}>
              {picks.slice(2).map((_, i) => work(i + 2))}
            </section>
          )}
        </div>
      )}
      {picks.length > 0 && (
        <div className="stream-bottom">
          {!selected.length && create()}
          <div className="stream-controls">
            {replacedIndex < 0 && backButton()}
            {advance()}
          </div>
        </div>
      )}
      {selected.length > 0 && (
        <div
          className="stream-tray"
          role="region"
          aria-label={t('作品集选图', 'Portfolio selection')}
        >
          <div className="stream-thumbs">
            {selected.map((id) => (
              <button
                key={id}
                onClick={() => choose(id)}
                aria-label={t('移除', 'Remove') + ' · ' + title(byId[id], zh)}
              >
                <img src={path(byId[id])} alt="" />
                <X />
              </button>
            ))}
          </div>
          <button className="textBtn" onClick={() => select([])}>
            {t('清空', 'Clear')}
          </button>
          {create()}
        </div>
      )}
      {tuning && (
        <Tune state={state} input={p} close={() => tune(false)} apply={next} label={adjustLabel} />
      )}
    </main>
  )
}

function Tune({
  input,
  state,
  apply,
  close,
  label,
}: {
  input: Props
  state: StreamState
  apply: (scope: Scope) => void
  close: () => void
  label: string
}) {
  const [draft, set] = useState(state.spread.scope)
  const zh = input.tools.zh
  const t = (cn: string, en: string) => (zh ? cn : en)
  const count = streamPool(input, draft, state).length
  return (
    <Dialog title={label} name="stream-tune" close={close}>
      <h2>{label}</h2>
      <fieldset>
        <legend>{t('想看哪些领域', 'Interests')}</legend>
        <div>
          <button aria-pressed={!draft.cats.length} onClick={() => set({ ...draft, cats: [] })}>
            {t('全部', 'All')}
          </button>
          {categories.map((cat) => {
            const active = draft.cats.includes(cat)
            return (
              <button
                key={cat}
                aria-pressed={active}
                onClick={() =>
                  set({
                    ...draft,
                    cats: active ? draft.cats.filter((c) => c !== cat) : [...draft.cats, cat],
                  })
                }
              >
                {category(cat, zh)}
              </button>
            )
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t('每组如何搭配', 'Composition of each set')}</legend>
        <div>
          {([4, 3, 2] as const).map((n) => (
            <button
              key={n}
              aria-pressed={n === draft.familiar}
              onClick={() => set({ ...draft, familiar: n })}
            >
              {n === 4
                ? t('更多相似', 'More familiar')
                : n === 3
                  ? t('各一半', 'Balanced')
                  : t('更多新意', 'More detours')}
            </button>
          ))}
        </div>
        <p>
          {t(
            '每组优先找 ' +
              draft.familiar +
              ' 张视觉相近的作品，再用 ' +
              (6 - draft.familiar) +
              ' 张尝试不同的色彩、光线或构图。',
            'Each set favors ' +
              draft.familiar +
              ' similar works and ' +
              (6 - draft.familiar) +
              ' changes in color, light or composition.',
          )}
        </p>
      </fieldset>
      <p aria-live="polite">
        {count
          ? t(
              '本次可探索 ' + count + ' 张。调整和跳过仅对本次发现生效。',
              count + ' works available. Choices and skips only apply to this visit.',
            )
          : t('没有更多作品了，试试其他领域。', 'No works available. Try another interest.')}
      </p>
      <div className="stream-controls">
        <button className="textBtn" onClick={() => set(initialScope)}>
          {t('恢复默认', 'Reset')}
        </button>
        <button disabled={!count} className="primary" onClick={() => apply(draft)}>
          {t('查看新一组', 'Show new set')}
        </button>
      </div>
    </Dialog>
  )
}
