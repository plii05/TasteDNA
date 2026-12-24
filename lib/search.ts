/** Raw search text stays on-device. Only visual concepts have CLIP vectors. Facets
 * constrain the pool first, so a vertical café photo can't become a seascape. */
import type { Art } from './engine'
import type { Constraints } from './edits'
import { catalogFilters, catalogNames, hasKind, hasMedium, normalize } from './searchCatalog'

const aliases: Record<string, string> = {
  黑白: 'monochrome',
  黑白照: 'monochrome',
  黑白摄影: 'monochrome',
  灰度: 'monochrome',
  简约: 'minimal',
  清爽: 'minimal',
  留白: 'minimal',
  留出放标题的位置: 'minimal',
  标题留白: 'minimal',
  留白空间: 'minimal',
  极简主义: 'minimal',
  简洁: 'minimal',
  电影: 'cinematic',
  电影风: 'cinematic',
  复古感: 'vintage',
  怀旧: 'vintage',
  怀旧感: 'vintage',
  夕照: 'sunset',
  黄昏: 'sunset',
  晚霞: 'sunset',
  夕阳: 'sunset',
  落日: 'sunset',
  日暮: 'sunset',
  宁静: 'serene',
  安静: 'serene',
  静谧感: 'serene',
  平静: 'serene',
  海景: 'sea',
  海岛: 'coastal',
  海岸线: 'coastal',
  海滨: 'coastal',
  海边: 'beach',
  海滩: 'beach',
  大海: 'sea',
  海面: 'sea',
  海水: 'sea',
  海浪: 'sea',
  海风: 'coastal',
  水泥墙: 'concrete',
  水泥: 'concrete',
  绿植: 'green',
  田野: 'rural',
  乡村: 'rural',
  木色: 'wood',
  原木: 'wood',
  木头: 'wood',
  木纹: 'wood',
  木制: 'wood',
  柔光: 'soft-focus',
  霓虹灯: 'neon',
  有质感: 'textured',
  纹理: 'textured',
  夜晚: 'night',
  夜色: 'night',
  夜间: 'night',
  雨后: 'rain',
  下雨: 'rain',
  雨夜: 'rain night',
  白裙: 'white dress',
  裙子: 'dress',
  连衣裙: 'dress',
  树林: 'forest',
  丛林: 'forest',
  山川: 'mountain',
  山景: 'mountain',
  高山: 'mountain',
  群山: 'mountain',
  鲜花: 'flower',
  花卉: 'flower',
  花束: 'flower',
  街道: 'street',
  街景: 'street',
  街拍: 'street',
  秋季: 'autumn',
  秋日: 'autumn',
  蓝天: 'blue sky',
  粉调: 'pink',
  低饱和: 'pastel',
  高饱和: 'saturated',
  高对比度: 'high-contrast',
  日光: 'sunlight',
  花: 'flower',
  蓝: 'blue',
  红: 'red',
  绿: 'green',
  山: 'mountain',
  雨: 'rain',
  雾: 'soft-focus',
  夜: 'night',
  海: 'sea',
  minimalist: 'minimal',
  minimalism: 'minimal',
  'negative space': 'minimal',
  'copy space': 'minimal',
  retro: 'vintage',
  nostalgic: 'vintage',
  cityscape: 'city',
  streets: 'street',
  calm: 'serene',
  quiet: 'serene',
  peaceful: 'serene',
  'black and white': 'monochrome',
  'black & white': 'monochrome',
  'black-and-white': 'monochrome',
  'golden hour': 'sunset',
  dusk: 'sunset',
  twilight: 'sunset',
  moody: 'cinematic',
  'soft light': 'soft-focus',
  flowers: 'flower',
  floral: 'flower',
  'pastel colors': 'pastel',
  greenery: 'green',
  seaside: 'coastal',
  coast: 'coastal',
  ocean: 'sea',
  seascape: 'sea',
  waves: 'sea',
  mountains: 'mountain',
  woods: 'forest',
  wooden: 'wood',
  sunshine: 'sunlight',
  rainy: 'rain',
  nighttime: 'night',
  vibrant: 'saturated',
  daylight: 'natural-light',
}

// Literal scene filters use complete source-title words, never fragment matches.
// In particular a "coffee table" is not a coffee shop.
const subject = (word: RegExp) => (art: Art) =>
  word.test(art.url.slice(art.url.lastIndexOf('/') + 1))
type Facet = {
  zh: string
  en: string
  aliases: string[]
  test: ((art: Art) => boolean) | Constraints
}
export const facets: Record<string, Facet> = {
  photo: {
    zh: '摄影',
    en: 'Photography',
    aliases: ['摄影作品'],
    test: (art) => art.cat === 'photo',
  },
  space: {
    zh: '室内',
    en: 'Interiors',
    aliases: ['家居', '室内设计', '室内空间', '室内装饰', 'interior', 'home decor'],
    test: (art) => art.cat === 'space',
  },
  architecture: {
    zh: '建筑',
    en: 'Architecture',
    aliases: ['建筑摄影', '建筑物', '楼宇', 'building', 'buildings'],
    test: (art) => art.cat === 'architecture',
  },
  fashion: {
    zh: '穿搭',
    en: 'Fashion',
    aliases: ['时尚', '服装', '穿衣', '造型', 'outfit', 'outfits', 'clothing'],
    test: (art) => art.cat === 'fashion',
  },
  art: {
    zh: '艺术绘画',
    en: 'Fine art',
    aliases: ['艺术', '美术', '绘画', '画作', '名画', 'art', 'paintings', 'painting'],
    test: (art) => art.cat === 'art',
  },
  design: {
    zh: '平面设计',
    en: 'Graphic design',
    aliases: ['设计', '视觉设计', 'design', 'graphics'],
    test: (art) => art.cat === 'design',
  },
  nature: {
    zh: '自然风光',
    en: 'Nature',
    aliases: ['风光', '自然风景', '自然景观', '风景', 'scenery', 'nature photography'],
    test: (art) => art.cat === 'nature',
  },
  life: {
    zh: '生活方式',
    en: 'Lifestyle',
    aliases: ['日常生活', '生活', '生活静物', '静物', 'life', 'still life'],
    test: (art) => art.cat === 'life',
  },
  poster: {
    zh: '海报',
    en: 'Poster',
    aliases: [
      '招贴画',
      '招贴',
      '海报设计',
      '艺术海报',
      'posters',
      'poster design',
      'art poster',
      'art posters',
    ],
    test: hasKind('poster'),
  },
  pattern: {
    zh: '纹样',
    en: 'Pattern',
    aliases: ['图案', '花纹', '壁纸', '织物', 'patterns', 'wallpaper', 'textile', 'textiles'],
    test: hasKind('pattern'),
  },
  book: {
    zh: '书刊',
    en: 'Book cover',
    aliases: ['书封', '书籍', '封面', '装帧', '图书', 'book', 'books', 'book covers'],
    test: hasKind('book'),
  },
  print: {
    zh: '印刷品',
    en: 'Printed matter',
    aliases: ['印刷', '印刷设计', 'print design', 'print', 'prints'],
    test: hasKind('print'),
  },
  oil: {
    zh: '油画',
    en: 'Oil painting',
    aliases: ['油彩', 'oil', 'oil paintings', 'oil on canvas'],
    test: hasMedium(/\boil\b/i),
  },
  watercolor: {
    zh: '水彩',
    en: 'Watercolor',
    aliases: ['水彩画', 'watercolours', 'watercolors', 'watercolour'],
    test: hasMedium(/\bwatercolou?r\b/i),
  },
  woodblock: {
    zh: '木版画',
    en: 'Woodblock',
    aliases: [
      '浮世绘',
      '版画',
      '木刻',
      '木刻版画',
      '木板画',
      'woodblock print',
      'woodblock prints',
      'ukiyo-e',
      'ukiyo e',
    ],
    test: hasMedium(/\bwoodblock\b/i),
  },
  ink: {
    zh: '水墨',
    en: 'Ink painting',
    aliases: ['水墨画', '水墨设色', 'ink', 'ink paintings', 'ink wash'],
    test: hasMedium(/^(?!.*\bwoodblock\b).*\bink\b/i),
  },
  tall: {
    zh: '竖图',
    en: 'Portrait',
    aliases: ['竖版', '竖幅', '纵向', '竖屏', 'vertical', 'portrait format'],
    test: { shape: 'tall' },
  },
  wide: {
    zh: '横图',
    en: 'Landscape',
    aliases: ['横版', '横幅', '横向', '横屏', 'horizontal', 'landscape format'],
    test: { shape: 'wide' },
  },
  square: {
    zh: '近方形',
    en: 'Square',
    aliases: ['方图', '方形', '正方形'],
    test: { shape: 'square' },
  },
  dark: {
    zh: '暗调',
    en: 'Dark',
    aliases: ['暗色', '暗色调', '低亮度', '深色', 'low key'],
    test: { tone: 'dark' },
  },
  light: {
    zh: '明亮',
    en: 'Bright',
    aliases: ['亮调', '高亮度', '亮色', '高明度', 'high key'],
    test: { tone: 'light' },
  },
  cool: {
    zh: '冷色',
    en: 'Cool',
    aliases: ['冷色调', '冷调', '偏冷', 'cool tones'],
    test: { tone: 'cool' },
  },
  warm: {
    zh: '暖色',
    en: 'Warm',
    aliases: ['暖色调', '暖调', '偏暖', 'warm tones'],
    test: { tone: 'warm' },
  },
  cafe: {
    zh: '咖啡店',
    en: 'Café',
    aliases: ['咖啡馆', '咖啡厅', 'cafe', 'coffee shop', 'coffeehouse'],
    test: subject(/\b(cafe(?!-cup)|coffee-shop)\b/),
  },
  coffee: {
    zh: '咖啡',
    en: 'Coffee',
    aliases: ['咖啡豆', '咖啡杯', '拿铁', '浓缩咖啡', 'latte', 'espresso', 'coffee beans'],
    test: subject(/\b(coffee(?!-tables?\b)|espresso|lattes?|cafe-cup)\b/),
  },
  waterfall: {
    zh: '瀑布',
    en: 'Waterfall',
    aliases: ['飞瀑', '瀑布群', 'waterfalls'],
    test: subject(/\b(waterfalls?|river-falls|frozen-falls)\b/),
  },
  desert: {
    zh: '沙漠',
    en: 'Desert',
    aliases: ['沙丘', '荒漠', '大漠', 'dune', 'dunes', 'deserts'],
    test: subject(/\b(desert|dunes?)\b/),
  },
  glacier: {
    zh: '冰川',
    en: 'Glacier',
    aliases: ['冰山', 'glaciers', 'icebergs'],
    test: subject(/\b(glaciers?|icebergs?)\b/),
  },
  dessert: {
    zh: '甜点',
    en: 'Dessert',
    aliases: ['甜品', '甜食', 'desserts'],
    test: subject(/\b(doughnuts?|cheesecake|cake|ice-cream|pancakes?|waffles|milkshake)\b/),
  },
  dining: {
    zh: '餐厅',
    en: 'Restaurant',
    aliases: ['餐馆', '饭店', 'restaurants'],
    test: subject(/\b(resturant|restaurant)\b/),
  },
  lounge: {
    zh: '客厅',
    en: 'Living room',
    aliases: ['起居室', 'livingroom'],
    test: subject(/\b(living-?room|family-room)\b/),
  },
  kitchen: {
    zh: '厨房',
    en: 'Kitchen',
    aliases: ['厨间'],
    test: (art) => art.cat === 'space' && subject(/\bkitchen\b/)(art),
  },
  window: {
    zh: '窗户',
    en: 'Window',
    aliases: ['窗边', '窗前', '窗景', '窗子', 'windows'],
    test: subject(/\bwindows?\b/),
  },
  bridge: {
    zh: '桥梁',
    en: 'Bridge',
    aliases: ['大桥', '桥', 'bridges'],
    test: subject(/\bbridge\b/),
  },
  snow: {
    zh: '雪景',
    en: 'Snow',
    aliases: ['雪', '雪山', '雪天', 'snowy'],
    test: subject(/\bsnowy?\b/),
  },
}
export function searchFacet(key: string) {
  return Object.hasOwn(facets, key) ? facets[key] : catalogFilters.get(key)
}

export type SearchParts = {
  include: string[]
  exclude: string[]
  required: string[]
  blocked: string[]
  unmatched: string[]
}

const operator =
  /(不要|排除|不含|去掉|避开|不想要|不喜欢|不带|但要|想要|需要|保留|[,.。;!?]|\b(?:without|avoid|exclude|not|except|but|with|no)\b|(?<!\S)-(?=\S))/iy
const negative =
  /^(不要|排除|不含|去掉|避开|不想要|不喜欢|不带|without|avoid|exclude|not|except|no|-)$/
const filler =
  /^(?:我|的|和|与|或|请|帮我|帮我找|找|寻找|找一些|一些|想找|照片|图片|作品|的作品|作者|艺术家|风格|感|风|系|有|a|an|the|and|of|or|some|in|by|for|works?|artist|please|find|show|me|photos?|images?|pictures?|style|tones?)$/
const han = /[\p{Script=Han}]/u
const word = /[\p{L}\p{N}]/u

export function createSearchParser(terms: Record<string, string>) {
  // Keep existing concept names ahead of shorter aliases derived from titles.
  const dictionary = new Map([...catalogNames, ...Object.entries(aliases)])
  for (const [key, cn] of Object.entries(terms)) {
    dictionary.set(cn, key).set(key, key).set(key.replaceAll('-', ' '), key)
  }
  for (const [key, facet] of Object.entries(facets)) {
    for (const name of [facet.zh, facet.en, ...facet.aliases]) dictionary.set(normalize(name), key)
  }
  const ordered = [...dictionary.keys()].sort((a, b) => b.length - a.length)
  const starts = new Map<string, string[]>()
  for (const key of ordered) {
    if (!starts.has(key[0])) starts.set(key[0], [])
    starts.get(key[0])!.push(key)
  }
  return function parseSearch(raw: string): SearchParts {
    const terms = new Map<string, boolean>()
    const unknown = new Set<string>()
    const s = normalize(raw)
    let excluding = false
    let pending = ''
    let posterTerm = ''
    const flush = () => {
      if (pending && !filler.test(pending)) unknown.add(pending)
      pending = ''
    }
    // Match whole catalog titles before parsing punctuation or operators like
    // "with" and "no", which can also be part of the title itself.
    for (let i = 0; i < s.length;) {
      const hit = starts.get(s[i])?.find((k) => {
        if (!s.startsWith(k, i)) return false
        const before = s[i - 1] || '',
          after = s[i + k.length] || ''
        // A single glyph is ambiguous in a larger word (上海, 山寨).
        if (han.test(k)) return k.length > 1 || (!han.test(before) && !han.test(after))
        return !(word.test(before) && !han.test(before)) && !(word.test(after) && !han.test(after))
      })
      if (hit) {
        const key = dictionary.get(hit)!
        // A requested layout/background is distinct from an existing design.
        const layout =
          /(?:开业|开张)$/.test(pending) || /^(?:底图|背景)/.test(s.slice(i + hit.length))
        if (key === 'poster' && !excluding && layout) {
          pending += hit
        } else {
          flush()
          if (key === 'poster') posterTerm = hit
          for (const part of key.split(' ')) terms.set(part, excluding)
        }
        i += hit.length
        continue
      }
      operator.lastIndex = i
      const op = operator.exec(s)
      if (op) {
        flush()
        excluding = negative.test(op[0])
        i += op[0].length
      } else {
        if (word.test(s[i])) pending += s[i]
        else flush()
        i++
      }
    }
    flush()
    // Keep a café brief useful in either word order, e.g. “poster for a café”.
    // Explicit design constraints and negative filters remain strict.
    if (
      terms.get('poster') === false &&
      terms.get('design') !== false &&
      (terms.get('cafe') === false || terms.get('coffee') === false)
    ) {
      terms.delete('poster')
      unknown.add(posterTerm)
    }
    const result: SearchParts = {
      include: [],
      exclude: [],
      required: [],
      blocked: [],
      unmatched: [...unknown],
    }
    for (const [key, exclude] of terms) {
      const group = searchFacet(key)
        ? exclude
          ? 'blocked'
          : 'required'
        : exclude
          ? 'exclude'
          : 'include'
      result[group].push(key)
    }
    return result
  }
}
