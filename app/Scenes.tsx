'use client'
import { useEffect, useMemo, useState } from 'react'
import {
  BookmarkPlus,
  LockKeyhole,
  LockKeyholeOpen,
  RefreshCw,
  Shuffle,
  SlidersHorizontal,
} from 'lucide-react'
import { axes, byId, desc, path } from '../lib/gallery'
import type { Art } from '../lib/engine'
import { boardColors } from '../lib/poster'
import {
  scenes,
  sceneFor,
  sceneChoices,
  closestTrait,
  composeScene,
  pinScene,
  type SceneSheet,
} from '../lib/scenes'
import { Palette, type Tools } from './ui'
import './scenes.css'

type Props = {
  tools: Tools
  positive: Art[]
  target?: number[]
  hidden: string[]
  muted: string[]
  save: (ids: string[], name: string) => void
  studio: (ids: string[]) => void
  back: () => void
  initial?: string
  onScene?: (slug: string) => void
}
type Page = { sheet: SceneSheet; editor: boolean }

export default function Scenes({
  tools,
  positive,
  target,
  hidden,
  muted,
  save,
  studio,
  back,
  initial,
  onScene,
}: Props) {
  const { zh, open } = tools
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [local, choose] = useState(initial)
  useEffect(() => {
    choose(initial)
  }, [initial])
  const scene = sceneFor(onScene ? initial : local)
  const { slug } = scene
  const name = t(scene.zh, scene.en)
  // Leave ongoing compositions intact while inspecting or favoriting a work.
  // Reconcile hidden and muted entries before anything can be opened or saved.
  const [pages, store] = useState<Record<string, Page>>({})
  const current = pages[slug]
  const editor = !target || !!current?.editor
  const ranked = useMemo(
    () => sceneChoices(scene, hidden, muted, target, positive),
    [scene, hidden, muted, target, positive],
  )
  const curated = useMemo(() => sceneChoices(scene, hidden, muted), [scene, hidden, muted])
  const choices = editor ? curated : ranked
  const sheet = composeScene(choices, current?.sheet)
  const update = (next: SceneSheet, manual = editor) =>
    store((old) => ({ ...old, [slug]: { sheet: next, editor: manual } }))
  useEffect(() => {
    if (sheet !== current?.sheet) store((old) => ({ ...old, [slug]: { sheet, editor } }))
  }, [sheet, current, slug, editor])
  const ids = sheet.ids.filter(Boolean)
  const works = ids.map((id) => byId[id])
  const pins = sheet.pinned
  const free = choices.filter(
    (options, i) => options.length > 1 && !pins.includes(sheet.ids[i]),
  ).length
  const closest = target && !editor ? closestTrait(works, target) : null
  const palette = boardColors(works)
  const sorting = t('推荐依据', 'Selection')
  return (
    <main className="wrap inner scene-page">
      <div className="between scene-intro">
        <h1>{t('场景推荐', 'Scene picks')}</h1>
        <button className="textBtn" onClick={back}>
          {t('返回', 'Back')}
        </button>
      </div>
      <div className="scene-tabs" role="group" aria-label={t('选择场景', 'Choose a scene')}>
        {scenes.map((s) => (
          <button
            key={s.slug}
            aria-pressed={slug === s.slug}
            onClick={() => {
              if (slug === s.slug) return
              if (onScene) onScene(s.slug)
              else choose(s.slug)
            }}
          >
            {t(s.zh, s.en)}
          </button>
        ))}
      </div>
      <section className="scene-spread" data-scene={slug} aria-label={name}>
        <div className="scene-intent">
          <h2>{name}</h2>
          <p>{t(...scene.brief)}</p>
          {target && (
            <div className="scene-modes switch" role="group" aria-label={sorting}>
              {([false, true] as const).map((manual) => (
                <button
                  key={String(manual)}
                  aria-pressed={editor === manual}
                  className={editor === manual ? 'selected' : ''}
                  onClick={() => {
                    if (manual !== editor)
                      update(composeScene(manual ? curated : ranked, sheet, 'rank'), manual)
                  }}
                >
                  {manual ? t('编辑精选', 'Curated') : t('按我的偏好', 'My taste')}
                </button>
              ))}
            </div>
          )}
          {!target && (
            <p className="scene-notes">
              {t(
                '先看编辑精选。收藏喜欢的作品后，切换到「按我的偏好」试试。',
                'Start with curated picks. Save a favorite to unlock personal ranking.',
              )}
            </p>
          )}
          {palette.length > 0 && <Palette key={slug} colors={palette} zh={zh} />}
          {closest && (
            <div className="scene-trait">
              <p>{t('与画像最接近的维度', 'Closest to your profile')}</p>
              <div className="scene-scale">
                <span>{axes(zh)[closest.i][0]}</span>
                <span className="scene-track" aria-hidden>
                  <i style={{ left: closest.mean + '%' }} />
                  <b style={{ left: closest.profile + '%' }} />
                </span>
                <span>{axes(zh)[closest.i][1]}</span>
              </div>
              <div className="scene-key">
                <span>
                  {t('这组均值', 'Set average')} {closest.mean}
                </span>
                <span>
                  {t('我的画像', 'My profile')} {closest.profile}
                </span>
              </div>
            </div>
          )}
        </div>
        <div className="scene-layout">
          {!!works.length && (
            <div className="scene-grid">
              {sheet.ids.map((id, i) => {
                if (!id) return null
                const a = byId[id],
                  role = scene.roles[i],
                  label = t(role.zh, role.en),
                  pinned = pins.includes(id)
                const pinLabel = pinned ? t('解锁', 'Unlock') : t('锁定', 'Lock')
                return (
                  <article key={i}>
                    <div className="scene-frame">
                      <button
                        className="scene-view"
                        onClick={() => open(a, works)}
                        aria-label={label + ' · ' + desc(a, zh)}
                      >
                        <img
                          src={path(a)}
                          alt={desc(a, zh)}
                          className={a.cat === 'design' && slug === 'poster' ? 'scene-print' : ''}
                        />
                      </button>
                      <button
                        className="scene-pin"
                        aria-pressed={pinned}
                        aria-label={pinLabel + ' · ' + label}
                        title={pinLabel}
                        onClick={() => update(pinScene(sheet, id))}
                      >
                        {pinned ? <LockKeyhole /> : <LockKeyholeOpen />}
                      </button>
                    </div>
                    <div className="scene-caption">
                      <span>{label}</span>
                      <button
                        title={t('换一张', 'Replace')}
                        disabled={pinned || choices[i].length < 2}
                        aria-label={t('换一张', 'Replace') + ' · ' + label}
                        onClick={() => update(composeScene(choices, sheet, i))}
                      >
                        <RefreshCw />
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
          {works.length < scene.roles.length && (
            <p className="scene-incomplete" role="status">
              {works.length
                ? t(
                    '部分位置没有可用作品，已按隐藏设置略过。',
                    'Some roles have no matches with your visibility settings.',
                  )
                : t(
                    '当前场景没有可用作品。换个场景，或调整「为你推荐」中的隐藏设置。',
                    'No works available. Try another scene or adjust hidden items in For you.',
                  )}
            </p>
          )}
        </div>
        {!!works.length && (
          <div className="scene-options">
            <div className="scene-shuffle">
              <button
                className="textBtn"
                onClick={() => update(composeScene(choices, sheet, 'shuffle'))}
                disabled={!free}
              >
                <Shuffle />
                {t('换一组', 'Shuffle')}
              </button>
              <span aria-live="polite">
                {pins.length
                  ? t('已锁定 ' + pins.length + ' 张', pins.length + ' locked')
                  : t('锁定想保留的图', 'Lock picks to keep')}
              </span>
            </div>
            <div className="actions">
              <button className="primary" onClick={() => save(ids, name)}>
                <BookmarkPlus />
                {t('整组存板', 'Save as board')}
              </button>
              <button className="outline" onClick={() => studio(ids)}>
                <SlidersHorizontal />
                {t('调整搭配', 'Remix')}
              </button>
            </div>
            <details>
              <summary>{t('这些作品是怎么选的？', 'How are these chosen?')}</summary>
              <p>
                {t(
                  '每个位置按用途独立选图。编辑精选按手选顺序展示，个人推荐结合八项偏好和喜欢的作品排序，优先展示未选过的图。换组和切换排序都会保留锁定项。',
                  'Each role has a curated pool. My taste ranks it using your eight preferences and similar works you like, prioritizing new picks. Locked works stay in place across shuffles and ranking changes.',
                )}
              </p>
              {closest && (
                <p>
                  {t(
                    '在八个维度中，展示当前作品均值与画像分数相差最小的一项。分数范围为 0 到 100，越高越靠右。',
                    'The chart shows the smallest gap between the set average and your profile across eight dimensions. Values run from 0 to 100, left to right.',
                  )}
                </p>
              )}
            </details>
          </div>
        )}
      </section>
    </main>
  )
}
