'use client'
import { useState } from 'react'
import {
  BookOpen,
  GalleryHorizontal,
  Images,
  LockKeyhole,
  LockKeyholeOpen,
  RefreshCw,
  Search,
  Shuffle,
  History,
  X,
} from 'lucide-react'
import type { CollectionIndex, Folio } from '../lib/folio'
import { byId, desc, path, workTitle, category } from '../lib/gallery'
import {
  alternatives,
  arcs,
  arcKeys,
  arrange,
  chapterData,
  lengths,
  sanitizeStory,
  startStory,
  storyFolio,
  storyPool,
  type Story,
  type StoryInput,
} from '../lib/exhibit'
import WorkPicker from './WorkPicker'
import { Dialog, type Tools } from './ui'
import './portfolio.css'
import './exhibit.css'

type Props = StoryInput & {
  tools: Tools
  seeds: string[]
  remembered?: Story[]
  remember?: (stack: Story[]) => void
  index: CollectionIndex
  portfolio: (value: Folio) => void
}

export default function Exhibit(props: Props) {
  const { tools, index, portfolio, seeds } = props
  const z = tools.zh,
    t = (zh: string, en: string) => (z ? zh : en),
    lang = z ? 0 : 1
  const [stack, setStack] = useState<Story[]>(() =>
    props.remembered?.length ? props.remembered : [startStory(props, seeds)],
  )
  function save(next: Story[]) {
    setStack(next)
    props.remember?.(next)
  }
  const [modal, show] = useState<'picker' | 'search' | 'swap'>()
  const [query, type] = useState('')
  const [focused, focus] = useState<string[]>([])
  const [changing, swap] = useState('')
  const current = sanitizeStory(props, stack[stack.length - 1])
  const { arc, ids, locks, length } = current
  const sections = chapterData(current, z),
    works = ids.map((id) => byId[id])
  const plan = storyFolio(props, current, z)
  const active = arcs[arc]
  const options = modal === 'swap' ? alternatives(props, current, changing) : []
  const locked = (id: string) => locks.includes(id)
  const empty = ids.length === 0
  const lockedFull = locks.length === ids.length
  const pool = storyPool(props, current.query, z)
  const available = pool.works.some((a) => !ids.includes(a.id))
  const preview = modal === 'search' && query.trim() ? storyPool(props, query, z) : undefined
  const unlockedResults = preview?.works.filter((a) => !locks.includes(a.id))
  const pickTitle =
    locks.length > 6 ? t('改前六张', 'Edit first six') : t('挑选作品', 'Choose works')
  const heading = t('限定选图主题', 'Filter by theme')
  const source = {
    incoming: t('来自你的选图', 'Your selection'),
    personal: t('根据你的偏好', 'Based on your taste'),
    manual: t('自选起点', 'Handpicked'),
    guest: t('编辑示例', 'Editorial example'),
    brief: t('按主题选图', 'Themed selection'),
  }[current.source]
  function commit(next: Story) {
    save([...stack.slice(-14), next])
    show(undefined)
  }
  function reshape(patch: Partial<Story>, reroll = false) {
    commit(arrange(props, { ...current, ...patch }, reroll))
  }
  function setLocks(next: string[]) {
    const draft = { ...current, locks: next }
    const dropped = locks.some((id) => !next.includes(id) && !pool.works.some((a) => a.id === id))
    commit(dropped ? arrange(props, draft) : draft)
  }
  function toggle(id: string) {
    setLocks(ids.filter((key) => (key === id ? !locked(key) : locked(key))))
  }
  function edit(picked: string[]) {
    const ids = [...picked, ...locks.slice(6)]
    commit(
      arrange(props, {
        ...current,
        source: current.query ? 'brief' : 'manual',
        ids,
        locks: ids,
        arc,
        length: lengths.find((n) => n >= Math.max(length, ids.length)) ?? 18,
      }),
    )
  }
  function applyQuery(value: string) {
    reshape({ query: value.trim(), source: value.trim() ? 'brief' : 'manual' })
  }
  const controls = (
    <div className="xh-cta">
      {tools.immerse && (
        <button
          className="outline"
          disabled={!plan}
          onClick={() => tools.immerse?.(works, works[0], plan?.title)}
        >
          <GalleryHorizontal />
          {t('沉浸看展', 'View show')}
        </button>
      )}
      <button className="primary" disabled={!plan} onClick={() => plan && portfolio(plan)}>
        <BookOpen />
        {t('编辑作品集', 'Edit portfolio')}
      </button>
    </div>
  )
  return (
    <main className="wrap xh-page">
      <div className="xh-heading">
        <h1>{t('智能策展', 'Smart curation')}</h1>
        {controls}
      </div>
      <div className="xh-tools">
        <div className="xh-modes" role="group" aria-label={t('叙事方式', 'Narrative')}>
          {arcKeys.map((key) => (
            <button
              key={key}
              aria-pressed={key === arc}
              onClick={() => key !== arc && reshape({ arc: key })}
            >
              {arcs[key].label[lang]}
            </button>
          ))}
        </div>
        <div className="xh-total" role="group" aria-label={t('作品数量', 'Portfolio length')}>
          <span>{t('张数', 'Works')}</span>
          {lengths.map((n) => (
            <button
              key={n}
              aria-pressed={length === n}
              disabled={n < locks.length}
              onClick={() => length !== n && reshape({ length: n })}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="xh-sources">
          <button
            className="textBtn"
            onClick={() => show('picker')}
            disabled={!index.groups.catalog.length}
          >
            <Images />
            {pickTitle}
          </button>
          <button
            className="textBtn"
            onClick={() => {
              type(current.query)
              show('search')
            }}
            disabled={lockedFull && !!ids.length}
          >
            <Search />
            {t('指定主题', 'Theme')}
          </button>
        </div>
      </div>
      <div className="xh-intro">
        <div>
          <h2>{active.title[lang]}</h2>
          <p>
            {t('编排方向 · ', 'Aim · ')}
            {active.path[lang]}
            {t('。', '.')}{' '}
            {lockedFull && !empty
              ? t('解锁后可换图。', 'Unlock to replace works.')
              : t('优先保留锁定作品。', 'Locked works take priority.')}
          </p>
        </div>
        <div className="xh-remix">
          <button
            className="textBtn"
            disabled={stack.length < 2}
            onClick={() => save(stack.slice(0, -1))}
          >
            <History />
            {t('撤销', 'Undo')}
          </button>
          <button
            className="outline"
            disabled={lockedFull || !available}
            onClick={() => reshape({}, true)}
          >
            <Shuffle />
            {t('换一版', 'Remix')}
          </button>
        </div>
      </div>
      <div className="xh-summary" role="status">
        <span>{source}</span>
        <span>
          {ids.length}
          {t(' 张作品', ' works')}
        </span>
        {locks.length > 0 && (
          <button onClick={() => setLocks([])} title={t('全部解锁', 'Unlock all')}>
            <LockKeyhole />
            {z ? '已锁定 ' + locks.length + ' · 全部解锁' : locks.length + ' locked · Unlock all'}
          </button>
        )}
        {current.query && (
          <button onClick={() => applyQuery('')} aria-label={t('清除主题', 'Clear theme')}>
            {current.query}
            <X />
          </button>
        )}
        {ids.length < length && (
          <span>
            {t('可选作品不足，按实际数量展示。', 'Selection limited to available works.')}
          </span>
        )}
      </div>
      {!empty ? (
        <div className="xh-chapters" data-size={sections.length}>
          {sections.map(({ ids: chapter, title, note, mean }, i) => {
            const chosen = chapter.includes(focused[i]) ? focused[i] : chapter[0],
              art = byId[chosen]
            const name = art.title ? workTitle(art, z) : category(art.cat, z) + ' · ' + art.credit
            return (
              <section key={i} className="xh-scene" aria-label={title}>
                <div className="xh-cover">
                  <button
                    className="xh-open"
                    onClick={() => tools.open(art, works)}
                    aria-label={t('查看作品 · ', 'View work · ') + name}
                  >
                    <img
                      src={path(art)}
                      alt={desc(art, z)}
                      style={{ objectPosition: art.cat === 'fashion' ? '50% 22%' : 'center' }}
                    />
                  </button>
                  <button
                    className="xh-lock"
                    aria-label={
                      (locked(chosen) ? t('解锁 · ', 'Unlock · ') : t('锁定 · ', 'Lock · ')) + name
                    }
                    title={locked(chosen) ? t('解锁', 'Unlock') : t('锁定', 'Lock')}
                    onClick={() => toggle(chosen)}
                    aria-pressed={locked(chosen)}
                  >
                    {locked(chosen) ? <LockKeyhole /> : <LockKeyholeOpen />}
                  </button>
                </div>
                <div className="xh-strip">
                  {chapter.map((key) => (
                    <button
                      key={key}
                      aria-pressed={key === chosen}
                      aria-label={t('查看选图 · ', 'Focus · ') + desc(byId[key], z)}
                      onClick={() => {
                        const updated = focused.slice()
                        updated[i] = key
                        focus(updated)
                      }}
                    >
                      <img src={path(byId[key])} alt="" />
                      {locked(key) && <LockKeyhole />}
                    </button>
                  ))}
                </div>
                <div className="xh-caption">
                  <span title={name}>{name}</span>
                  <button
                    className="textBtn"
                    onClick={() => {
                      swap(chosen)
                      show('swap')
                    }}
                    disabled={!available || locked(chosen)}
                  >
                    <RefreshCw />
                    {locked(chosen)
                      ? t('已锁定', 'Locked')
                      : !available
                        ? t('暂无备选', 'No alternatives')
                        : t('换图', 'Replace')}
                  </button>
                </div>
                <div className="xh-label">
                  <h3>{title}</h3>
                  <span title={t('全章平均值，范围 0–100', 'Chapter average on a 0–100 scale')}>
                    {active.metric[lang]} {mean}
                  </span>
                </div>
                <div className="xh-gauge" aria-hidden>
                  <i style={{ width: mean + '%' }} />
                </div>
                <p>{note}</p>
              </section>
            )
          })}
        </div>
      ) : (
        <div className="xh-empty">
          <h2>{t('暂无可用作品', 'No works available')}</h2>
          <p>
            {t(
              '试试清除主题、调整隐藏设置或重新挑选。',
              'Clear the theme, check visibility settings or choose other works.',
            )}
          </p>
        </div>
      )}
      <div className="xh-foot">
        <p>
          {t(
            '按画面特征和标签编排。章节均值按 0–100 计算，点击缩略图可单独换图。请在作品集编辑器中保存。',
            'Arranged using visual traits and tags. Chapter averages use a 0–100 scale. Select a thumbnail to replace it. Save in the portfolio editor.',
          )}
        </p>
        {controls}
      </div>
      {modal === 'picker' && (
        <WorkPicker
          zh={z}
          index={index}
          initial={locks.slice(0, 6)}
          blocked={locks.slice(6)}
          apply={edit}
          close={() => show(undefined)}
        />
      )}
      {modal === 'search' && (
        <Dialog name="xh-modal" title={heading} close={() => show(undefined)}>
          <h2>{heading}</h2>
          <p>
            {t(
              '用本地图库匹配未锁定的位置，已锁定的作品不受主题限制。',
              'Match unlocked slots from the gallery. Locked works remain even if they fall outside the theme.',
            )}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (unlockedResults?.length) applyQuery(query)
            }}
          >
            <input
              type="search"
              autoFocus
              aria-label={t('主题描述', 'Theme description')}
              value={query}
              onChange={(e) => type(e.target.value)}
              maxLength={120}
              placeholder={t('例如，静谧的蓝色海边', 'Try a quiet blue coast')}
            />
            <div className="xh-prompts">
              {(z
                ? ['蓝色海边', '森林', '城市夜景', '花卉']
                : ['Blue coast', 'Forest', 'City at night', 'Flowers']
              ).map((q) => (
                <button type="button" key={q} onClick={() => type(q)}>
                  {q}
                </button>
              ))}
            </div>
            {preview && (
              <>
                <p className="xh-hint">
                  {preview.chips
                    .map((chip) => (chip.negative ? t('排除 ', 'Exclude ') : '') + chip.label)
                    .join(' · ')}
                </p>
                {preview.unknown.length > 0 && (
                  <p className="xh-hint">
                    {t('未识别 ', 'Unrecognized ')}
                    {preview.unknown.join(' · ')}
                  </p>
                )}
                <div className="xh-trial">
                  {unlockedResults?.slice(0, 5).map((a) => (
                    <img src={path(a)} key={a.id} alt={desc(a, z)} />
                  ))}
                </div>
                <p role="status">
                  {!unlockedResults?.length
                    ? t(
                        '没有可补入的作品，请更换主题。',
                        'No available matches. Try another theme.',
                      )
                    : z
                      ? '可用候选 ' + unlockedResults.length + ' 张，最多取前 24 张。'
                      : unlockedResults.length + ' available from the top 24.'}
                </p>
              </>
            )}
            <button className="primary" disabled={!unlockedResults?.length}>
              {t('按主题编排', 'Apply theme')}
            </button>
          </form>
        </Dialog>
      )}
      {modal === 'swap' && (
        <Dialog
          name="xh-modal xh-alts"
          title={t('替换作品', 'Replace work')}
          close={() => show(undefined)}
        >
          <h2>{t('替换作品', 'Replace work')}</h2>
          <p>
            {t(
              '按章节节奏和相邻画面挑选，其他作品保持原位。',
              'Matched to the chapter and adjacent works. Everything else stays in place.',
            )}
          </p>
          <div>
            {options.map((id) => (
              <button
                key={id}
                onClick={() => {
                  commit({ ...current, ids: ids.map((k) => (k === changing ? id : k)) })
                  focus(sections.map((s, i) => (s.ids.includes(changing) ? id : focused[i])))
                }}
              >
                <img src={path(byId[id])} alt={desc(byId[id], z)} />
                <span>{workTitle(byId[id], z)}</span>
                <small>
                  {active.metric[lang]} {Math.round(byId[id].v[active.axis] * 100)}
                </small>
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </main>
  )
}
