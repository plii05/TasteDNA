'use client'

import { useMemo, useState } from 'react'
import { all, byId, path, workTitle } from '../lib/gallery'
import type { spaceIndex } from '../lib/space'
import { axisEvidence, comparison, type CompareSource } from '../lib/insightCompare'
import './insightCompare.css'

type Props = {
  zh: boolean
  axes: number[]
  count: number
  index: ReturnType<typeof spaceIndex>
  guest: boolean
  test: () => void
  source: CompareSource
  selectSource: (value: CompareSource) => void
}

const sources: CompareSource[] = ['selected', 'saved', 'catalog']

// The two directions of each trait are relative to the chosen comparison
// group. A warmer photo, for instance, may still be cool in absolute terms.
const traits = [
  ['饱和度', 'Saturation', '色彩更浓郁', '色彩更柔和', 'richer colors', 'softer colors'],
  ['冷暖', 'Warmth', '色调偏暖', '色调偏冷', 'warmer tones', 'cooler tones'],
  ['亮度', 'Brightness', '画面更明亮', '画面更暗', 'brighter images', 'darker images'],
  ['细节', 'Detail', '纹理更丰富', '纹理更简洁', 'more texture', 'less texture'],
  [
    '明暗对称',
    'Symmetry',
    '左右明暗更对称',
    '左右明暗差别更大',
    'more symmetrical lighting',
    'less symmetrical lighting',
  ],
]

function readout(axes: number[], other: ReturnType<typeof comparison>, zh: boolean) {
  const { closest, gap } = other
  const delta = axes[gap] - other.axes[gap]
  const small = Math.abs(axes[closest] - other.axes[closest])
  const t = (cn: string, en: string) => (zh ? cn : en)
  if (!delta) return t('五项平均百分位取整后相同。', 'All five averages match after rounding.')
  if (small === Math.abs(delta))
    return t(
      '五项特征的均值都相差 ' + small + ' 个百分位。',
      'All five traits differ by ' +
        small +
        (small === 1 ? ' percentile point.' : ' percentile points.'),
    )
  const last = traits[closest]
  const high = traits[gap]
  const magnitude = Math.abs(delta)
  return t(
    '两组的' + last[0] + '最接近。' + high[0] + '差距最大，两组相差 ' + magnitude + ' 个百分位。',
    last[1] +
      ' is closest. ' +
      high[1] +
      ' differs the most, by ' +
      magnitude +
      (magnitude === 1 ? ' percentile point.' : ' percentile points.'),
  )
}

export default function InsightCompare({
  zh,
  axes,
  count,
  index,
  guest,
  test,
  source,
  selectSource,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const labels = {
    selected: t('测试选择', 'Test picks'),
    saved: t('我的收藏', 'Saved works'),
    catalog: t('可见馆藏', 'Gallery'),
  }
  const names = {
    selected: t('测试选择', 'test picks'),
    saved: t('收藏作品', 'saved works'),
    catalog: t('可见馆藏', 'gallery works'),
  }
  const [selected, setSelected] = useState<number>()
  const ids = index.groups[source]
  const other = useMemo(() => comparison(axes, ids), [axes, ids])
  const ready = count > 0 && other.gap >= 0
  const focus = selected ?? other.gap
  const evidence = useMemo(() => (ready ? axisEvidence(ids, focus) : []), [ids, focus, ready])
  const name = guest ? t('样片', 'Samples') : t('照片', 'Photos')
  const focusName = traits[focus]?.[zh ? 0 : 1]
  const delta = ready ? axes[focus] - other.axes[focus] : 0
  const current = t('这组' + name, guest ? 'The samples' : 'Your photos')
  const rank = labels[source]
  const heading = t(name + '与' + names[source], name + ' and ' + names[source])
  const small = count < 5 || other.count < 5
  return (
    <section className="ic21" aria-label={heading}>
      <div className="ic21-head">
        <h2>{heading}</h2>
        <div className="ic21-options" role="group" aria-label={t('对照来源', 'Compare with')}>
          {sources.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={source === key}
              disabled={guest && key === 'saved' && !index.groups[key].length}
              onClick={() => {
                setSelected(undefined)
                selectSource(key)
              }}
            >
              {labels[key]}
            </button>
          ))}
        </div>
      </div>
      {guest && ready && (
        <p className="ic21-hint">
          {source === 'catalog'
            ? t(
                '当前对照公开样片和可见馆藏。本机有记录时，可以切换到测试或收藏。',
                'Samples are compared with the gallery. If you have local records, you can also choose Test picks or Saved works.',
              )
            : t(
                '当前用公开样片与你在本机的记录对照。',
                'You are comparing public samples with your local records.',
              )}
        </p>
      )}
      {!guest && source === 'catalog' && !index.groups.selected.length && (
        <p className="ic21-hint">
          {t(
            '当前和可见馆藏对照。完成审美测试后，可直接比较你选中的作品。',
            'This comparison uses the visible gallery. Complete the test to compare with your picks.',
          )}{' '}
          <button className="textBtn" type="button" onClick={test}>
            {t('去做审美测试', 'Take the taste test')}
          </button>
        </p>
      )}
      {!ready ? (
        <div className="ic21-empty">
          {!count ? (
            <p>
              {t('选入照片后即可对照五项画面特征。', 'Choose photos to compare all five traits.')}
            </p>
          ) : source === 'selected' ? (
            <>
              <p>
                {t(
                  '还没有可用的测试选择。在审美测试里选出喜欢的作品，回来看看它们和照片的异同。',
                  'No test picks are available. Choose works you like in the taste test, then return to compare them with your photos.',
                )}
              </p>
              <button className="primary" type="button" onClick={test}>
                {t('去做审美测试', 'Take the taste test')}
              </button>
            </>
          ) : source === 'saved' ? (
            <p>
              {t(
                '还没有可见的收藏作品。收藏喜欢的馆藏后，可以在这里对照。',
                'No saved works are visible. Save gallery works to compare them here.',
              )}
            </p>
          ) : (
            <p>
              {t(
                '当前没有可见的馆藏作品。请检查过滤设置。',
                'No gallery works are visible. Check your filters.',
              )}
            </p>
          )}
        </div>
      ) : (
        <>
          <p className="ic21-summary" aria-live="polite">
            {readout(axes, other, zh)}
          </p>
          <div className="ic21-layout">
            <div className="ic21-chart">
              <div className="ic21-key">
                <span>
                  <i className="ic21-dot" />
                  {name} · {count}
                </span>
                <span>
                  <i className="ic21-ring" />
                  {rank} · {other.count}
                </span>
              </div>
              <div className="ic21-row ic21-scale" aria-hidden="true">
                <span>{t('平均百分位', 'Mean rank')}</span>
                <span>
                  <b>0</b>
                  <b>50</b>
                  <b>100</b>
                </span>
                <i className="ic21-dot" />
                <i className="ic21-ring" />
              </div>
              <div
                role="group"
                aria-label={t('选择一项特征查看实图', 'Choose a trait to see examples')}
              >
                {traits.map((item, i) => {
                  const label = item[zh ? 0 : 1]
                  const a = axes[i],
                    b = other.axes[i]
                  return (
                    <button
                      key={i}
                      type="button"
                      className="ic21-row"
                      aria-pressed={focus === i}
                      onClick={() => setSelected(i)}
                      aria-label={label + ' · ' + name + ' ' + a + ' · ' + rank + ' ' + b}
                    >
                      <span>{label}</span>
                      <span className="ic21-line" aria-hidden="true">
                        <span
                          style={{ left: Math.min(a, b) + '%', width: Math.abs(a - b) + '%' }}
                        />
                        <i className="ic21-ring" style={{ left: b + '%' }} />
                        <i className="ic21-dot" style={{ left: a + '%' }} />
                      </span>
                      <b>{a}</b>
                      <b>{b}</b>
                    </button>
                  )
                })}
              </div>
              <p className="ic21-hint">
                {t(
                  '点选一行，查看对照作品。',
                  'Select a row to see examples from the comparison group.',
                )}
              </p>
            </div>
            <div className="ic21-examples">
              <div aria-live="polite">
                <h3>
                  {focusName} ·{' '}
                  {delta === 0 ? t('持平', 'Even') : (delta > 0 ? '+' : '−') + Math.abs(delta)}
                </h3>
                <p>
                  {!delta
                    ? t('两组的平均百分位取整后相同。', 'The two averages match after rounding.')
                    : t(
                        '与' +
                          names[source] +
                          '相比，' +
                          current +
                          traits[focus][delta > 0 ? 2 : 3] +
                          '。',
                        current +
                          ' show ' +
                          traits[focus][delta > 0 ? 4 : 5] +
                          ' than the ' +
                          names[source] +
                          '.',
                      )}
                </p>
              </div>
              <div className="ic21-thumbs">
                {evidence.map(({ id, value }) => {
                  const work = byId[id]
                  return (
                    <figure key={id}>
                      <img src={path(work)} alt={workTitle(work, zh)} loading="lazy" />
                      <figcaption>{value}</figcaption>
                    </figure>
                  )
                })}
              </div>
              <p className="ic21-hint">
                {rank} ·{' '}
                {evidence.length === 1
                  ? t(focusName + '百分位', focusName + ' percentile')
                  : t(
                      '按' + focusName + '百分位从低到高排列',
                      'Ordered by ' + focusName.toLowerCase() + ' percentile',
                    )}
              </p>
            </div>
          </div>
          {small && (
            <p className="ic21-caution">
              {t(
                '至少一组不足 5 张，只能描述当前样本。增加照片或对照作品后再看差异。',
                'One group has fewer than five images. Add more before drawing conclusions about your preferences.',
              )}
            </p>
          )}
          <details className="ic21-method">
            <summary>{t('这些数值怎么读？', 'How are the values calculated?')}</summary>
            <p>
              {t(
                '每张图都与完整的 ' +
                  all.length +
                  ' 件馆藏对照，在五项特征上分别计算百分位。每张权重相同，各组取平均后四舍五入。差值用' +
                  name +
                  '减去对照组。这里只比较画面特征，不能用来判断测试准确率。',
                'Each image is ranked against the same ' +
                  all.length +
                  ' gallery works on each trait. Each group averages those percentiles with equal weight per image, then rounds once. The difference subtracts the comparison group from the photos. It does not measure test accuracy.',
              )}
            </p>
            <p>
              {source === 'selected'
                ? t(
                    '只统计测试里主动选中的作品。「都喜欢」计入两张，跳过、都不喜欢和未选中的作品不计。重复作品只计一次，已隐藏和被过滤的作品除外。',
                    'Only positive test picks count. Choosing both adds both works. Skips, neither and unselected images add nothing. Repeats count once. Hidden and filtered works are excluded.',
                  )
                : source === 'saved'
                  ? t(
                      '对照组取自你的馆藏收藏，排除重复、已隐藏和被过滤的作品。',
                      'The comparison uses your saved gallery works, excluding repeats, hidden and filtered works.',
                    )
                  : t(
                      '对照组选用当前可见馆藏，已隐藏和被过滤的作品不参与组内平均。',
                      'The comparison uses the visible gallery. Hidden and filtered works are excluded from that group average.',
                    )}
            </p>
            <p>
              {t(
                '冷暖取决于红蓝分量差，细节取决于相邻像素间的亮度变化，明暗对称比较画面左右镜像位置的亮度。实图从对照组中按该项百分位排序，最多展示最低、中间和最高位置各一张。',
                'Warmth compares red and blue. Detail reflects changes in brightness between nearby pixels. Symmetry compares light at mirrored positions. The examples show the low, middle and high ranks among the comparison works.',
              )}
            </p>
          </details>
        </>
      )}
    </section>
  )
}
