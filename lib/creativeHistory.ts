import { canvasVersion, parseMood, versionLimit, type Project, type Timeline } from './moodProject'
import type { Layer, Mood, Note } from './moodTypes'

// Canvas snapshots are canonical, detached copies. Property insertion order can
// otherwise make a freshly loaded document appear different from the original.
function equal(a: Mood, b: Mood) {
  return JSON.stringify(parseMood(a)) === JSON.stringify(parseMood(b))
}

export function checkpoint(project: Project, label: string, at: number): Project {
  const snapshot = canvasVersion({ doc: project.doc, label, at })
  const versions = project.versions ?? []
  const matches = versions[0] && equal(versions[0].doc, snapshot.doc)
  return {
    ...project,
    at,
    versions: [snapshot, ...versions.slice(matches ? 1 : 0)].slice(0, versionLimit),
  }
}

export function revise(project: Project, doc: Mood, label: string, at: number): Project {
  const next = canvasVersion({ doc, label, at }).doc
  if (equal(project.doc, next)) return project
  const latest = project.versions?.[0]
  // A named checkpoint immediately before an edit takes precedence over the
  // automatic label. Restoring a snapshot still keeps the displaced draft.
  const saved = latest && equal(latest.doc, project.doc) ? project : checkpoint(project, label, at)
  return { ...saved, at, doc: next }
}

export function editDraft(
  project: Project,
  before: Timeline,
  doc: Mood,
  zh: boolean,
  at: number,
): Project {
  // start() is the only point where both stacks are empty. Undoing to the
  // beginning of a visit keeps the redo stack, so branching won't checkpoint twice.
  if (!before.past.length && !before.future.length)
    return revise(project, doc, zh ? '本次编辑前' : 'Before editing', at)
  return { ...project, at, doc }
}

const papers = {
  landscape: ['横版', 'landscape'],
  portrait: ['竖版', 'portrait'],
  square: ['方形', 'square'],
}
const layouts = {
  editorial: ['杂志', 'editorial'],
  grid: ['网格', 'grid'],
  collage: ['拼贴', 'collage'],
}
function excerpt(text: string) {
  const chars = Array.from(text.trim().replace(/\s+/gu, ' '))
  return chars.slice(0, 20).join('') + (chars.length > 20 ? '…' : '')
}
const slot = (layer: Layer) => layer.kind + '-' + layer.key
const color = (hex: string) => hex.toUpperCase()

export function differences(a: Mood, b: Mood, zh: boolean): string[] {
  const result: string[] = []
  const l = zh ? 0 : 1
  const t = (cn: string, en: string) => (zh ? cn : en)
  const add = (cn: string, en: string) => result.push(t(cn, en))
  const changed = (term: string, old: string, next: string) => {
    if (old === next) result.push(zh ? term + '已修改' : term + ' changed')
    else
      add(
        term + '从「' + old + '」改为「' + next + '」',
        term + ' changed from “' + old + '” to “' + next + '”',
      )
  }
  if (a.title !== b.title) changed(t('项目名', 'Project name'), excerpt(a.title), excerpt(b.title))
  if (a.paper !== b.paper) changed(t('画幅', 'Canvas'), papers[a.paper][l], papers[b.paper][l])
  if (a.layout !== b.layout)
    changed(t('布局', 'Layout'), layouts[a.layout][l], layouts[b.layout][l])
  if (color(a.bg) !== color(b.bg)) changed(t('底色', 'Background'), color(a.bg), color(b.bg))
  if (!a.swatches && b.swatches) add('启用了自定义色板', 'Applied a custom palette')
  else if (a.swatches && !b.swatches) add('恢复了自动提色', 'Restored automatic colors')
  else if (a.swatches && b.swatches) {
    const n = a.swatches.filter((hex, i) => color(hex) !== color(b.swatches![i])).length
    if (n)
      add(
        '更改了 ' + n + ' 个色板颜色',
        'Changed ' + n + ' palette ' + (n === 1 ? 'color' : 'colors'),
      )
  }
  const before = new Map(a.layers.map((layer) => [slot(layer), layer]))
  const after = new Map(b.layers.map((layer) => [slot(layer), layer]))
  const previousOrder = [...before.keys()].filter((k) => after.has(k))
  const newOrder = [...after.keys()].filter((k) => before.has(k))
  const removed = before.size - previousOrder.length,
    added = after.size - newOrder.length
  if (added)
    add('新增 ' + added + ' 个图层', 'Added ' + added + (added === 1 ? ' layer' : ' layers'))
  if (removed)
    add(
      '移除 ' + removed + ' 个图层',
      'Removed ' + removed + (removed === 1 ? ' layer' : ' layers'),
    )
  if (previousOrder.some((k, i) => k !== newOrder[i])) add('调整了图层顺序', 'Changed layer order')
  let images = 0,
    crops = 0,
    geometry = 0,
    locks = 0,
    type = 0,
    inks = 0
  const copy: [Note, Note][] = []
  for (const layer of b.layers) {
    const prev = before.get(slot(layer))
    if (!prev) continue
    if (layer.x !== prev.x || layer.y !== prev.y || layer.w !== prev.w || layer.h !== prev.h)
      geometry++
    if (layer.locked !== prev.locked) locks++
    if (layer.kind === 'image' && prev.kind === 'image') {
      if (layer.id !== prev.id) images++
      if (layer.zoom !== prev.zoom || layer.fx !== prev.fx || layer.fy !== prev.fy) crops++
    }
    if (layer.kind === 'text' && prev.kind === 'text') {
      if (prev.text !== layer.text) copy.push([prev, layer])
      if (
        prev.font !== layer.font ||
        prev.serif !== layer.serif ||
        prev.bold !== layer.bold ||
        prev.align !== layer.align
      )
        type++
      if (color(prev.color) !== color(layer.color)) inks++
    }
  }
  if (images)
    add(
      '替换了 ' + images + ' 张图片',
      'Replaced ' + images + (images === 1 ? ' image' : ' images'),
    )
  if (crops)
    add(
      '调整了 ' + crops + ' 张图片的裁切或焦点',
      'Adjusted crop or focus on ' + crops + (crops === 1 ? ' image' : ' images'),
    )
  if (copy.length === 1) {
    const [old, next] = copy[0]
    const term =
      old.key === 'headline'
        ? t('标题', 'Title')
        : old.key === 'subtitle'
          ? t('副标题', 'Subtitle')
          : t('文案', 'Copy')
    changed(term, excerpt(old.text), excerpt(next.text))
  } else if (copy.length)
    add('修改了 ' + copy.length + ' 段文案', 'Edited ' + copy.length + ' text blocks')
  if (type)
    add(
      '调整了 ' + type + ' 处文字排版',
      'Changed typography in ' + type + (type === 1 ? ' text block' : ' text blocks'),
    )
  if (inks)
    add(
      '更改了 ' + inks + ' 处文字颜色',
      'Changed text color in ' + inks + (inks === 1 ? ' block' : ' blocks'),
    )
  if (geometry)
    add(
      '调整了 ' + geometry + ' 个图层的位置或尺寸',
      'Moved or resized ' + geometry + (geometry === 1 ? ' layer' : ' layers'),
    )
  if (locks)
    add(
      '更改了 ' + locks + ' 个图层的锁定状态',
      'Changed locking on ' + locks + (locks === 1 ? ' layer' : ' layers'),
    )
  return result
}
