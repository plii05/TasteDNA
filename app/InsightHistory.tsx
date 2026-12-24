'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import type { PersonalPhoto } from '../lib/photoTypes'
import { photoName } from '../lib/photoShelf'
import { signals, shares } from '../lib/insightSignals'
import {
  adjacentPeriods,
  alternating,
  assign,
  dateSelection,
  importPeriods,
  manualSelection,
  type Grouping,
  type HistorySelection,
  type ImportBucket,
  type Interval,
  type Side,
} from '../lib/insightHistory'
import './insightHistory.css'

type Props = {
  zh: boolean
  photos: PersonalPhoto[]
  guest: boolean
  study: (id: string) => void
  onSummary?: (selection: HistorySelection | null) => void
}
type Mode = Interval | 'manual'
const words = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const photoCount = (n: number, zh: boolean) =>
  zh ? n + ' 张' : n + (n === 1 ? ' photo' : ' photos')
const sides = ['A', 'B'] as const

function GroupEditor({
  zh,
  photos,
  study,
  groups,
  set,
}: Pick<Props, 'zh' | 'photos' | 'study'> & { groups: Grouping; set: (next: Grouping) => void }) {
  const t = words(zh)
  const counts = manualSelection(photos, groups)
  return (
    <div className="ih21-editor">
      <div className="ih21-line">
        <strong aria-live="polite">
          A · {counts.first.length}　 B · {counts.second.length}
        </strong>
        <button type="button" className="ih21-reset" onClick={() => set(alternating(photos))}>
          {t('恢复交替分组', 'Reset alternating groups')}
        </button>
      </div>
      <p>
        {t(
          '点击 A 或 B 分配照片，再点一次可移出对比。每组至少选一张。',
          'Choose A or B under each photo. Choose it again to remove it from the comparison. Each group needs at least one photo.',
        )}
      </p>
      <div className="ih21-picks">
        {photos.map((p, i) => {
          const label = photoName(p, zh)
          return (
            <div className="ih21-tile" key={p.id}>
              <button
                type="button"
                className="ih21-thumb"
                onClick={() => study(p.id)}
                aria-label={t('查看 ', 'View ') + label}
              >
                <img loading="lazy" src={p.src} alt="" />
              </button>
              {sides.map((side) => (
                <button
                  type="button"
                  key={side}
                  aria-label={side + ' · ' + label + ' (' + (i + 1) + ')'}
                  data-side={side}
                  aria-pressed={groups.get(p.id) === side}
                  onClick={() => set(assign(groups, p.id, side))}
                >
                  {side}
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function PaletteBar({ palette }: { palette: ReturnType<typeof signals>['palette'] }) {
  const portions = shares(palette)
  return (
    <span
      className="ih21-swatches"
      role="img"
      aria-label={palette.map((v, i) => v.hex + ' ' + portions[i] + '%').join(', ')}
    >
      {palette.map((v, i) => (
        <span
          style={{ flexGrow: v.share, backgroundColor: v.hex }}
          key={v.hex}
          title={v.hex.toUpperCase() + ' · ' + portions[i] + '%'}
        />
      ))}
    </span>
  )
}

function PeriodStrip({
  periods,
  pair,
  zh,
  choose,
}: {
  periods: ImportBucket[]
  pair: HistorySelection
  zh: boolean
  choose: (value: { a: string; b: string }) => void
}) {
  const t = words(zh)
  const strips = useMemo(
    () =>
      periods.map(({ key, photos }) => ({
        key,
        count: photos.length,
        palette: signals(photos).palette,
      })),
    [periods],
  )
  const byMonth = periods[0].key.length === 7
  return (
    <details className="ih21-chronicle">
      <summary>
        <span>
          {t(
            periods.length + (byMonth ? ' 个月的配色' : ' 个导入日的配色'),
            'Palettes across ' + periods.length + (byMonth ? ' months' : ' import days'),
          )}
        </span>
        <span className="ih21-ribbon" aria-hidden>
          {strips.map((v) => (
            <i key={v.key} style={{ backgroundColor: v.palette[0]?.hex }} />
          ))}
        </span>
        <ChevronDown aria-hidden />
      </summary>
      <p>
        {t(
          '按导入时间排列，只展示有照片的时段。点选一期与上一期对比，首期与下一期对比。',
          'Only periods with imports are shown. Choose one to compare it with the previous period. The first pairs with the next.',
        )}
      </p>
      <div className="ih21-periods">
        {strips.map(({ key, count, palette }) => {
          const side = key === pair.a ? 'A' : key === pair.b ? 'B' : ''
          return (
            <button
              key={key}
              type="button"
              data-side={side}
              onClick={() => {
                const next = adjacentPeriods(periods, key)
                if (next) choose(next)
              }}
            >
              <span>{key.replaceAll('-', '.')}</span>
              <PaletteBar palette={palette} />
              <span>
                {photoCount(count, zh)}
                <b>{side}</b>
              </span>
            </button>
          )
        })}
      </div>
    </details>
  )
}

function Group({
  zh,
  photos,
  study,
  slot,
  periods,
  choice,
  earliest,
  select,
  summary,
}: Pick<Props, 'zh' | 'photos' | 'study'> & {
  slot: Side
  summary: ReturnType<typeof signals>
  periods: ImportBucket[]
  choice: string
  earliest: string
  select: (key: string) => void
}) {
  const t = words(zh)
  const [more, show] = useState(false)
  const { palette, count } = summary
  const portions = shares(palette)
  return (
    <div className="ih21-group" data-side={slot}>
      <div className="ih21-gtitle">
        <b>{slot}</b>
        {periods.length ? (
          <label className="ih21-select">
            <select
              aria-label={
                slot === 'A'
                  ? t('较早的导入日期', 'Earlier import period')
                  : t('较晚的导入日期', 'Later import period')
              }
              value={choice}
              onChange={(e) => select(e.target.value)}
            >
              {periods.map((p, i) => (
                <option
                  key={p.key}
                  value={p.key}
                  disabled={slot === 'A' ? i === periods.length - 1 : p.key <= earliest}
                >
                  {p.key.replaceAll('-', '.')}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden />
          </label>
        ) : null}
        <small>{photoCount(count, zh)}</small>
      </div>
      {!count ? (
        <p className="ih21-empty">{t('从上方选择照片', 'Select photos above')}</p>
      ) : (
        <>
          <div className="ih21-mosaic" data-size={Math.min(count, 3)}>
            {photos.slice(0, 3).map((p) => (
              <button
                key={p.id}
                type="button"
                aria-label={t('查看 ', 'View ') + photoName(p, zh)}
                onClick={() => study(p.id)}
              >
                <img src={p.src} alt="" loading="lazy" />
              </button>
            ))}
          </div>
          <PaletteBar palette={palette} />
          {palette.length > 0 && (
            <div className="ih21-shade">
              <span>{t('主色', 'Top color')}</span>
              <i style={{ backgroundColor: palette[0].hex }} aria-hidden />
              {palette[0].hex.toUpperCase()} <strong>{portions[0]}%</strong>
            </div>
          )}
          {count > 3 && (
            <button
              type="button"
              className="ih21-more"
              aria-expanded={more}
              onClick={() => show(!more)}
            >
              {more
                ? t('收起其余照片', 'Show fewer')
                : t('另看 ' + (count - 3) + ' 张', 'View ' + (count - 3) + ' more')}
            </button>
          )}
          {more && count > 3 && (
            <div className="ih21-others">
              {photos.slice(3).map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className="ih21-thumb"
                  onClick={() => study(p.id)}
                  aria-label={t('查看 ', 'View ') + photoName(p, zh)}
                >
                  <img loading="lazy" src={p.src} alt="" />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Deltas({ zh, a, b }: { zh: boolean; a: number[]; b: number[] }) {
  const t = words(zh)
  const names = zh
    ? ['饱和度', '冷暖', '亮度', '细节', '明暗对称']
    : ['Saturation', 'Warmth', 'Brightness', 'Detail', 'Light symmetry']
  const delta = a.map((v, i) => b[i] - v)
  const largest = Math.max(...delta.map(Math.abs))
  const key = delta.findIndex((v) => Math.abs(v) === largest)
  const labels = zh
    ? [
        ['色彩更柔和', '色彩更浓郁'],
        ['色调更冷', '色调更暖'],
        ['画面更暗', '画面更亮'],
        ['细节更少', '细节更丰富'],
        ['左右明暗差更大', '左右明暗更对称'],
      ]
    : [
        ['softer colors', 'richer colors'],
        ['cooler tones', 'warmer tones'],
        ['darker images', 'brighter images'],
        ['less texture', 'more texture'],
        ['less symmetrical lighting', 'more symmetrical lighting'],
      ]
  const finding = labels[key][delta[key] > 0 ? 1 : 0]
  return (
    <div className="ih21-findings">
      <h3 aria-live="polite">
        {largest === 0
          ? t('两组的五项均值取整后相同', 'The five rounded averages match')
          : t('与 A 组相比，B 组' + finding, 'Group B has ' + finding + ' than A')}
      </h3>
      <table aria-label={t('五项画面特征对比', 'Five visual traits compared')}>
        <thead>
          <tr>
            <th scope="col">{t('平均百分位', 'Mean percentile')}</th>
            <th scope="col">A</th>
            <th scope="col">B</th>
            <th scope="col">B − A</th>
          </tr>
        </thead>
        <tbody>
          {names.map((label, i) => (
            <tr key={label} data-high={largest > 0 && Math.abs(delta[i]) === largest}>
              <th scope="row">{label}</th>
              <td>{a[i]}</td>
              <td>{b[i]}</td>
              <td>
                <span className="ih21-meter" aria-hidden>
                  <i
                    style={{
                      width: Math.abs(delta[i]) / 2 + '%',
                      left: 50 + Math.min(0, delta[i]) / 2 + '%',
                    }}
                  />
                </span>
                {delta[i] > 0 ? '+' : ''}
                {delta[i]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function InsightHistory(props: Props) {
  // Changing the report's photo scope starts a fresh comparison. In particular,
  // a sample grouping cannot survive switching to a personal album.
  const key =
    (props.guest ? 'sample' : 'local') + props.photos.map((p) => p.id + '@' + p.at).join(',')
  return <ComparePeriods key={key} {...props} />
}

function ComparePeriods({ zh, photos, guest, study, onSummary }: Props) {
  const t = words(zh)
  const days = useMemo(() => (guest ? [] : importPeriods(photos, 'day')), [photos, guest])
  const months = useMemo(() => (guest ? [] : importPeriods(photos, 'month')), [photos, guest])
  const [mode, modeTo] = useState<Mode>(
    months.length > 1 ? 'month' : days.length > 1 ? 'day' : 'manual',
  )
  const [range, choose] = useState({ a: '', b: '' })
  const [assignment, assignPhotos] = useState(() => alternating(photos))
  const [editing, edit] = useState(false)
  const manual = mode === 'manual'
  const periods = manual ? [] : mode === 'month' ? months : days
  const pair = useMemo(
    () =>
      manual
        ? manualSelection(photos, assignment)
        : dateSelection(mode === 'month' ? months : days, range.a, range.b),
    [manual, photos, assignment, mode, months, days, range],
  )
  const complete = pair && pair.first.length && pair.second.length ? pair : null
  const sent = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!onSummary) return
    const signature = complete
      ? JSON.stringify([
          complete.a,
          complete.b,
          complete.first.map((p) => p.id),
          complete.second.map((p) => p.id),
        ])
      : 'empty'
    if (sent.current === signature) return
    sent.current = signature
    onSummary(complete)
  }, [onSummary, complete])
  const overview = useMemo(
    () => (pair ? [signals(pair.first), signals(pair.second)] : null),
    [pair],
  )
  const unknown = photos.length - days.reduce((sum, r) => sum + r.photos.length, 0)
  const options: Mode[] = months.length > 1 ? ['month', 'day', 'manual'] : ['day', 'manual']
  const note = guest
    ? t(
        '样片没有导入记录。可手动分成两组，对照配色和构图。',
        'Samples have no import dates. Compare two groups by color and composition.',
      )
    : days.length < 2
      ? days.length
        ? t(
            '目前只有一个导入日。先对比两组画面，跨日导入后可查看时间变化。',
            'Only one import day so far. Compare groups now or return after importing on another day.',
          )
        : t(
            '没有可用的导入日期，可以手动分组对比。',
            'No import dates available. Compare two groups instead.',
          )
      : manual
        ? t(
            '可以按自己的想法分组，看看两组画面的配色和构图有何不同。',
            'Group photos to explore differences in color and composition.',
          )
        : t(
            '按本地导入日期分组，拍摄日期不参与统计。',
            'Grouped by local import date. Capture dates are not used.',
          )
  return (
    <div className="ih21">
      <div className="ih21-line">
        <h2>{t('时间变化', 'Over time')}</h2>
        {days.length > 1 && (
          <div role="group" aria-label={t('对比方式', 'Comparison method')} className="ih21-switch">
            {options.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={mode === v}
                onClick={() => {
                  if (mode === v) return
                  modeTo(v)
                  choose({ a: '', b: '' })
                  edit(false)
                }}
              >
                {v === 'month'
                  ? t('按月', 'Monthly')
                  : v === 'day'
                    ? t('按日', 'Daily')
                    : t('手动分组', 'Groups')}
              </button>
            ))}
          </div>
        )}
      </div>
      {photos.length < 2 || !pair || !overview ? (
        <p className="ih21-note">
          {t('至少选择两张照片才能分组对比。', 'Select two or more photos to compare groups.')}
        </p>
      ) : (
        <>
          <div className="ih21-line ih21-intro">
            <p>
              {note}
              {!guest &&
                unknown > 0 &&
                ' ' +
                  t(
                    unknown + ' 张缺少有效日期，仅用于手动分组。',
                    photoCount(unknown, zh) +
                      (unknown === 1 ? ' has' : ' have') +
                      ' no date. These photos only appear in manual groups.',
                  )}
            </p>
            {manual && (
              <button
                type="button"
                className="ih21-adjust"
                aria-expanded={editing}
                onClick={() => edit(!editing)}
              >
                <SlidersHorizontal aria-hidden />
                {editing ? t('完成分组', 'Done') : t('调整分组', 'Edit groups')}
              </button>
            )}
          </div>
          {manual && editing && (
            <GroupEditor
              zh={zh}
              photos={photos}
              groups={assignment}
              set={assignPhotos}
              study={study}
            />
          )}
          {periods.length > 2 && (
            <PeriodStrip periods={periods} pair={pair} zh={zh} choose={choose} />
          )}
          <div className="ih21-diptych">
            {sides.map((slot) => (
              <Group
                key={slot + mode}
                slot={slot}
                summary={overview[slot === 'A' ? 0 : 1]}
                photos={slot === 'A' ? pair.first : pair.second}
                zh={zh}
                study={study}
                periods={periods}
                choice={slot === 'A' ? pair.a : pair.b}
                earliest={pair.a}
                select={(key) =>
                  choose(slot === 'A' ? { a: key, b: pair.b } : { a: pair.a, b: key })
                }
              />
            ))}
            {complete && <Deltas zh={zh} a={overview[0].axes} b={overview[1].axes} />}
          </div>
          <p className="ih21-note">
            {!complete
              ? t(
                  'A、B 两组各选至少一张照片后即可比较。',
                  'Select at least one photo for each group to compare.',
                )
              : manual
                ? t(
                    '默认交替分组。A、B 表示两组照片，不代表时间先后。',
                    'Photos alternate between A and B by default. The groups have no time order.',
                  )
                : t(
                    '只比较所选时段的照片，导入数量和主题都会影响结果。',
                    'Only the two selected periods are compared. Photo counts and subjects may differ.',
                  )}
          </p>
        </>
      )}
    </div>
  )
}
