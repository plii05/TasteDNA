import { byId } from './studioGallery'
import { bodySerif, titleSerif, type Kit } from './brandTypes'
import { contrast, readable } from './brandEngine'
import { newNote, newPicture, strip } from './moodProject'
import type { Mood, Note, Rect } from './moodTypes'

type Pair = [string, string]
export type Template = {
  id: string
  kind: 'poster' | 'social' | 'magazine'
  name: Pair
  ids: string[]
  title: Pair
  subtitle: Pair
}

export const templates: Template[] = [
  {
    id: 'ridge',
    kind: 'poster',
    name: ['山脊余晖', 'Alpine Light'],
    ids: ['p11870'],
    title: ['山有余晖', 'Afterglow'],
    subtitle: ['暮色漫过最后一道山脊', 'Dusk on the last ridge'],
  },
  {
    id: 'citrus',
    kind: 'social',
    name: ['果色实验', 'Citrus Study'],
    ids: ['p18539', 'p25024'],
    title: ['盛夏切片', 'Sun Slice'],
    subtitle: ['把阳光切开，盛进盘子里', 'A plateful of sunshine'],
  },
  {
    id: 'atrium',
    kind: 'magazine',
    name: ['光的秩序', 'Gallery Journal'],
    ids: ['a24439', 'a10461', 'a7345'],
    title: ['光的秩序', 'Daylight'],
    subtitle: ['沿着光，读一座建筑', 'Architecture in light'],
  },
  {
    id: 'neon',
    kind: 'poster',
    name: ['霓虹街景', 'Neon Streets'],
    ids: ['a11893', 'p4572', 'a14802'],
    title: ['雨夜放映', 'Night Shift'],
    subtitle: ['雨里的城市，在玻璃上重映', 'The city plays again on wet glass'],
  },
  {
    id: 'rouge',
    kind: 'social',
    name: ['绯红双联', 'Crimson Diptych'],
    ids: ['f4419', 'p50007'],
    title: ['绯红', 'Rouge'],
    subtitle: ['从丝绒到花瓣，红的两种质地', 'Velvet and petals in two shades of red'],
  },
  {
    id: 'shore',
    kind: 'magazine',
    name: ['潮汐画报', 'Coastal Press'],
    ids: ['f22312', 'p870', 'p7523'],
    title: ['沿岸漫游', 'Adrift'],
    subtitle: ['沙滩上留下的脚印', 'After low tide'],
  },
  {
    id: 'bloom',
    kind: 'poster',
    name: ['花卉图鉴', 'Botanical Print'],
    ids: ['p6745', 'p7652'],
    title: ['花信', 'In Bloom'],
    subtitle: ['一枝玫瑰与早春的玉兰', 'A rose and a spring magnolia'],
  },
  {
    id: 'room',
    kind: 'social',
    name: ['窗边小景', 'Window Seat'],
    ids: ['s50021', 's50003', 's50098'],
    title: ['日光室', 'Sunroom'],
    subtitle: ['午后，房间里只有光在移动', 'Only the light moves this afternoon'],
  },
  {
    id: 'postcard',
    kind: 'magazine',
    name: ['南方来信', 'Travel Letters'],
    ids: ['a24917', 'a24919', 'a24622', 'a11965'],
    title: ['南方假日', 'Postcards'],
    subtitle: ['借一片蓝天，寄给远方的你', 'Sending you a piece of blue sky'],
  },
]

// All coordinates are in native Mood paper units. Photo frames expand into
// the adjacent column or row when the user brings fewer images than the sample.
type Frame = [x: number, y: number, w: number, h: number]
type TextFrame = [...Frame, maxFont: number]
type Composition = {
  bg: string
  swatches: [string, string, string, string, string] // headline, caption, three accents
  serif: boolean
  align: 'left' | 'center'
  photos: Frame[]
  headline: TextFrame
  subtitle: TextFrame
  strip: Frame
}

// Removing a picture also removes its gutter. A third image splits the
// right column only, preserving the lead photo's aspect ratio.
function split(box: Frame, count: number, axis: 'x' | 'y', at: number, gap: number): Frame[] {
  if (count <= 0) return []
  if (count === 1) return [box]
  const [x, y, w, h] = box
  if (axis === 'y')
    return [
      [x, y, w, at],
      [x, y + at + gap, w, h - at - gap],
    ]
  return [
    [x, y, at, h],
    [x + at + gap, y, w - at - gap, h],
  ]
}
function triptych(box: Frame, count: number, left: number, top: number, gap: number): Frame[] {
  const [lead, side] = split(box, count, 'x', left, gap)
  return side ? [lead, ...split(side, count - 1, 'y', top, gap)] : [lead]
}

const compositions: Record<string, (count: number) => Composition> = {
  ridge: () => ({
    bg: '#fff6e7',
    swatches: ['#102f3d', '#874428', '#e58553', '#ffc893', '#447180'],
    serif: true,
    align: 'left',
    photos: [[0, 300, 900, 900]],
    headline: [50, 30, 800, 170, 140],
    subtitle: [54, 206, 530, 62, 34],
    strip: [617, 219, 233, 36],
  }),
  citrus: (n) => ({
    bg: '#ffeb79',
    swatches: ['#a8250e', '#552807', '#e27919', '#fff6c7', '#87a631'],
    serif: false,
    align: 'left',
    photos:
      n === 2
        ? [
            [0, 0, 574, 1080],
            [620, 554, 414, 480],
          ]
        : [[0, 0, 574, 1080]],
    headline: [620, n === 2 ? 55 : 300, 414, 164, 98],
    subtitle: [620, n === 2 ? 232 : 477, 414, 110, 36],
    strip: [620, n === 2 ? 408 : 652, 414, 82],
  }),
  atrium: (n) => ({
    bg: '#f1eee7',
    swatches: ['#232326', '#61584f', '#aaa49b', '#ded3c5', '#ad7950'],
    serif: true,
    align: 'center',
    photos: [[592, 48, 560, 804], ...split([48, 48, 510, 302], n - 1, 'x', 280, 20)],
    headline: [48, n === 1 ? 274 : 455, 510, 158, 105],
    subtitle: [48, n === 1 ? 443 : 624, 510, 80, 38],
    strip: [208, n === 1 ? 570 : 751, 190, 32],
  }),
  neon: (n) => ({
    bg: '#081b27',
    swatches: ['#b1f8ee', '#ff9956', '#20758b', '#304250', '#e5532f'],
    serif: false,
    align: 'left',
    photos: triptych([38, 215, 824, 812], n, 518, 271, 18),
    headline: [38, 30, 824, 163, 132],
    subtitle: [38, 1050, 560, 116, 33],
    strip: [643, 1085, 219, 46],
  }),
  rouge: (n) => ({
    bg: '#79001e',
    swatches: ['#fff2e8', '#f4b59c', '#dc2341', '#350710', '#ac0016'],
    serif: true,
    align: 'center',
    photos: split([0, 0, 1080, 707], n, 'x', 518, 0),
    headline: [50, 737, 980, 162, 140],
    subtitle: [50, 909, 980, 76, 40],
    strip: [405, 1011, 270, 29],
  }),
  shore: (n) => {
    const x = n === 1 ? 646 : 528,
      y = n === 1 ? 247 : 463
    const width = [505, 620, 343][n - 1]
    return {
      bg: '#084b50',
      swatches: ['#f6f5dc', '#c5e6dc', '#6eb4b3', '#f2be85', '#e27b5c'],
      serif: true,
      align: 'left',
      photos:
        n === 3
          ? [
              [0, 0, 478, 900],
              [478, 0, 722, 399],
              [902, 454, 246, 392],
            ]
          : n === 2
            ? [
                [0, 0, 478, 900],
                [478, 0, 722, 399],
              ]
            : [[0, 0, 588, 900]],
      headline: [x, y, width, 145, 114],
      subtitle: [x, y + 157, width, 105, 38],
      strip: [x, n === 1 ? 583 : 795, 240, 51],
    }
  },
  bloom: (n) => ({
    bg: '#f3dce2',
    swatches: ['#521836', '#73465d', '#ad6681', '#e8b6c8', '#727d82'],
    serif: true,
    align: 'center',
    photos: split([53, 315, 794, 818], n, 'x', 506, 23),
    headline: [53, 34, 794, 158, 133],
    subtitle: [53, 199, 794, 76, 36],
    strip: [53, 1133, 794, 28],
  }),
  room: (n) => ({
    bg: '#faf6ec',
    swatches: ['#2e3728', '#654f35', '#b78053', '#a6a887', '#eed8b6'],
    serif: false,
    align: 'left',
    photos: triptych([66, 66, 948, 650], n, 613, 313, 24),
    headline: [66, 755, 633, 152, 119],
    subtitle: [66, 919, 948, 94, 38],
    strip: [735, 801, 279, 56],
  }),
  postcard: (n) => ({
    bg: '#153e80',
    swatches: ['#ffed91', '#f3f5ff', '#95d7fb', '#e6ad54', '#ea6637'],
    serif: false,
    align: 'left',
    photos: [
      ...split([42, 42, n === 1 ? 1116 : 704, 480], n === 4 ? 2 : 1, 'x', 343, 18),
      ...split([764, 42, 394, 816], n - 1, 'y', 399, 18),
    ],
    headline: [42, 552, n === 1 ? 1116 : 704, 164, 126],
    subtitle: [42, 722, n === 1 ? 1116 : 704, 80, 38],
    strip: [42, 834, n === 1 ? 1116 : 704, 24],
  }),
}

function frame([x, y, w, h]: Frame | TextFrame): Rect {
  return { x, y, w, h }
}

// A deterministic estimate keeps the editable font the same on the server
// and client. Reserve extra room for Latin word wrapping on longer captions.
function textSize(text: string, [, , w, h, cap]: TextFrame) {
  let units = 0
  for (const c of text) {
    if (c === ' ') units += 0.34
    else if (/[a-z0-9]/.test(c) && c !== 'w' && c !== 'm') units += 0.64
    else if (/[A-Z]/.test(c) && c !== 'M' && c !== 'W') units += 0.77
    else units += 1.05
  }
  let best = Math.min(cap, w / Math.max(1, units))
  for (let rows = 2; rows <= 4; rows++) {
    const size = Math.min(cap, h / (1.24 * rows), (w * rows) / (units + (/\s/.test(text) ? 4 : 1)))
    if (size > best) best = size
  }
  return Math.max(12, Math.floor(best))
}

type Options = { ids: string[]; zh: boolean; title?: string; subtitle?: string; kit?: Kit }
const selectedIds = (ids: string[]) => [...new Set(ids)].filter((id) => Object.hasOwn(byId, id))
const copy = (s: string, limit: number) =>
  s
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, limit)
    .replace(/[\uD800-\uDBFF]$/, '')

export function makeDesign(template: Template, options: Options): Mood {
  const ids = selectedIds(options.ids).slice(0, template.ids.length)
  if (!ids.length) throw new Error('Missing artwork')
  const art = compositions[template.id](ids.length)
  const { kit, zh } = options
  const title = copy(options.title || '', 52) || template.title[zh ? 0 : 1]
  const subtitle = copy(options.subtitle ?? template.subtitle[zh ? 0 : 1], 240)
  const bg = kit?.colors[0] ?? art.bg
  const ink = readable(kit?.colors[1] ?? art.swatches[0], bg)
  const accent = kit?.colors[2] ?? art.swatches[1]
  function label(text: string, key: 'headline' | 'subtitle'): Note {
    const heading = key === 'headline'
    return {
      ...newNote(text, key, heading || contrast(accent, bg) < 4.5 ? ink : accent),
      ...frame(art[key]),
      bold: heading,
      serif: kit ? (heading ? titleSerif(kit) : bodySerif(kit)) : heading && art.serif,
      align: kit?.align ?? art.align,
      font: textSize(text, art[key]),
    }
  }
  return {
    title,
    paper:
      template.kind === 'poster' ? 'portrait' : template.kind === 'social' ? 'square' : 'landscape',
    layout: 'editorial',
    bg,
    swatches: [...(kit?.colors ?? art.swatches)],
    layers: [
      ...ids.map((id, i) => ({ ...newPicture(id, 'img-' + i), ...frame(art.photos[i]) })),
      label(title, 'headline'),
      label(subtitle, 'subtitle'),
      { ...strip(), ...frame(art.strip) },
    ],
  }
}

export function designSeries({
  selected,
  rotate,
  ...options
}: Options & { selected: Template[]; rotate: boolean }): Mood[] {
  const ids = selectedIds(options.ids)
  if (selected.length && !ids.length) throw new Error('Missing artwork')
  return selected.map((template, i) => {
    const offset = rotate ? i % ids.length : 0
    return makeDesign(template, {
      ...options,
      ids: [...ids.slice(offset), ...ids.slice(0, offset)],
    })
  })
}
