import { normalizeHex, oklab } from './colorMatch'
import { shares, type InsightSignals } from './insightSignals'
import { axisNames, formatCounts, formatName, lightPattern, toneName } from './photoInsights'

export type StyleIdentity = {
  name: string
  english: string
  keywords: string[]
  statement: string
  clues: { title: string; body: string; axis: number }[]
  prompt: string
}

type Pair = [string, string]

// Keep the literal, measured tone for evidence and use an editorial name only on the cover.
const inks: Record<string, Pair> = {
  墨黑: ['水墨', 'Ink'],
  柔白: ['月白', 'Pearl'],
  浅灰: ['银灰', 'Silver'],
  中灰: ['烟灰', 'Smoke'],
  炭灰: ['炭灰', 'Charcoal'],
  蓝灰: ['雾蓝', 'Mist Blue'],
  灰绿: ['灰绿', 'Sage'],
  粉灰: ['藕粉', 'Dusty Rose'],
  暖灰: ['暖灰', 'Warm Gray'],
  深棕: ['胡桃', 'Walnut'],
  棕褐: ['赭石', 'Umber'],
  米色: ['浅沙', 'Sand'],
  粉红: ['蔷薇', 'Rose'],
  红色: ['绯红', 'Crimson'],
  砖红: ['砖红', 'Brick Red'],
  橘红: ['朱红', 'Vermilion'],
  橙色: ['琥珀', 'Amber'],
  黄色: ['金黄', 'Gold'],
  绿色: ['草木', 'Leaf Green'],
  深青: ['墨青', 'Deep Teal'],
  青色: ['青碧', 'Teal'],
  深蓝: ['靛蓝', 'Indigo'],
  蓝色: ['海蓝', 'Ocean Blue'],
  紫色: ['紫罗兰', 'Violet'],
}

type Motif = {
  ending: Pair
  tag: Pair
  phrase: Pair
  shoot: Pair
}

// The first and second rows of each pair describe opposite ends of a gallery axis.
// Only the creative exercise suggests objects or settings that were not measured.
const motifs: Motif[][] = [
  [
    {
      ending: ['素描', 'Study'],
      tag: ['低饱和', 'Muted'],
      phrase: ['色彩淡淡地铺开', 'the colors stay soft'],
      shoot: [
        '选一个阴天，找两件颜色相近的物品并排拍，靠明暗区分轮廓。',
        'On an overcast day, photograph two similarly colored objects side by side. Separate their outlines with light.',
      ],
    },
    {
      ending: ['盛放', 'in Bloom'],
      tag: ['色彩鲜明', 'Vivid'],
      phrase: ['鲜明的色彩先一步抓住视线', 'vivid colors catch the eye first'],
      shoot: [
        '找一面纯色墙，等一件撞色的衣服经过画面时按下快门。',
        'Frame a plain wall and wait for someone in a contrasting color to walk past.',
      ],
    },
  ],
  [
    {
      ending: ['清晨', 'Dawn'],
      tag: ['偏冷色调', 'Cool tones'],
      phrase: ['色调偏冷', 'the palette leans cool'],
      shoot: [
        '日出前拍一扇透光的窗，给窗外的冷色天空留出半幅画面。',
        'Before sunrise, photograph a lit window with cool sky filling half the frame.',
      ],
    },
    {
      ending: ['午后', 'Afternoon'],
      tag: ['偏暖色调', 'Warm tones'],
      phrase: ['色调偏暖', 'the palette leans warm'],
      shoot: [
        '在傍晚的斜阳下拍一张木桌，让一小片阴影留在桌角。',
        'Photograph a wooden table in late sunlight, with just one corner in shade.',
      ],
    },
  ],
  [
    {
      ending: ['夜曲', 'Nocturne'],
      tag: ['暗调', 'Low key'],
      phrase: ['画面整体偏暗', 'the scene leans toward darker tones'],
      shoot: [
        '入夜后只开一盏台灯，对着灯下的书页测光，让四周自然暗下去。',
        'After dark, light a book with a single lamp. Meter for the page and let the edges go dark.',
      ],
    },
    {
      ending: ['日光', 'Daylight'],
      tag: ['明亮', 'Bright'],
      phrase: ['画面显得轻盈明亮', 'the frame feels bright and airy'],
      shoot: [
        '把杯子放在白纱窗帘前，缓慢调高曝光，直到杯沿刚好清晰可见。',
        'Set a cup against a sheer curtain. Raise the exposure while keeping the rim in view.',
      ],
    },
  ],
  [
    {
      ending: ['留白', 'Stillness'],
      tag: ['简洁', 'Minimal'],
      phrase: ['简洁的画面给视线留出了空间', 'simple shapes leave room for the eye to rest'],
      shoot: [
        '把一枝花放在空墙前，移动镜头，直到画面只剩花枝和影子。',
        'Place a stem against a blank wall. Reframe until only the stem and its shadow remain.',
      ],
    },
    {
      ending: ['纹理', 'Textures'],
      tag: ['细节丰富', 'Detailed'],
      phrase: ['细节让视线有了停留的地方', 'fine details invite a closer look'],
      shoot: [
        '靠近一片叶子，让侧光照亮叶脉，再向后退一步拍下整株植物。',
        'Move in on a leaf until side light reveals its veins. Step back for a second frame of the whole plant.',
      ],
    },
  ],
  [
    {
      ending: ['漫游', 'Wanderings'],
      tag: ['明暗错落', 'Asymmetry'],
      phrase: ['光影在画面两侧错落展开', 'light falls differently on each side'],
      shoot: [
        '找一扇窗，让亮处只占画面的一侧，再把主体放在明暗交界处。',
        'Frame a window on one side and place your subject where the light meets the shade.',
      ],
    },
    {
      ending: ['回响', 'Echoes'],
      tag: ['左右呼应', 'Mirrored light'],
      phrase: ['左右两侧的明暗彼此呼应', 'light on one side echoes the other'],
      shoot: [
        '站到走廊中央，把尽头对准画面中心，左右移动到两侧光影相互呼应。',
        'Center the far end of a corridor. Move sideways until the light on both walls lines up.',
      ],
    },
  ],
]

const formats: Pair[] = [
  ['横向取景', 'Landscape'],
  ['竖向取景', 'Portrait'],
  ['方形取景', 'Square crop'],
  ['多种画幅', 'Mixed formats'],
]
const endings: Pair[] = [
  ['长卷', 'Panorama'],
  ['长笺', 'Letters'],
  ['方寸', 'Squares'],
  ['随笔', 'Sketches'],
]

function framing(s: InsightSignals) {
  const counts = formatCounts(s)
  const most = Math.max(...counts)
  const frame = counts.filter((n) => n === most).length === 1 ? counts.indexOf(most) : 3
  return { frame, counts }
}

function rankedAxes(s: InsightSignals) {
  // Warmth percentiles for near-gray images can arise from the reference set alone.
  // Only interpret that axis when a visible share of the palette has chroma.
  const chromatic = s.palette.reduce((sum, tone) => {
    const [, a, b] = oklab(tone.hex)
    return sum + (Math.hypot(a, b) >= 0.03 ? tone.share : 0)
  }, 0)
  const distance = (i: number) => Math.abs(s.axes[i] - 50)
  return [2, 3, 4, 0, 1]
    .filter((i) => i !== 1 || chromatic >= 0.1)
    .sort((a, b) => distance(b) - distance(a))
}

export function styleIdentity(s: InsightSignals, zh: boolean): StyleIdentity | null {
  if (
    !Number.isInteger(s.count) ||
    s.count <= 0 ||
    !s.palette.length ||
    s.axes.length !== 5 ||
    s.axes.some((n) => !Number.isFinite(n) || n < 0 || n > 100) ||
    s.palette.some(
      (p) =>
        normalizeHex(p.hex) !== p.hex.toLowerCase() ||
        !p.hex ||
        !Number.isFinite(p.share) ||
        p.share <= 0,
    )
  )
    return null
  const t = (cn: string, en: string) => (zh ? cn : en)
  const tr = (pair: Pair) => t(...pair)
  const { frame, counts } = framing(s)
  const [axis, second] = rankedAxes(s)
  const score = s.axes[axis]
  const gap = Math.abs(score - 50)
  const motif = (i: number) => motifs[i][Number(s.axes[i] > 50)]
  // Near the middle of the distribution, name the actual framing instead of
  // overstating a narrow difference in the five rounded percentiles.
  const balanced = gap < 10
  const focus = motif(axis)
  const end = balanced ? endings[frame] : focus.ending
  const main = s.palette[0]
  const color = toneName(main.hex, zh)
  const ink = inks[toneName(main.hex, true)]
  const english = ink[1] + ' ' + end[1]
  const percents = shares(s.palette)
  const companion = s.palette.find(
    (p, i) => i > 0 && percents[i] >= 10 && toneName(p.hex, zh) !== color,
  )
  const accent = companion ? toneName(companion.hex, zh) : ''
  const colors = accent
    ? t(color + '与' + accent + '相映', color + ' meets ' + accent.toLowerCase())
    : t(color + '最显眼', color + ' leads the palette')
  const mood = balanced ? t('调子适中', 'Moderate tones') : tr(focus.tag)
  const other =
    Math.abs(s.axes[second] - 50) >= 10
      ? tr(motif(second).tag)
      : accent || t('主色集中', 'Focused palette')
  const stat = axisNames(zh)[axis]
  const relation =
    score === 50
      ? t('与馆藏中点一致。', 'sits at the gallery midpoint.')
      : t(
          '比馆藏中点' + (score < 50 ? '低' : '高') + ' ' + gap + ' 个百分位点。',
          'is ' +
            gap +
            ' percentile point' +
            (gap === 1 ? '' : 's') +
            (score < 50 ? ' below' : ' above') +
            ' the gallery midpoint.',
        )
  const composition = counts
    .map((count, i) =>
      count
        ? t(
            formatName(true)[i] + ' ' + count + ' 张',
            count + ' ' + formatName(false)[i].toLowerCase(),
          )
        : '',
    )
    .filter(Boolean)
    .join(t('、', ', '))
  const phrase = balanced
    ? [
        t('色彩在横幅里舒展', 'color stretches across the wider frame'),
        t('色彩沿着竖幅延伸', 'color runs up the vertical frame'),
        t('色彩收进方寸之间', 'color fills the square frame'),
        t('不同画幅各有节奏', 'the rhythm changes from one format to the next'),
      ][frame]
    : tr(focus.phrase)
  return {
    name: zh ? ink[0] + end[0] : english,
    english,
    keywords: [color, mood, other, tr(formats[frame])],
    statement: t(colors + '，' + phrase + '。', colors + ' and ' + phrase + '.'),
    clues: [
      {
        axis: -1,
        title: color,
        body: t(
          '相近色出现在 ' + main.ids.length + ' 张照片里，平均占画面面积的 ' + percents[0] + '%。',
          'Similar hues cover about ' +
            percents[0] +
            '% of the frame on average and appear in ' +
            main.ids.length +
            ' photo' +
            (main.ids.length === 1 ? '' : 's') +
            '.',
        ),
      },
      { axis, title: mood, body: t(stat + relation, stat + ' ' + relation) },
      {
        axis: -1,
        title: tr(formats[frame]),
        body: composition + t('，', '. ') + lightPattern(s.light, zh) + t('。', '.'),
      },
    ],
    prompt: balanced
      ? t(
          '在同一个位置拍一张横幅和一张竖幅，看看哪一种能让主色更突出。',
          'Shoot a landscape and a portrait frame from the same spot. Which one brings out the leading color?',
        )
      : tr(focus.shoot),
  }
}
