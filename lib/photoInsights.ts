import { oklab } from './colorMatch'
import { shares, signals, type InsightSignals, type SignalTone } from './insightSignals'
import { comparison, type CompareSource } from './insightCompare'
import { historySummary, type HistorySelection } from './insightHistory'
import type { PersonalPhoto } from './photoTypes'
import type { PosterData } from './insightPoster'

export type Scope = 'all' | 'likes' | 'picked' | 'album' | 'cooler' | 'warmer'
export const scopeName = (s: Scope, zh: boolean) =>
  ({
    all: ['全部照片', 'All photos'],
    likes: ['喜欢', 'Favorites'],
    picked: ['所选照片', 'Selection'],
    album: ['单个相册', 'One album'],
    cooler: ['较冷的照片', 'Cooler photos'],
    warmer: ['较暖的照片', 'Warmer photos'],
  })[s][zh ? 0 : 1]
export const sourceName = (s: CompareSource, zh: boolean) =>
  ({
    selected: ['测试选图', 'Test picks'],
    saved: ['馆藏收藏', 'Saved works'],
    catalog: ['可见馆藏', 'Visible gallery'],
  })[s][zh ? 0 : 1]
export const formatName = (zh: boolean) =>
  zh ? ['横幅', '竖幅', '近方形'] : ['Landscape', 'Portrait', 'Square']
export const axisNames = (zh: boolean) =>
  zh
    ? ['饱和度', '冷暖', '亮度', '细节', '明暗对称度']
    : ['Saturation', 'Warmth', 'Brightness', 'Detail', 'Light symmetry']

export function scoped(photos: PersonalPhoto[], scope: Scope, selection: string[], album: string) {
  if (scope === 'all') return photos
  if (scope === 'likes') return photos.filter((p) => p.favorite)
  if (scope === 'album') return album ? photos.filter((p) => p.album === album) : []
  if (scope === 'cooler' || scope === 'warmer') {
    const ordered = photos
      .slice()
      .sort((a, b) => a.visual.raw[1] - b.visual.raw[1] || a.id.localeCompare(b.id))
    const count = Math.floor(photos.length / 2)
    if (count < 3 || ordered[0].visual.raw[1] === ordered.at(-1)!.visual.raw[1]) return []
    // Leave the median out of odd-sized selections, and preserve import order.
    const range = new Set(scope === 'cooler' ? ordered.slice(0, count) : ordered.slice(-count))
    return photos.filter((p) => range.has(p))
  }
  const set = new Set(selection)
  return photos.filter((p) => set.has(p.id))
}

export function toneName(hex: string, zh: boolean) {
  const [l, a, b] = oklab(hex),
    chroma = Math.hypot(a, b),
    angle = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360
  const t = (cn: string, en: string) => (zh ? cn : en)
  if (l < 0.125) return t('墨黑', 'Ink black')
  if (chroma < 0.01) {
    if (l > 0.938) return t('柔白', 'Soft white')
    if (l > 0.76) return t('浅灰', 'Pale gray')
    if (l > 0.5) return t('中灰', 'Mid gray')
    return t('炭灰', 'Charcoal')
  }
  if (chroma < 0.029) {
    if (angle >= 155 && angle < 305) return t('蓝灰', 'Blue gray')
    if (angle >= 110 && angle < 155) return t('灰绿', 'Sage gray')
    if (angle >= 305 || angle < 24) return t('粉灰', 'Rose gray')
    return t('暖灰', 'Warm gray')
  }
  if (angle >= 32 && angle < 93 && chroma < 0.13) {
    if (l < 0.42) return t('深棕', 'Dark brown')
    if (l < 0.68) return t('棕褐', 'Umber')
    return t('米色', 'Beige')
  }
  if (angle >= 340 || angle < 32) return l > 0.73 ? t('粉红', 'Pink') : t('红色', 'Red')
  if (angle < 48) return l < 0.62 ? t('砖红', 'Brick red') : t('橘红', 'Vermilion')
  if (angle < 78) return t('橙色', 'Orange')
  if (angle < 112) return t('黄色', 'Yellow')
  if (angle < 158) return t('绿色', 'Green')
  if (angle < 220) return l < 0.45 ? t('深青', 'Deep teal') : t('青色', 'Teal')
  if (angle < 289) return l < 0.45 ? t('深蓝', 'Deep blue') : t('蓝色', 'Blue')
  return t('紫色', 'Violet')
}

// Look for one distinct photo per color. Only use contributors to that color.
export function coverIds(palette: SignalTone[]) {
  const assigned = new Map<string, number>()
  function choose(i: number, visited: Set<string>): boolean {
    for (const id of palette[i].ids) {
      if (visited.has(id)) continue
      visited.add(id)
      const prev = assigned.get(id)
      if (prev === undefined || choose(prev, visited)) {
        assigned.set(id, i)
        return true
      }
    }
    return false
  }
  for (let i = palette.length - 1; i >= 0; i--) choose(i, new Set())
  const ids = palette.map(() => '')
  for (const [id, i] of assigned) ids[i] = id
  return ids.map((id, i) => id || palette[i].ids[0])
}

export function lightPattern(light: number[], zh: boolean) {
  const average = (ids: number[]) =>
    ids.reduce((total, i) => total + (light[i] || 0), 0) / ids.length
  const x = average([3, 7, 11, 15]) - average([0, 4, 8, 12])
  const y = average([12, 13, 14, 15]) - average([0, 1, 2, 3])
  const c = average([5, 6, 9, 10]) - average([0, 1, 2, 3, 4, 7, 8, 11, 12, 13, 14, 15])
  const max = Math.max(Math.abs(x), Math.abs(y), Math.abs(c))
  const t = (cn: string, en: string) => (zh ? cn : en)
  if (max < 0.035) return t('整体明暗较均匀', 'Even light across the frame')
  if (max === Math.abs(c))
    return c > 0
      ? t('画面中央更亮', 'Brighter in the center')
      : t('四周比中央更亮', 'Brighter around the edges')
  if (max === Math.abs(y))
    return y > 0
      ? t('画面下方更亮', 'Brighter at the bottom')
      : t('画面上方更亮', 'Brighter at the top')
  return x > 0
    ? t('画面右侧更亮', 'Brighter on the right')
    : t('画面左侧更亮', 'Brighter on the left')
}

export function formatCounts(s: InsightSignals) {
  return [s.formats.landscape.length, s.formats.portrait.length, s.formats.square.length]
}
export function focusSummary(s: InsightSignals, zh: boolean) {
  const counts = formatCounts(s)
  const max = Math.max(...counts)
  const labels = formatName(zh)
  const i = counts.indexOf(max)
  if (!max || counts.filter((n) => n === max).length > 1)
    return zh ? '多种画幅并列' : 'A mix of formats'
  if (s.count === 1) return labels[i]
  return zh
    ? labels[i] + '最多，' + s.count + ' 张中有 ' + max + ' 张'
    : labels[i] + ' leads with ' + max + ' of ' + s.count
}

export function summaryData(
  photos: PersonalPhoto[],
  s: InsightSignals,
  zh: boolean,
  guest: boolean,
  scope: Scope,
  source: CompareSource,
  ids: string[],
  period: HistorySelection | null,
): PosterData {
  const percents = shares(s.palette)
  const { axes, count } = comparison(s.axes, ids)
  const set = new Set(photos.map((p) => p.id))
  const idsInGroups = period ? [...period.first, ...period.second].map((p) => p.id) : []
  // Ignore stale period selections after filter changes. Only the resulting aggregates
  // reach the two download formats. No dynamic title, album name, paths or photo IDs.
  const valid =
    period &&
    period.first.length &&
    period.second.length &&
    new Set(idsInGroups).size === idsInGroups.length &&
    idsInGroups.every((id) => set.has(id)) &&
    (period.manual || (!guest && [period.a, period.b].every((d) => /^\d{4}-\d\d(-\d\d)?$/.test(d))))
  const history =
    period && valid
      ? (() => {
          const groups = [signals(period.first), signals(period.second)]
          const palettes = groups.map(({ palette }) => {
            const values = shares(palette)
            return palette.map((c, i) => c.hex.toUpperCase() + ' ' + values[i] + '%').join(' · ')
          })
          return {
            palettes,
            a: period.manual ? 'A' : period.a,
            b: period.manual ? 'B' : period.b,
            first: groups[0].axes,
            second: groups[1].axes,
            n1: period.first.length,
            n2: period.second.length,
            manual: period.manual,
          }
        })()
      : null
  return {
    zh,
    guest,
    count: s.count,
    scope: scopeName(scope, zh),
    colors: s.palette.map(({ hex }, i) => ({
      hex: hex.toUpperCase(),
      share: percents[i],
      name: toneName(hex, zh),
    })),
    formats: formatCounts(s),
    light: s.light,
    symmetry: s.symmetry.length,
    detail: s.detail.length,
    axes: s.axes,
    target: { name: sourceName(source, zh), count, axes },
    history,
    days: guest ? 0 : historySummary(photos).days,
  }
}

export function insightText(report: PosterData) {
  const {
    zh,
    guest,
    count,
    scope,
    colors,
    formats,
    light,
    symmetry,
    detail,
    axes,
    target,
    history,
    days,
  } = report
  const t = (cn: string, en: string) => (zh ? cn : en)
  const delta = (value: number) => (value > 0 ? '+' : '') + value
  const line = (cells: (string | number)[]) => '| ' + cells.join(' | ') + ' |'
  const labels = axisNames(zh)
  const percents = shares(formats.map((share) => ({ share })))
  const rows = [
    '# TasteDNA · ' + t('个人审美洞察', 'Photo insights'),
    '',
    (guest ? t('公开样片示例', 'Public sample report') : t('个人图库', 'My photos')) +
      ' · ' +
      scope +
      ' · ' +
      count +
      t(' 张', count === 1 ? ' photo' : ' photos') +
      (!guest ? ' · ' + days + t(' 个导入日', days === 1 ? ' import day' : ' import days') : ''),
    '',
    t(
      '结果仅描述本次选图，少量照片的表现可能随单张照片变化。',
      'This describes the selected group. Small samples may shift with a single image.',
    ),
    '',
    '## ' + t('配色偏好', 'Color palette'),
    '',
    ...colors.map((c) => '- ' + c.name + ' · ' + c.hex + ' · ' + c.share + '%'),
    '',
    t(
      '按照片内色块面积估算相近色系占比，每张照片等权。',
      'Color coverage estimates use the area of related swatches. Each photo has equal weight.',
    ),
    '',
    '## ' + t('画面构图', 'Composition'),
    '',
    formats.map((n, i) => formatName(zh)[i] + ' ' + n + ' (' + percents[i] + '%)').join(' · '),
    '',
    lightPattern(light, zh) + t('。', '.'),
    '',
    t(
      '左右明暗对称度位于馆藏前四分之一的照片有 ' +
        symmetry +
        ' 张，细节丰富度位于前四分之一的有 ' +
        detail +
        ' 张。',
      symmetry +
        ' photos fall in the top quarter for light symmetry and ' +
        detail +
        ' for detail.',
    ),
    '',
    '## ' + t('选图对照', 'Visual comparison'),
    '',
    target.count
      ? target.name + ' · ' + target.count + t(' 件', target.count === 1 ? ' work' : ' works')
      : target.name + ' · ' + t('暂无可对照的作品。', 'No works available.'),
    '',
    line([
      t('维度', 'Trait'),
      t('本组选图', 'Photos'),
      target.name,
      t('照片减参照', 'Photos minus reference'),
    ]),
    '| --- | ---: | ---: | ---: |',
    ...labels.map((label, i) =>
      line([
        label,
        axes[i],
        target.axes[i] ?? '—',
        target.count ? delta(axes[i] - target.axes[i]) : '—',
      ]),
    ),
    '',
    t(
      '每张图与 608 件馆藏比较后取平均百分位，范围 0–100。测试选图仅计最近一次已完成测试中选择且仍可见的作品，重复作品只计一次。',
      'Scores are mean percentiles against 608 works, from 0 to 100. Test picks include unique visible works positively selected in the latest completed test.',
    ),
    '',
    '## ' + t('时间与分组', 'Time and groups'),
    '',
  ]
  if (history) {
    const h = history
    rows.push(
      h.manual
        ? t('手动分组对比，两组无时间先后。', 'Manual groups have no chronological order.')
        : t(
            '按导入时间分组。拍摄日期未保留。',
            'Grouped by import date. Capture dates are not retained.',
          ),
      '',
      ...(h.palettes
        ? ['- ' + h.a + ' · ' + h.palettes[0], '- ' + h.b + ' · ' + h.palettes[1], '']
        : []),
      line([
        t('维度', 'Trait'),
        h.a + ' (' + h.n1 + ')',
        h.b + ' (' + h.n2 + ')',
        t('后列减前列', 'Right minus left'),
      ]),
      '| --- | ---: | ---: | ---: |',
      ...labels.map((label, i) =>
        line([label, h.first[i], h.second[i], delta(h.second[i] - h.first[i])]),
      ),
    )
  } else rows.push(t('当前没有两组可比较的照片。', 'No pair of groups is selected.'))
  return rows.join('\n') + '\n'
}
