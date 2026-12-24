'use client'

import { useMemo, useState } from 'react'
import { Check, Images, Plus, RefreshCw } from 'lucide-react'
import type { Art, Cat } from '../lib/engine'
import { categories, category, desc, path, workTitle } from '../lib/gallery'
import { bridgeBatches, bridgeCoverage } from '../lib/bridges'
import './bridges.css'

type Props = {
  zh: boolean
  positive: Art[]
  viewed: string[]
  items: Art[]
  seen: string[]
  focus?: Cat
  choose: (cat: Cat | undefined) => void
  open: (a: Art) => void
  rate: (a: Art) => void
}

function Discovery({ zh, positive, viewed, items, seen, focus, open, rate }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [page, setPage] = useState(0)
  // Opening an image should update the counts without moving it away from its Rate button.
  const [initialViews] = useState(() => new Set(viewed))
  const { paired, batches } = useMemo(
    () =>
      bridgeBatches(
        {
          positive,
          viewed: viewed.filter((id) => initialViews.has(id)),
          items,
          seen,
          focus,
        },
        zh,
      ),
    [positive, viewed, initialViews, items, seen, focus, zh],
  )
  const current = batches.length ? batches[page % batches.length] : []
  const picture = (a: Art, liked: boolean) => {
    const title = workTitle(a, zh)
    const kind =
      (liked ? t('你喜欢的', 'Liked') : t('推荐', 'Suggested')) + ' · ' + category(a.cat, zh)
    return (
      <button
        className="br32-image"
        onClick={() => open(a)}
        aria-label={[t('查看', 'View'), kind, title].join(' · ')}
      >
        <img src={path(a)} loading="lazy" alt={desc(a, zh)} />
        <span>{kind}</span>
        <strong title={title}>{title}</strong>
      </button>
    )
  }
  return (
    <section className="br32-discovery">
      <div className="br32-head">
        <h2>{t('跨领域发现', 'Across categories')}</h2>
        {batches.length > 1 && (
          <button className="textBtn" onClick={() => setPage((n) => (n + 1) % batches.length)}>
            <RefreshCw aria-hidden />
            {t('换一批', 'Show more')}
          </button>
        )}
      </div>
      {!paired && (
        <p>
          {!current.length
            ? focus
              ? t(
                  '这个领域暂无可推荐的作品，可以换一个领域。',
                  'No suggestions here yet. Try another category.',
                )
              : t('目前没有可推荐的作品。', 'No suggestions available right now.')
            : !positive.length
              ? t(
                  '先收藏一张喜欢的作品，就能在别的领域寻找相似之处。',
                  'Save a favorite to look for similar works in other categories.',
                )
              : t(
                  '还没找到相近的跨领域作品。先看看这些推荐，或换一个领域。',
                  'No close matches across categories yet. Try these picks or choose another category.',
                )}
        </p>
      )}
      <div className="br32-spread" aria-live="polite">
        {current.map(({ link, target }) => (
          <article key={target.id} className={link ? 'br32-pair' : 'br32-start'}>
            <div>
              {link && picture(link.source, true)}
              {picture(target, false)}
            </div>
            <div className="br32-caption">
              {link && (
                <span>
                  {t('共同点', 'In common')} · <strong>{link.shared.join(' · ')}</strong>
                </span>
              )}
              <button
                className="outline"
                onClick={() => rate(target)}
                aria-label={t('评价', 'Rate') + ' · ' + workTitle(target, zh)}
              >
                {t('评价推荐', 'Rate pick')}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

export default function Bridges(props: Props) {
  const { zh, items, positive, focus, choose } = props
  const t = (cn: string, en: string) => (zh ? cn : en)
  const { counts, touched, total, low } = bridgeCoverage(props)
  const works = (n: number) => (zh ? n + ' 张' : n + (n === 1 ? ' work' : ' works'))
  return (
    <div className="br32">
      <section>
        <div className="br32-head">
          <h2>{t('领域足迹', 'Categories explored')}</h2>
          <span>
            {touched} / {categories.length} {t('个领域', 'categories')} · {works(total)}
          </span>
        </div>
        <p>
          {total
            ? t(
                '统计喜欢过、测试中见过、本次浏览和地图足迹中的可见作品，每张只计一次。',
                'Each visible work counts once across likes, tests, this session and map visits.',
              )
            : t(
                '还没有足迹。打开感兴趣的作品，就会在这里留下记录。',
                'Open a work that interests you to start your record.',
              )}{' '}
          {items.length > 0 &&
            t(
              '点选一个领域优先探索，再点取消。',
              'Choose a category to explore. Tap again to clear.',
            )}
        </p>
        <div className="br32-domains">
          {categories.map((cat) => {
            const selected = focus === cat
            const candidate = items.find((a) => a.cat === cat)
            const cover = candidate ?? positive.find((a) => a.cat === cat)
            const count = counts.get(cat)!
            const name = category(cat, zh)
            const status = !count
              ? t('暂无足迹', 'No visits')
              : works(count) + (low === count ? t(' · 较少', ' · Fewest') : '')
            return (
              <button
                key={cat}
                aria-pressed={selected}
                disabled={!candidate && !selected}
                title={
                  !candidate && !selected ? t('暂无可推荐作品', 'No available picks') : undefined
                }
                onClick={() => choose(selected ? undefined : cat)}
                aria-label={
                  name +
                  ' · ' +
                  status +
                  ' · ' +
                  (selected
                    ? t('取消探索', 'Clear selection')
                    : candidate
                      ? t('加入探索', 'Explore')
                      : t('暂无推荐', 'No picks'))
                }
              >
                {cover ? <img src={path(cover)} alt="" loading="lazy" /> : <Images aria-hidden />}
                <span>
                  <strong>{name}</strong>
                  <span>{status}</span>
                </span>
                {selected ? <Check aria-hidden /> : candidate && <Plus aria-hidden />}
              </button>
            )
          })}
        </div>
      </section>
      <Discovery key={focus ?? 'all'} {...props} />
    </div>
  )
}
