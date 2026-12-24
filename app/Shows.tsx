'use client'
import { useMemo, useState, type CSSProperties } from 'react'
import {
  BookOpen,
  CalendarDays,
  Fingerprint,
  FolderPlus,
  GalleryHorizontal,
  Heart,
  Pin,
  PinOff,
  RefreshCw,
  UsersRound,
} from 'lucide-react'
import type { Tools } from './ui'
import type { Art } from '../lib/engine'
import { category, desc, details, path, workTitle } from '../lib/gallery'
import { eligible } from '../lib/recipes'
import {
  shows,
  exhibitionDay,
  hang,
  lenses,
  pin,
  prints,
  canRehang,
  walls,
  type Hanging,
} from '../lib/shows'
import './shows.css'

type Props = {
  tools: Tools
  positive: Art[]
  target: number[]
  hidden: string[]
  muted: string[]
  now: number
  save: (ids: string[], title: string, intro: string, book: boolean) => void
  invite: (ids: string[]) => void
}
export default function Shows(props: Props) {
  const { day, featured } = exhibitionDay(props.now)
  const visibility = JSON.stringify([day, props.hidden, props.muted])
  return <Exhibitions key={visibility} {...props} day={day} featured={featured} />
}

function Exhibitions({
  tools,
  positive,
  target,
  hidden,
  muted,
  save,
  invite,
  day,
  featured,
}: Props & { day: number; featured: number }) {
  const { zh } = tools
  const lang = zh ? 0 : 1
  const t = (a: string, b: string) => (zh ? a : b)
  const rooms = useMemo(() => shows.map((show) => walls(show, hidden, muted)), [hidden, muted])
  const [index, choose] = useState(() =>
    rooms[featured].some((s) => s.length)
      ? featured
      : Math.max(
          0,
          rooms.findIndex((r) => r.some((s) => s.length)),
        ),
  )
  const [state, update] = useState(() => rooms.map((room) => hang(room, day)))
  const current = state[index],
    show = shows[index],
    pool = rooms[index]
  const set = (next: Hanging) => update(state.map((s, i) => (i === index ? next : s)))
  const works = prints(current)
  const ids = works.map((art) => art.id)
  const focus = current.focus
  const pair = current.slots.slice(focus * 2, focus * 2 + 2)
  const lens = lenses[focus]
  const title = show.name[lang]
  const intro = show.note[lang]
  const free = canRehang(pool, current)
  const personal = !!current.profile
  const available = eligible(positive, hidden, muted).length > 0
  const metric = (art: Art) => Math.round(art.v[lens.axis] * 100)
  const [low, high] = lens.ends[lang]
  const partial = works.length < 6

  function exhibit(art: Art) {
    const title = workTitle(art, zh)
    const fixed = current.pins.includes(art.id)
    const liked = tools.saved.includes(art.id)
    const lockName = (fixed ? t('取消固定', 'Unpin') : t('固定作品', 'Pin work')) + ' · ' + title
    const heartName = (liked ? t('移出收藏', 'Unsave') : t('收藏', 'Save')) + ' · ' + title
    return (
      <div className="sh-print" key={art.id}>
        <button className="sh-main" onClick={() => tools.open(art, works)} title={title}>
          <img src={path(art)} alt={desc(art, zh)} draggable={false} />
        </button>
        <div className="sh-meta">
          <div>
            <strong title={title}>{title}</strong>
            <span>
              {category(art.cat, zh)} · {(zh && details[art.id]?.author) || art.credit}
            </span>
          </div>
          <div className="sh-icons">
            <button
              aria-pressed={liked}
              aria-label={heartName}
              title={heartName}
              onClick={() => tools.toggle(art)}
            >
              <Heart fill={liked ? 'currentColor' : 'none'} />
            </button>
            <button
              aria-pressed={fixed}
              aria-label={lockName}
              title={lockName}
              onClick={() => set(pin(current, art.id))}
            >
              {fixed ? <PinOff /> : <Pin />}
            </button>
          </div>
        </div>
        <div className="sh-measure">
          <span>{low}</span>
          <div aria-hidden>
            <i style={{ left: metric(art) + '%' }} />
          </div>
          <span>{high}</span>
          <b>{metric(art)}</b>
        </div>
      </div>
    )
  }
  return (
    <main className="wrap sh-mainpage" style={{ '--sh-pigment': show.ink } as CSSProperties}>
      <div className="sh-header">
        <h1>{t('主题展厅', 'Exhibitions')}</h1>
        <button onClick={() => choose(featured)} className="textBtn">
          <CalendarDays />
          {t('今日主展', 'Today’s feature')} · {shows[featured].name[lang]}
        </button>
      </div>
      <div className="sh-tabs" role="group" aria-label={t('切换主题', 'Choose an exhibition')}>
        {shows.map((s, i) => (
          <button key={s.name[1]} aria-pressed={index === i} onClick={() => choose(i)}>
            <i style={{ backgroundColor: s.ink }} />
            {s.name[lang]}
          </button>
        ))}
      </div>
      <section className="sh-display" aria-label={title}>
        <div className="sh-intro">
          <h2>{title}</h2>
          <p>{intro}</p>
          {works.length > 0 && (
            <div
              className="sh-lenses"
              role="group"
              aria-label={t('选择一组对照', 'Choose a pairing')}
            >
              {lenses.map((item, i) => {
                const pair = current.slots.slice(i * 2, i * 2 + 2)
                if (!pair.some(Boolean)) return null
                return (
                  <button
                    key={item.axis}
                    aria-pressed={focus === i}
                    onClick={() => set({ ...current, focus: i })}
                  >
                    <span>
                      {pair.map((art, k) =>
                        art ? <img key={art.id} alt="" src={path(art)} /> : <i key={k} />,
                      )}
                    </span>
                    {item.name[lang]}
                  </button>
                )
              })}
            </div>
          )}
        </div>
        {works.length > 0 ? (
          <div className="sh-pairing">
            <div className={pair.every(Boolean) ? 'sh-pair' : 'sh-pair sh-single'}>
              {pair.map((art) => art && exhibit(art))}
            </div>
            <p className="sh-gap" aria-live="polite">
              {pair[0] && pair[1]
                ? t(
                    lens.name[0] +
                      '指数相差 ' +
                      Math.abs(metric(pair[0]) - metric(pair[1])) +
                      ' 点。',
                    'Difference in ' +
                      lens.name[1].toLowerCase() +
                      ' scores is ' +
                      Math.abs(metric(pair[0]) - metric(pair[1])) +
                      ' points.',
                  )
                : t('另一侧暂无可展示的作品。', 'No visible work on the other wall.')}{' '}
              {t(
                '按全图库估算，数值越大越' + high + '。',
                'Estimated within the gallery, from ' +
                  low.toLowerCase() +
                  ' to ' +
                  high.toLowerCase() +
                  '.',
              )}
            </p>
          </div>
        ) : (
          <p className="sh-empty" role="status">
            {t(
              '这个主题下的作品都已隐藏或屏蔽。试试其他主题，或在推荐页管理隐藏设置。',
              'All works here are hidden or muted. Try another theme or manage exclusions in For you.',
            )}
          </p>
        )}
        {works.length > 0 && (
          <div className="sh-options">
            <div className="sh-buttons">
              <button
                className="outline"
                disabled={!free}
                onClick={() => set(hang(pool, day, current, current.profile))}
              >
                <RefreshCw />
                {t('换展品', 'Refresh works')}
              </button>
              {(personal || available) && (
                <button
                  className="outline"
                  disabled={!free && !personal}
                  aria-pressed={personal}
                  onClick={() =>
                    set(hang(pool, day, current, personal ? undefined : target.slice()))
                  }
                >
                  <Fingerprint />
                  {personal
                    ? t('取消个性化', 'Turn off my taste')
                    : t('按我的偏好选', 'Use my taste')}
                </button>
              )}
            </div>
            <p role="status">
              {current.pins.length > 0 ? (
                <button onClick={() => set({ ...current, pins: [] })}>
                  {t('取消全部固定', 'Unpin all')} · {current.pins.length}
                </button>
              ) : null}
              {free
                ? t(
                    current.pins.length
                      ? '只更换未固定的作品。'
                      : '点图钉固定喜欢的作品，再换一组。',
                    current.pins.length
                      ? 'Only unpinned works will change.'
                      : 'Pin a work to keep it through a refresh.',
                  )
                : t('暂无可替换的展品。', 'No replacements available.')}
              {partial &&
                ' ' +
                  t(
                    '可见作品不足六件，暂不能发起邀请。',
                    'A friend invitation needs six visible works.',
                  )}
            </p>
          </div>
        )}
      </section>
      {!!works.length && (
        <div className="sh-actions">
          {tools.immerse && (
            <button className="primary" onClick={() => tools.immerse?.(works, works[0], title)}>
              <GalleryHorizontal />
              {t('沉浸看展', 'Immersive gallery')} · {works.length}
            </button>
          )}
          {!partial && (
            <button className="outline" onClick={() => invite(ids)}>
              <UsersRound />
              {t('邀好友挑选', 'Invite a friend')}
            </button>
          )}
          <button className="textBtn" onClick={() => save(ids, title, intro, false)}>
            <FolderPlus />
            {t('整组存板', 'Save as board')}
          </button>
          <button className="textBtn" onClick={() => save(ids, title, intro, true)}>
            <BookOpen />
            {t('制作画册', 'Make a book')}
          </button>
        </div>
      )}
    </main>
  )
}
