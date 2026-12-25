import type { Art } from './engine'
import type { ColorMood } from './designTypes'
import type { Layout, Mood, Paper } from './moodTypes'
import { normalizeHex, oklab } from './colorMatch'
import { byId, tags } from './studioGallery'
import { contrastInk, moodStyle } from './moodStyle'
import { createDoc, pics, recolor } from './moodProject'

// Only authored copy and labels inferred from the selected works reach the
// artwork. Neither the user's search nor the names of locations are echoed.
type Theme = [RegExp, [string, string, string], [string, string, string], string, string]
const themes: Theme[] = [
  [
    /雨\s*夜|夜\s*雨|\brain(?:y|fall)? (?:city |at )?night|night rain/,
    ['雨夜倒影', '雨停之前', '灯影未眠'],
    ['Night Rain', 'After Rain', 'Soft Neon'],
    '雨夜街景',
    'Night scenes',
  ],
  [
    /(?:海边|海岸|海上|海滩)\s*(?:日落|落日|黄昏)|落日海|(?:coast(?:al)?|sea|beach) sunset|sunset (?:by|at) the (?:sea|beach)/,
    ['日落海面', '暮色潮汐', '晚霞入海'],
    ['Last Light', 'Dusk Tide', 'Sea Glow'],
    '海岸黄昏',
    'Coastal dusk',
  ],
  [
    /咖啡|茶室|café|cafe|coffee|teahouse/,
    ['靠窗的座位', '午后小坐', '一杯时光'],
    ['Window Seat', 'Slow Sips', 'Café Hours'],
    '午后小憩',
    'Café study',
  ],
  [
    /旅行|旅途|旅游|远行|在路上|度假|travel|journey|road trip|holiday|vacation/,
    ['途中来信', '远行手札', '沿途拾光'],
    ['In Transit', 'Postcards', 'Waypoints'],
    '旅行剪影',
    'Travel notes',
  ],
  [
    /森林|林间|树林|松林|forest|woods|woodland/,
    ['林间慢行', '树影深处', '走进林地'],
    ['In the Woods', 'Canopy', 'Tree Lines'],
    '森林笔记',
    'Woodlands',
  ],
  [
    /建筑|楼梯|混凝土|立面|architecture|building|concrete|facade|stairs/,
    ['光的尺度', '立面之间', '向上看'],
    ['Form & Light', 'Facades', 'Look Up'],
    '建筑习作',
    'Architecture',
  ],
  [
    /室内|家居|卧室|客厅|居家|奶油风|interior|home|bedroom|living room/,
    ['屋里的光', '留一方静', '安居日记'],
    ['Room Tone', 'Inside Light', 'At Home'],
    '家居一隅',
    'Interiors',
  ],
  [
    /海边|海岸|沙滩|海滩|海浪|海洋|大海|沿海|coast|beach|ocean|\bsea\b/,
    ['海风停留', '潮汐来信', '循浪而行'],
    ['Sea Air', 'Tidal Notes', 'Shoreline'],
    '沿海散记',
    'On the coast',
  ],
  [
    /夕阳|日落|黄昏|落日|晚霞|sunset|dusk|golden hour/,
    ['落日前后', '傍晚时分', '余晖未尽'],
    ['Sundown', 'At Dusk', 'Afterglow'],
    '黄昏色谱',
    'At sunset',
  ],
  [
    /山|高原|峡谷|mountain|highlands?|alpine|valley/,
    ['山野回声', '远山近影', '谷间来风'],
    ['Highlands', 'Ridgelines', 'The Ascent'],
    '山野拾景',
    'High country',
  ],
  [
    /都市|城市|街头|街景|街道|夜景|雨天|\b(?:city|urban|streets?|night|rainy?)\b/,
    ['街角放映', '城中漫步', '下一幕'],
    ['City Reel', 'Street Walk', 'Next Scene'],
    '城市片段',
    'City studies',
  ],
  [
    /花园|花朵|花卉|鲜花|花束|garden|flower|floral/,
    ['花期正好', '一束春光', '花间小径'],
    ['In Bloom', 'Petals', 'Flower Walk'],
    '花草小记',
    'Botanicals',
  ],
  [
    /穿搭|服饰|时装|衣橱|裙装|fashion|outfit|wardrobe|dress/,
    ['衣间留白', '轮廓日记', '衣橱选集'],
    ['Silhouettes', 'Dressing', 'Wardrobe'],
    '穿搭手册',
    'Style notes',
  ],
  [
    /绘画|水彩|油画|版画|艺术|fine art|painting|watercolou?r/,
    ['纸上风景', '笔触之间', '一页画集'],
    ['On Paper', 'Brushwork', 'Pigments'],
    '绘画选集',
    'Art studies',
  ],
  [
    /海报|平面设计|几何|poster|graphic design|geometric/,
    ['形与色', '纸上秩序', '图形实验'],
    ['Shape & Hue', 'On the Grid', 'Form Study'],
    '平面习作',
    'Graphic studies',
  ],
  [
    /复古|胶片|怀旧|vintage|film|retro/,
    ['旧日片段', '缓慢显影', '时光底片'],
    ['Still Frames', 'Old Film', 'Slow Focus'],
    '胶片印象',
    'Film notes',
  ],
  [
    /极简|简约|留白|minimal|negative space/,
    ['留白之间', '静物一页', '轻与简'],
    ['Less & Light', 'Still Forms', 'Quiet Lines'],
    '极简练习',
    'Minimal study',
  ],
]
const neutral: Theme = [
  /.*/,
  ['拾色手记', '光影片段', '日常取景'],
  ['Field Notes', 'Light Study', 'Fragments'],
  '视觉选集',
  'Selections',
]

const styles: [RegExp, string, string][] = [
  [/清冷|冷调|冷色|chilly|cool|cold/, '清冷', 'Cool'],
  [/暖调|暖色|温暖|warm/, '暖调', 'Warm'],
  [/低饱和|柔和|低彩度|muted|low[- ]saturation/, '低饱和', 'Muted'],
  [/高饱和|鲜艳|vivid|saturated/, '浓郁', 'Vivid'],
  [/自然光|natural[- ]light/, '自然光', 'Daylight'],
  [/奶油|cream/, '奶油色', 'Cream'],
  [/蓝|blue/, '蓝调', 'Blue'],
  [/极简|简约|minimal/, '极简', 'Minimal'],
  [/复古|怀旧|retro|vintage/, '复古', 'Vintage'],
  [/电影|cinematic/, '电影感', 'Cinematic'],
  [/胶片|\bfilm\b/, '胶片', 'Film'],
  [/黑白|monochrome|black and white/, '黑白', 'Monochrome'],
]
function positiveText(raw: string) {
  return raw
    .toLowerCase()
    .replace(
      /(?:不要|排除|去掉|避免|没有|不含|不需要|\b(?:without|avoid|no|exclude)\b)\s*[^,，。；;、\s]+/g,
      ' ',
    )
}
function subject(query: string, works: Art[]) {
  const chosen = themes.find(([pattern]) => pattern.test(query))
  if (chosen) return chosen
  // Require a majority before using a category as a heading on mixed boards.
  const hints = works.map((a) =>
    [
      a.cat === 'space' ? 'interior' : a.cat === 'art' ? 'fine art' : a.cat,
      ...(Object.hasOwn(byId, a.id) ? tags(a) : []),
    ].join(' '),
  )
  return (
    themes.find(([pattern]) => hints.filter((s) => pattern.test(s)).length > works.length / 2) ??
    neutral
  )
}

// Evaluate the actual frame geometry. With a cover crop, min(r, 1/r) is
// exactly the fraction of original image area that's still on the page.
function composition(works: Art[], query: string, variant: number) {
  const preferred: Layout =
    works.length >= 7 || /极简|建筑|几何|minimal|architect|geometr/i.test(query)
      ? 'grid'
      : /拼贴|混搭|手账|手帐|scrapbook|collage/i.test(query)
        ? 'collage'
        : 'editorial'
  const layouts: Layout[] = ['editorial', 'grid', 'collage']
  const papers: Paper[] = ['landscape', 'portrait', 'square']
  const favored = layouts[(layouts.indexOf(preferred) + variant) % layouts.length]
  let best = { layout: favored, paper: 'landscape' as Paper }
  let score = -Infinity
  if (!works.length) return best
  for (const layout of layouts) {
    for (const paper of papers) {
      const frames = pics(createDoc(works, '', '', layout, paper))
      const kept = frames.map((frame, i) => {
        const ratio = works[i].w / works[i].h / (frame.w / frame.h)
        return Math.min(ratio, 1 / ratio)
      })
      const fit = kept.reduce((a, b) => a + b, 0) / frames.length
      const value =
        fit * 0.72 + Math.min(...kept) * 0.13 + kept[0] * 0.15 + (layout === favored ? 0.15 : 0)
      if (value > score) {
        score = value
        best = { layout, paper }
      }
    }
  }
  return best
}
export function designTheme(
  query: string,
  works: Art[],
  zh: boolean,
  variant: number,
): { title: string; subtitle: string; layout: Layout; paper: Paper } {
  const ix = Number.isFinite(variant) ? Math.abs(Math.trunc(variant)) % 3 : 0
  const brief = positiveText(query)
  const [, cn, en, caption, description] = subject(brief, works)
  const title = (zh ? cn : en)[ix]
  const requested = styles
    .filter(([pattern]) => pattern.test(brief))
    .map(([, a, b]) => (zh ? a : b))
  const traits = requested.length ? requested : moodStyle(works, [], zh).tags
  const subtitle = [zh ? caption : description, ...traits.slice(0, 2)].join('  ·  ')
  return { title, subtitle, ...composition(works, brief, ix) }
}

function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
}
function mix(a: string, b: string, share: number) {
  const to = rgb(b)
  return (
    '#' +
    rgb(a)
      .map((n, i) =>
        Math.round(n * (1 - share) + to[i] * share)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
function luminance(color: string) {
  const [r, g, b] = rgb(color).map((byte) => {
    const n = byte / 255
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function designPaint(doc: Mood, works: Art[], tone: ColorMood = 'auto', bg?: string): Mood {
  const { colors, background, ink } = moodStyle(works, [], true)
  const darkest = colors[0] ?? '#202427',
    lightest = colors.at(-1) ?? '#fefdf8'
  const accent = colors.reduce(
    (best, c) =>
      Math.hypot(...oklab(c).slice(1)) > Math.hypot(...oklab(best).slice(1)) ? c : best,
    darkest,
  )
  const neutral = mix(lightest, darkest, 0.4)
  const base = mix(background, doc.bg, 0.22)
  const paper = {
    auto: background,
    warm: mix(base, '#ffc27f', 0.47),
    cool: mix(base, '#8ecafa', 0.48),
    light: mix(mix(doc.bg, lightest, 0.15), '#ffffff', 0.89),
    dark: mix(mix(darkest, doc.bg, 0.19), '#10131a', 0.72),
    muted: mix(neutral, '#eae7df', 0.86),
    vivid: mix(accent, '#ffffff', 0.37),
  }[tone]
  const fill = normalizeHex(bg ?? '') || paper
  // Keep the palette's ink if readable. Mid-tone custom paper sometimes
  // requires pure black or white to meet the 4.5:1 contrast threshold.
  const desired = contrastInk(fill) === '#000000' ? ink : mix(lightest, '#ffffff', 0.82)
  const a = luminance(fill),
    b = luminance(desired)
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  return recolor(doc, fill, ratio >= 4.5 ? desired : contrastInk(fill))
}
