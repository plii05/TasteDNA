import { memo, type CSSProperties } from 'react'
import { Heart, Check } from 'lucide-react'
import { path } from '../lib/gallery'
import { islandTitle, islandColor, islandCover } from '../lib/islands'
import type { exploreStats } from '../lib/atlasJourney'

export type Areas = ReturnType<typeof exploreStats>
type Props = {
  stats: Areas
  zh: boolean
  active: number
  footprints: boolean
  choose: (i: number) => void
}

// Decorative shore contours are independent of artwork membership. Each
// accessible map button corresponds to one entire visual cluster.
function coast(seed: number, level: number) {
  const points = []
  for (let j = 0; j < 112; j++) {
    const a = (j * Math.PI) / 56
    const u = seed * 2.71
    const radius =
      level *
      (1 +
        0.078 * Math.cos(3 * a + u) +
        0.061 * Math.cos(a * 5 - u) +
        0.064 * Math.sin(a * 2 - u) +
        0.042 * Math.cos(a * 8 + 2 * u) +
        0.028 * Math.sin(11 * a - u) +
        0.021 * Math.cos(18 * a + u) +
        0.012 * Math.sin(26 * a + u))
    points.push(
      (130 + 106 * radius * Math.cos(a)).toFixed(1) +
        ',' +
        (124 + 99 * radius * Math.sin(a)).toFixed(1),
    )
  }
  return 'M' + points.join('L') + 'Z'
}
const Coast = memo(function Coast({ id }: { id: number }) {
  return (
    <svg className="am-shore" viewBox="0 0 260 248" fill="none" aria-hidden>
      <path d={coast(id, 1.12)} stroke="currentColor" opacity=".45" strokeDasharray="2 4" />
      <path d={coast(id, 1.055)} stroke="currentColor" opacity=".28" />
      <path className="am-land" d={coast(id, 1)} stroke="currentColor" strokeWidth="1.2" />
      {[0.923, 0.862, 0.79, 0.7, 0.58].map((k) => (
        <path
          key={k}
          d={coast(id, k)}
          fill="currentColor"
          stroke="currentColor"
          fillOpacity=".026"
          strokeOpacity=".28"
        />
      ))}
      <g fill="currentColor" opacity=".6" transform={'rotate(' + (id * 47 + 7) + ' 130 124)'}>
        <path d="M25 52l5 -5 5 3 -2 4 -3 1Z M37 43l2 -3 7 2 -1 5 -5 2Z" />
        <circle cx="28" cy="42" r="1.6" />
        <circle cx="220" cy="213" r="2" />
      </g>
    </svg>
  )
})
const tilts = [-7, 5, -4, 7, 5, -6, 6, -6]
export default function AtlasMap({ stats, zh, active, footprints, choose }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  return (
    <div
      className="am-sea"
      data-coverage={footprints}
      role="group"
      aria-label={t('选择风格区', 'Select a style region')}
    >
      <svg
        className="am-waves"
        viewBox="0 0 1000 600"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden
      >
        {[
          [71, 346],
          [253, 66],
          [503, 389],
          [702, 55],
          [784, 322],
          [954, 377],
          [361, 550],
          [31, 20],
          [955, 552],
        ].map(([x, y], i) => (
          <path
            key={i}
            transform={'translate(' + x + ' ' + y + ')'}
            d="M-18 0q4-5 9 0t9 0t9 0t9 0 M-10 7q4-5 9 0t9 0"
            stroke="currentColor"
            strokeWidth="1.4"
            opacity=".5"
          />
        ))}
        <path
          d="M-15 289 Q94 320 200 275T451 288 T694 295 T1008 268"
          stroke="currentColor"
          strokeDasharray="6 8"
          opacity=".52"
          strokeWidth="1.4"
        />
      </svg>
      <svg viewBox="0 0 60 72" className="am-rose" aria-hidden>
        <text
          x="30"
          y="13"
          fill="currentColor"
          textAnchor="middle"
          fontSize="14"
          fontFamily="serif"
        >
          N
        </text>
        <circle cx="30" cy="43" r="19" fill="none" stroke="currentColor" strokeWidth=".8" />
        <path
          d="M30 17L34 39L55 43L34 47L30 68L26 47L5 43L26 39Z"
          fill="none"
          stroke="currentColor"
        />
        <path
          d="M30 17V43L26 39Z M55 43H30L34 39Z M30 68V43L34 47Z M5 43H30L26 47Z"
          fill="currentColor"
        />
      </svg>
      {stats.zones.map((area) => {
        const { id, all, liked, visited } = area
        const cover = islandCover(footprints && liked.length ? liked : all)
        const title = islandTitle(id, zh)
        const picked = active === id
        const count = visited.length
        const isFav = stats.favorites.includes(id)
        return (
          <button
            key={id}
            className="am-pin"
            type="button"
            aria-pressed={picked}
            data-empty={!cover}
            data-new={!count}
            disabled={!cover}
            data-fav={isFav}
            aria-label={
              title +
              ' · ' +
              all.length +
              t(' 件，已探索 ', ' works, explored ') +
              count +
              t(' 件，喜欢 ', ' works, liked ') +
              liked.length
            }
            style={{ '--a-color': islandColor(id), '--tilt': tilts[id] + 'deg' } as CSSProperties}
            onClick={() => choose(id)}
          >
            <Coast id={id} />
            <span className="am-postcard">
              {cover && (
                <img
                  src={path(cover)}
                  alt=""
                  style={{ objectPosition: cover.id === 'r127571' ? '50% 16%' : undefined }}
                />
              )}
              {footprints && isFav ? (
                <i>
                  <Heart fill="currentColor" />
                </i>
              ) : picked ? (
                <i>
                  <Check />
                </i>
              ) : null}
            </span>
            <strong>{title}</strong>
            <span className="am-sub">
              {!cover
                ? t('暂无作品', 'No works')
                : footprints
                  ? count
                    ? count + ' / ' + all.length
                    : t('未探索', 'Unexplored')
                  : all.length + t(' 件', ' works')}
            </span>
          </button>
        )
      })}
    </div>
  )
}
