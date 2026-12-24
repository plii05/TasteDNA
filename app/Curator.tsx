'use client'
import { useRef, useState } from 'react'
import { BookOpen, FolderPlus, Undo2, RefreshCw, Shuffle, Images } from 'lucide-react'
import { Dialog, type Tools } from './ui'
import { type Art } from '../lib/engine'
import { categories, category, desc, path, workTitle } from '../lib/gallery'
import {
  type Method,
  methods,
  exhibitionPool,
  openingWorks,
  curate,
  replaceWork,
  moveWork,
  exhibitionText,
  transitionText,
} from '../lib/curator'
import './curator.css'

type Props = {
  tools: Tools
  positive: Art[]
  target?: number[]
  hidden: string[]
  muted: string[]
  seeds: string[]
  cancel: () => void
  save: (ids: string[], title: string, intro: string, book: boolean) => void
}
type Edit = { works: Art[]; method: Method; focus: number }
const names = {
  color: ['色彩接力', 'Color links'],
  light: ['明暗过渡', 'Light shifts'],
  motion: ['动静交替', 'Rhythm'],
}
const name = (art: Art, z: boolean) =>
  art.title ? workTitle(art, z) : category(art.cat, z) + ' · ' + art.credit

function OpeningPicker({
  pool,
  liked,
  zh,
  select,
  close,
}: {
  pool: Art[]
  liked: Art[]
  zh: boolean
  select: (a: Art) => void
  close: () => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [tab, filter] = useState(liked.length ? 'likes' : 'all')
  const [page, turn] = useState(0)
  const choices = tab === 'likes' ? liked : tab === 'all' ? pool : pool.filter((a) => a.cat === tab)
  const size = 12,
    heading = t('选择开场作品', 'Choose the opening work')
  const tabs = [
    ...(liked.length ? [['likes', t('我的偏好', 'My picks')]] : []),
    ['all', t('全部', 'All')],
    ...categories.filter((c) => pool.some((a) => a.cat === c)).map((c) => [c, category(c, zh)]),
  ]
  return (
    <Dialog name="cur-picker" title={heading} close={close}>
      <h2>{heading}</h2>
      <p>
        {t(
          '选定后，按当前方式重新编排整组作品。',
          'Choosing a work rebuilds the sequence with your current method.',
        )}
      </p>
      <div className="cur-tabs" role="group" aria-label={t('作品来源', 'Source')}>
        {tabs.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            onClick={() => {
              filter(key)
              turn(0)
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="cur-choices">
        {choices.slice(page * size, (page + 1) * size).map((a) => (
          <button key={a.id} title={name(a, zh)} onClick={() => select(a)}>
            <img src={path(a)} alt={desc(a, zh)} />
          </button>
        ))}
      </div>
      <div className="between">
        <button className="textBtn" disabled={!page} onClick={() => turn(page - 1)}>
          {t('上一页', 'Previous')}
        </button>
        <span>
          {page + 1} / {Math.ceil(choices.length / size)}
        </span>
        <button
          className="textBtn"
          disabled={(page + 1) * size >= choices.length}
          onClick={() => turn(page + 1)}
        >
          {t('下一页', 'Next')}
        </button>
      </div>
    </Dialog>
  )
}

export default function Curator({
  tools,
  positive,
  target,
  hidden,
  muted,
  seeds,
  cancel,
  save,
}: Props) {
  const z = tools.zh,
    t = (cn: string, en: string) => (z ? cn : en)
  const pool = exhibitionPool(hidden, muted)
  const allowed = new Set(pool.map((a) => a.id))
  const visible = (a: Art) => allowed.has(a.id)
  const liked = positive.filter(visible)
  const [edits, set] = useState<Edit[]>(() => [
    {
      works: curate(pool, openingWorks(pool, seeds, positive, target), 'color', target),
      method: 'color',
      focus: 1,
    },
  ])
  const spread = useRef<HTMLElement>(null)
  const [picker, pick] = useState(false)
  const active = edits.at(-1)!
  const { method } = active
  const current = active.works.filter(visible)
  const works = current.length ? current : pool.slice(0, 1)
  const focus = Math.min(active.focus, works.length - 1)
  const first = works[0],
    right = works[focus],
    left = works[focus - 1]
  const { title, intro } = exhibitionText(works, method, z)
  const link = left && transitionText(left, right, method, z)
  const edit = (items: Art[], next = method, index = 1) =>
    set([...edits.slice(-15), { works: items, method: next, focus: index }])
  const view = (index: number) => {
    set([...edits.slice(0, -1), { works, method, focus: index }])
    if (spread.current && spread.current.getBoundingClientRect().top < -60)
      spread.current.scrollIntoView({ block: 'start' })
  }
  const domains = new Set(works.map((a) => a.cat)).size
  const rearrange = (index: number) => edit(moveWork(works, focus, index), method, index)
  const store = (book: boolean) =>
    save(
      works.map((a) => a.id),
      title,
      intro,
      book,
    )
  const canRefresh = pool.length > works.length
  const nextSet = () => edit(curate(pool, [first], method, target, works))
  const swap = () =>
    edit(
      replaceWork(
        pool,
        works,
        focus,
        method,
        target,
        edits.flatMap((e) => e.works.map((a) => a.id)),
      ),
      method,
      focus,
    )
  const heading = t('灵感策展', 'Curate a show')
  const opening = t('换开场作品', 'Choose opener')
  const reason =
    method === 'color'
      ? t('相邻配色', 'Color link')
      : method === 'light'
        ? t('明亮度', 'Lightness')
        : t('动静指数', 'Energy')
  return (
    <main className="wrap cur-main">
      <div className="between cur-heading">
        <h1>{heading}</h1>
        <button className="textBtn" onClick={cancel}>
          {t('返回', 'Back')}
        </button>
      </div>
      {!first ? (
        <p>
          {t(
            '暂无可用作品。请先调整隐藏作品或屏蔽标签。',
            'No works are available. Review your hidden works and muted tags.',
          )}
        </p>
      ) : (
        <>
          <div className="between cur-tools">
            <div className="cur-tabs" role="group" aria-label={t('策展方式', 'Curation method')}>
              {methods.map((m) => (
                <button
                  key={m}
                  aria-pressed={m === method}
                  onClick={() => {
                    if (m !== method) edit(curate(pool, [first], m, target), m)
                  }}
                >
                  {names[m][z ? 0 : 1]}
                </button>
              ))}
            </div>
            <div className="actions">
              <button className="textBtn" onClick={() => pick(true)}>
                <Images />
                {opening}
              </button>
              <button className="textBtn" disabled={!canRefresh} onClick={nextSet}>
                <Shuffle />
                {t('保留开场换一组', 'Remix the rest')}
              </button>
              <button
                className="textBtn"
                disabled={edits.length < 2}
                onClick={() => set(edits.slice(0, -1))}
              >
                <Undo2 />
                {t('撤销', 'Undo')}
              </button>
            </div>
          </div>
          <section
            ref={spread}
            className="cur-spread"
            aria-label={t('相邻作品对读', 'Adjacent works')}
          >
            <div className={'cur-pair' + (left ? '' : ' cur-single')}>
              {(left ? [left, right] : [right]).map((a) => (
                <figure key={a.id}>
                  <button className="cur-art" onClick={() => tools.open(a, works)}>
                    <img alt={desc(a, z)} src={path(a)} />
                  </button>
                  <figcaption title={name(a, z)}>
                    <span>{a === first ? t('开场', 'Opener') : category(a.cat, z)}</span>
                    <span>{a.title ? workTitle(a, z) : a.credit}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
            <div className="cur-notes" aria-live="polite">
              <div className="cur-meta">
                {t(
                  works.length + ' 幅作品',
                  works.length + (works.length === 1 ? ' work' : ' works'),
                )}
                <span>·</span>
                {t(domains + ' 个领域', domains + (domains === 1 ? ' category' : ' categories'))}
              </div>
              <h2>{title}</h2>
              <p>{intro}</p>
              {link && (
                <div className="cur-detail">
                  <div className="cur-values">
                    <strong>{reason}</strong>
                    {method === 'color'
                      ? [link.pair.left, link.pair.right].map((c, i) => (
                          <span key={i}>
                            <i style={{ background: c }} />
                            {c.toUpperCase()}
                          </span>
                        ))
                      : [link.left, link.right].map((n, i) => (
                          <span key={i}>
                            <i>
                              <b style={{ width: n + '%' }} />
                            </i>
                            {n}
                          </span>
                        ))}
                  </div>
                  <p>{link.explanation}</p>
                </div>
              )}
              <div className="actions">
                <button className="primary" onClick={() => store(true)}>
                  <BookOpen />
                  {t('制作画册', 'Make a book')}
                </button>
                <button className="outline" onClick={() => store(false)}>
                  <FolderPlus />
                  {t('存为项目板', 'Save board')}
                </button>
              </div>
            </div>
          </section>
          <section className="cur-order" aria-label={t('展览顺序', 'Exhibition sequence')}>
            <div className="between">
              <p>
                {left
                  ? t(
                      '点选缩略图，查看它与前一幅的联系。',
                      'Select a thumbnail to compare it with its neighbor.',
                    )
                  : t(
                      '只有一幅作品可用，可以放宽隐藏设置。',
                      'Only one work is available. Review your visibility settings for more.',
                    )}
              </p>
              {left && (
                <div className="actions">
                  <button
                    className="textBtn"
                    disabled={focus <= 1}
                    onClick={() => rearrange(focus - 1)}
                  >
                    {t('前移', 'Move earlier')}
                  </button>
                  <button
                    className="textBtn"
                    disabled={focus >= works.length - 1}
                    onClick={() => rearrange(focus + 1)}
                  >
                    {t('后移', 'Move later')}
                  </button>
                  <button className="textBtn" onClick={swap} disabled={!canRefresh}>
                    <RefreshCw />
                    {t('换这一幅', 'Replace work')}
                  </button>
                </div>
              )}
            </div>
            <div className="cur-strip">
              {works.map((a, i) => (
                <button
                  key={a.id}
                  className={i === focus - 1 ? 'cur-previous' : ''}
                  aria-label={
                    i === 0
                      ? opening + ' · ' + name(a, z)
                      : t('查看第 ' + (i + 1) + ' 幅', 'View work ' + (i + 1)) + ' · ' + name(a, z)
                  }
                  aria-pressed={i === focus}
                  onClick={() => (i === 0 ? pick(true) : view(i))}
                >
                  <img src={path(a)} alt="" />
                  {i === 0 && <span>{t('开场', 'Opener')}</span>}
                </button>
              ))}
            </div>
            <details>
              <summary>{t('作品是怎样选出的？', 'How were these selected?')}</summary>
              <p>
                {t(
                  '开场作品固定。切换策展方式会自动重排后续作品，撤销可恢复上一版。颜色按代表色的相近程度衔接，明暗按开场亮度决定由浅入深或由深入浅，动静尽量让安静与活跃的画面交替。明亮度与动静指数都在 0 到 100 之间，越高表示越明亮或更有动感。',
                  'The opening stays fixed. Switching methods rebuilds the rest. Undo restores your last edit. Colors link via similar swatches. Light shifts toward the opposite end of the brightness scale. Rhythm alternates between quiet and active images. Higher scores mean brighter or more energetic, on a scale of 0 to 100.',
                )}
              </p>
              <p>
                {target
                  ? t(
                      '选片还会参考你的画像与作品的视觉相似度，并优先尝试新领域。',
                      'The sequence also considers your profile and visual similarity, favoring new categories.',
                    )
                  : t(
                      '选片还会参考作品的视觉相似度，优先尝试新领域。',
                      'The sequence also considers visual similarity and favors new categories.',
                    )}
                {t(
                  ' 保存项目板或画册不会改变你的偏好。',
                  ' Saving a board or book leaves your profile unchanged.',
                )}
              </p>
            </details>
          </section>
          {picker && (
            <OpeningPicker
              pool={pool}
              liked={liked}
              zh={z}
              close={() => pick(false)}
              select={(a) => {
                edit(curate(pool, [a], method, target))
                pick(false)
              }}
            />
          )}
        </>
      )}
    </main>
  )
}
