import { importPeriods } from './insightHistory'
import { signals, type InsightSignals } from './insightSignals'
import { asSignals, sameSelection, type StyleRecord } from './styleArchive'
import { styleIdentity } from './styleIdentity'
import { axisNames, type Scope } from './photoInsights'
import type { PersonalPhoto } from './photoTypes'
import { dateKey } from './calendar'

export type Series = 'archive' | 'month' | 'day' | 'demo'
export type Stage = {
  key: string
  stamp: string
  data: InsightSignals
  scope: Scope
  kind: Series | 'current'
  record?: StyleRecord
}
export type Ends = { a: string; b: string }

function time(at: number) {
  const d = new Date(at)
  return (
    dateKey(at) +
    ' ' +
    [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':')
  )
}
// Imported backups may be unordered. A tie in timestamps retains insertion order.
export function historyRows(records: StyleRecord[]): Stage[] {
  return records
    .slice()
    .sort((a, b) => a.at - b.at)
    .map((record) => ({
      key: record.id,
      stamp: time(record.at),
      data: asSignals(record),
      scope: record.scope,
      record,
      kind: 'archive',
    }))
}
export function withCurrent(
  records: StyleRecord[],
  current: InsightSignals,
  scope: Scope,
): Stage[] {
  const list = historyRows(records)
  const last = list.at(-1)?.record
  if (current.count && current.palette.length && !(last && sameSelection(last, current)))
    list.push({ key: 'live', stamp: '', data: current, scope, kind: 'current' })
  return list
}
export function periods(photos: PersonalPhoto[], kind: 'day' | 'month'): Stage[] {
  return importPeriods(photos, kind).map((g) => ({
    key: kind + g.key,
    kind,
    stamp: g.key,
    scope: 'picked',
    data: signals(g.photos),
  }))
}
// Public samples have no timestamps. Arrange disjoint groups by relative
// warmth for the interactive example, never as fictitious dated records.
export function studyGroups(photos: PersonalPhoto[]): Stage[] {
  const rows = photos
    .slice()
    .sort((a, b) => a.visual.raw[1] - b.visual.raw[1] || a.id.localeCompare(b.id))
  const count = rows.length >= 9 ? 3 : rows.length >= 2 ? 2 : rows.length
  return Array.from({ length: count }, (_, i) => ({
    key: 'sample' + i,
    stamp: '',
    scope: 'picked',
    kind: 'demo',
    data: signals(
      rows.slice(
        Math.floor((i * rows.length) / count),
        Math.floor(((i + 1) * rows.length) / count),
      ),
    ),
  }))
}
export function pairAt(list: Stage[], ends?: Ends) {
  const b = Math.max(
    0,
    list.findIndex((s) => s.key === ends?.b),
  )
  const a = list.findIndex((s) => s.key === ends?.a)
  if (list.length < 2) return { left: undefined, right: list[0] as Stage | undefined }
  if (a >= 0 && a < b && list[b]?.key === ends?.b) return { left: list[a], right: list[b] }
  return { left: list[0], right: list.at(-1) }
}
export function focusStage(rows: Stage[], key: string): Ends | undefined {
  const i = rows.findIndex((r) => r.key === key)
  if (i < 0 || rows.length < 2) return
  const end = Math.max(1, i)
  return { a: rows[end - 1].key, b: rows[end].key }
}
export function stageLabel(s: Stage, zh: boolean, ordinal: number) {
  const name = styleIdentity(s.data, zh)?.name ?? ''
  const when =
    s.kind === 'demo'
      ? (zh ? '样片组 ' : 'Sample ') + ordinal
      : s.kind === 'current'
        ? zh
          ? '当前选图'
          : 'Current selection'
        : s.stamp
  return s.record ? [s.record.title || name, when].join(' · ') : [when, name].join(' · ')
}
// A day or month can duplicate the latest save. Resume that plan, since
// the archive cannot save consecutive snapshots with identical statistics.
export function practiceRecord(stage: Stage, records: StyleRecord[]) {
  if (stage.kind === 'archive') return stage.record
  if (stage.kind !== 'day' && stage.kind !== 'month') return
  const latest = historyRows(records).at(-1)?.record
  if (latest && sameSelection(latest, stage.data)) return latest
}
export function movement(a: InsightSignals, b: InsightSignals, zh: boolean) {
  const delta = b.axes.map((v, i) => v - a.axes[i])
  const biggest = delta.reduce((k, v, i) => (Math.abs(v) > Math.abs(delta[k]) ? i : k), 0)
  const change = delta[biggest]
  const subject = axisNames(zh)[biggest]
  const phrase = zh
    ? [
        ['颜色更柔和', '颜色更鲜明'],
        ['色调更冷', '色调更暖'],
        ['画面更暗', '画面更亮'],
        ['细节更少', '细节更丰富'],
        ['明暗分布更不对称', '左右明暗更对称'],
      ]
    : [
        ['Softer colors', 'More vivid colors'],
        ['Cooler tones', 'Warmer tones'],
        ['Darker frames', 'Brighter frames'],
        ['Less detail', 'More detail'],
        ['Less symmetric light', 'More symmetric light'],
      ]
  const score = Math.abs(change)
  const title =
    score < 5 ? (zh ? '五项特征相近' : 'Very similar traits') : phrase[biggest][change > 0 ? 1 : 0]
  const text =
    score === 0
      ? zh
        ? '两组的五项平均百分位均相同。'
        : 'Both groups have identical mean percentiles across all five traits.'
      : zh
        ? subject +
          '变化最明显，从第 ' +
          a.axes[biggest] +
          ' 百分位' +
          (change > 0 ? '升至' : '降至') +
          '第 ' +
          b.axes[biggest] +
          ' 百分位。'
        : subject +
          ' changed most, from ' +
          a.axes[biggest] +
          ' to ' +
          b.axes[biggest] +
          ' on the gallery percentile scale.'
  return { title, text, delta, biggest }
}
export function progress(done: number[], step: number) {
  if (!Number.isInteger(step) || step < 0 || step > 2) return done
  return done.includes(step) ? done.filter((v) => v !== step) : [...done, step].sort()
}
