'use client'
import { useMemo, useState } from 'react'
import { ChevronDown, Images, GalleryHorizontalEnd, ScanLine } from 'lucide-react'
import type { AppState } from '../lib/archive'
import type { Cat, Art } from '../lib/engine'
import { axes, category, desc, path, strongest } from '../lib/gallery'
import {
  chooseDomain,
  domainProfiles,
  domainTraits,
  initialPair,
  type Domain,
} from '../lib/domainTaste'
import { Palette } from './ui'
import './domainTaste.css'

type Props = {
  state: AppState
  explore: (category: Cat) => void
  open: (a: Art, list?: Art[]) => void
  start: (category: Cat) => void
}
type ViewProps = Omit<Props, 'state'> & {
  groups: Domain[]
  side: 0 | 1
  group: Domain
  zh: boolean
  choose: (cat: Cat) => void
}

function View({ zh, groups, side, group, choose, open, explore, start }: ViewProps) {
  const { cat, items, colors, mean } = group
  const t = (cn: string, en: string) => (zh ? cn : en)
  const title = category(cat, zh)
  const positions = axes(zh)
  const picks = items.slice(0, 3)
  const labels = mean
    ? strongest(mean)
        .filter((i) => Math.abs(mean[i] - 0.5) >= 0.05)
        .slice(0, 2)
        .map((i) => positions[i][Number(mean[i] > 0.5)])
    : []
  return (
    <div className={'dt-view dt-' + side}>
      <div className="dt-select">
        <i aria-hidden />
        <select
          aria-label={side === 0 ? t('左侧领域', 'Left category') : t('右侧领域', 'Right category')}
          value={cat}
          onChange={(e) => choose(e.target.value as Cat)}
        >
          {groups.map((x) => (
            <option key={x.cat} value={x.cat}>
              {category(x.cat, zh)} · {x.items.length}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden />
      </div>
      {items.length ? (
        <>
          <div className="dt-tiles" data-count={picks.length}>
            {picks.map((art) => (
              <button key={art.id} onClick={() => open(art, items)}>
                <img loading="lazy" src={path(art)} alt={desc(art, zh)} />
              </button>
            ))}
          </div>
          <Palette key={cat} colors={colors} zh={zh} />
          <h3>{labels.join(' · ') || t('特征接近中间值', 'Near the midpoint')}</h3>
          <p className="dt-count">
            {zh
              ? '依据 ' + items.length + ' 张作品'
              : 'Based on ' + items.length + (items.length === 1 ? ' work' : ' works')}
            {items.length < 3 && t('，样本较少', ' · Small sample')}
          </p>
        </>
      ) : (
        <div className="dt-empty">
          <GalleryHorizontalEnd aria-hidden />
          <strong>{t('还没有选图', 'No picks yet')}</strong>
          <p>
            {t(
              '收藏喜欢的作品后，这里会显示它们的色彩和风格。',
              'Save a few works to see their colors and style here.',
            )}
          </p>
        </div>
      )}
      <div className="dt-actions">
        <button
          className="textBtn"
          onClick={() => explore(cat)}
          aria-label={t('去选图 · ', 'Explore · ') + title}
        >
          <Images aria-hidden />
          {t('去选图', 'Explore')}
        </button>
        <button
          className="textBtn"
          onClick={() => start(cat)}
          aria-label={t('单项测试 · ', 'Take test · ') + title}
        >
          <ScanLine aria-hidden />
          {t('单项测试', 'Take test')}
        </button>
      </div>
    </div>
  )
}

function Comparison({ left, right, zh }: { left: Domain; right: Domain; zh: boolean }) {
  const [more, expand] = useState(false)
  const t = (cn: string, en: string) => (zh ? cn : en)
  const names = [category(left.cat, zh), category(right.cat, zh)]
  const ends = axes(zh)
  const rows = domainTraits(left, right)
  if (!rows.length)
    return (
      <div className="dt-chart">
        <h3>{t('选择两个有作品的领域', 'Compare two collections')}</h3>
        <p>
          {t(
            '可以切换领域，或先去图库选图。',
            'Change either category or save works from the gallery.',
          )}
        </p>
      </div>
    )
  const first = rows[0]
  const pair = first.gap !== null
  const higher = (first.a ?? 0) > (first.b ?? 0) ? 0 : 1
  const preferred = ends[first.i][1]
  const sentence = !pair
    ? t(
        '另一组还没有选图。当前显示已选作品最突出的特征。',
        'Only one collection has picks. These are its most distinct traits.',
      )
    : !first.gap
      ? t(
          '两组作品在各项特征上的平均分都很接近。',
          'The two collections are nearly identical on all traits.',
        )
      : t(
          '两组作品在「' +
            ends[first.i].join(' / ') +
            '」上相差 ' +
            first.gap +
            ' 点，' +
            names[higher] +
            '这组更偏向「' +
            preferred +
            '」。',
          'The largest difference is ' +
            first.gap +
            ' ' +
            (first.gap === 1 ? 'point' : 'points') +
            ' on the ' +
            ends[first.i].join(' / ') +
            ' scale. ' +
            names[higher] +
            ' scores higher toward “' +
            preferred +
            '”.',
        )
  return (
    <div className="dt-chart">
      <h3>
        {pair
          ? t('差异最大的特征', 'Biggest differences')
          : t('这组作品的特征', 'Traits in this collection')}
      </h3>
      <p role="status">{sentence}</p>
      <div className="dt-key">
        {[left, right].map(
          (group, side) =>
            group.mean && (
              <span key={group.cat} className={'dt-' + side}>
                <i aria-hidden />
                {names[side]}
              </span>
            ),
        )}
      </div>
      <div className="dt-measures">
        {rows.slice(0, more ? rows.length : 3).map(({ i, a, b, gap }) => (
          <div className="dt-measure" key={i}>
            <div className="dt-labels">
              <span>{ends[i][0]}</span>
              <span className="dt-scores">
                {[a, b].map(
                  (value, side) =>
                    value !== null && (
                      <span className={'dt-' + side} key={side}>
                        <span className="dt-sr">{names[side]} </span>
                        <i aria-hidden />
                        {value}
                      </span>
                    ),
                )}
              </span>
              <span>{ends[i][1]}</span>
            </div>
            <div className="dt-scale" aria-hidden>
              {gap !== null && <b style={{ left: Math.min(a!, b!) + '%', width: gap + '%' }} />}
              {[a, b].map(
                (value, side) =>
                  value !== null && (
                    <i
                      key={side}
                      className={'dt-' + side}
                      style={{
                        left: value + '%',
                        top: gap !== null && gap < 6 ? (side === 0 ? '-4px' : '4px') : 0,
                      }}
                    />
                  ),
              )}
            </div>
          </div>
        ))}
      </div>
      <button className="textBtn dt-more" aria-expanded={more} onClick={() => expand(!more)}>
        {more ? t('收起', 'Show less') : t('展开全部维度', 'Show all traits')}
        <ChevronDown aria-hidden />
      </button>
    </div>
  )
}

export default function DomainTaste({ state, explore, start, open }: Props) {
  const { zh, boards, hidden, done } = state
  const t = (cn: string, en: string) => (zh ? cn : en)
  const groups = useMemo(() => domainProfiles({ boards, hidden, done }), [boards, hidden, done])
  const [pair, setPair] = useState<[Cat, Cat]>(() => initialPair(groups))
  const [left, right] = pair.map((cat) => groups.find((g) => g.cat === cat)!)
  const count = groups.filter((g) => g.items.length > 0).length
  const view = (group: Domain, side: 0 | 1) => (
    <View
      {...{ group, groups, side, zh, explore, start, open }}
      choose={(cat) => setPair((old) => chooseDomain(old, side, cat))}
    />
  )
  return (
    <section className="dt-section" aria-label={t('分领域审美', 'Taste by category')}>
      <div className="dt-head">
        <h2>{t('分领域审美', 'Taste by category')}</h2>
        <span>
          {t('已选图的领域', 'Categories with picks')} · {count} / {groups.length}
        </span>
      </div>
      <p className="dt-lead">
        {t(
          '切换两侧的领域，比较你喜欢的作品。每个维度显示这组作品的平均值，范围为 0 到 100，越高越偏向右侧。',
          'Choose two categories to compare your picks. Each score is an average from 0 to 100. Higher values lean toward the right label.',
        )}
      </p>
      <div className="dt-spread">
        {view(left, 0)}
        <Comparison {...{ left, right, zh }} />
        {view(right, 1)}
      </div>
      <details className="dt-details">
        <summary>{t('哪些作品会计入？', 'Which works count?')}</summary>
        <p>
          {t(
            '统计最近一次已完成测试中选中的作品、收藏和计入偏好的灵感板。相同作品只算一次，隐藏作品和仅用于项目的板不参与。每组优先展示最接近组内均值的作品，点开可逐张查看。',
            'This view combines picks from your latest completed test, favorites and boards that contribute to taste. Each work counts once. Hidden works and project-only boards are excluded. Open the most representative works to browse the entire group.',
          )}
        </p>
        <p>
          {t(
            '分领域均值描述已选作品。整体画像还会考虑图对中的取舍和负反馈，因此两种结果可能不同。',
            'These means describe the selected works. Your overall profile also accounts for comparisons and negative feedback, so its scores may differ.',
          )}
        </p>
      </details>
    </section>
  )
}
