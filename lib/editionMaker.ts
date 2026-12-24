import { newBook, bookText, bookLimit, sequence, type Book } from './book'
import { type Art } from './engine'
import { sharedSubject } from './briefSearch'
import { byId, details, workTitle } from './gallery'
import { oklab } from './colorMatch'
import { eligible } from './recipes'
import type { Layout } from './coverArt'

export type Thread = 'color' | 'light' | 'original'
export type EditionOptions = {
  zh: boolean
  thread: Thread
  layout: Layout
  paper: Book['theme'] | 'auto'
  title?: string
  hero?: string
}
export function visibleWorks(ids: string[], hidden: string[], muted: string[]) {
  return eligible(
    [...new Set(ids)].filter((id) => Object.hasOwn(byId, id)).map((id) => byId[id]),
    hidden,
    muted,
  )
}

// Descriptive names for the nearest measured swatches. No inferred people,
// locations, time of day or private board notes are used to write the book.
const inks = [
  ['#18191c', '墨黑', 'ink black'],
  ['#515258', '石墨灰', 'graphite'],
  ['#939698', '烟灰', 'ash gray'],
  ['#cac9c5', '银灰', 'silver'],
  ['#ecece9', '雾白', 'mist white'],
  ['#f1e4c8', '象牙白', 'ivory'],
  ['#dcc096', '浅沙色', 'sand'],
  ['#ae8c6c', '驼色', 'camel'],
  ['#735449', '栗棕', 'chestnut'],
  ['#423834', '咖啡色', 'coffee brown'],
  ['#c44535', '朱红', 'vermilion'],
  ['#752531', '酒红', 'burgundy'],
  ['#bc6444', '陶土红', 'terracotta'],
  ['#f4954c', '暖橙', 'tangerine'],
  ['#d7a44c', '琥珀色', 'amber'],
  ['#f4d45b', '明黄', 'sun yellow'],
  ['#929456', '橄榄绿', 'olive'],
  ['#426347', '苔绿', 'moss green'],
  ['#27755b', '松绿', 'pine'],
  ['#94b7a0', '薄荷绿', 'mint'],
  ['#44635f', '黛绿', 'deep teal'],
  ['#518c91', '青绿', 'teal'],
  ['#68bfcd', '湖蓝', 'aqua'],
  ['#b2cede', '天青', 'sky blue'],
  ['#6588ad', '烟蓝', 'slate blue'],
  ['#256298', '海蓝', 'ocean blue'],
  ['#384c65', '灰蓝', 'blue gray'],
  ['#192d49', '藏蓝', 'navy'],
  ['#675582', '紫罗兰', 'violet'],
  ['#bda8c4', '浅紫', 'lilac'],
  ['#d38898', '蔷薇粉', 'rose'],
  ['#edbfb5', '浅粉', 'blush'],
  ['#9b4861', '莓红', 'berry red'],
].map(([hex, cn, en]) => ({ hex, cn, en, lab: oklab(hex) }))
function pigment(hex: string) {
  const [l, a, b] = oklab(hex)
  const gap = (v: (typeof inks)[number]) =>
    (l - v.lab[0]) ** 2 + (a - v.lab[1]) ** 2 + (b - v.lab[2]) ** 2
  return inks.reduce((best, value) => (gap(value) < gap(best) ? value : best))
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const observations = [
  [
    ['色彩比上一页更轻，试着找出最淡的一层。', 'The color softens. Look for its palest layer.'],
    ['色彩比上一页浓，目光最先落在哪一块？', 'The colors grow richer. Where does your eye land?'],
  ],
  [
    ['画面转凉，留意冷调里的那一点暖意。', 'The palette cools. Look for a trace of warmth.'],
    ['色温升高，看看哪些轮廓也变得柔和。', 'Warmer hues take over. Do the edges soften too?'],
  ],
  [
    ['光线暗下来，先沿着亮处的边缘看。', 'The light recedes. Follow the edges of the highlights.'],
    ['光线亮起来了，阴影留在了哪里？', 'More light enters the frame. Where do the shadows remain?'],
  ],
  [
    ['细节少了一些，试着停在一处空隙。', 'Fewer details invite a pause in the open space.'],
    ['细节逐渐铺开，找一处重复的形状。', 'Detail builds. Look for a shape that repeats.'],
  ],
  [
    [
      '构图更自由了，重心向哪一边偏移？',
      'The composition loosens. Which way does its weight shift?',
    ],
    [
      '构图趋于对称，试着从中心向两边读。',
      'The balance grows more even. Read outward from the center.',
    ],
  ],
  [
    [
      '复古感更强，什么细节让你想起过去？',
      'A more nostalgic turn. Which detail brings back a memory?',
    ],
    ['这一页更有现代感，留意线条的变化。', 'The mood feels more modern. Notice the shift in line.'],
  ],
  [
    [
      '质感偏向自然，看看边缘是怎样生长的。',
      'A more organic texture comes forward. Trace its edges.',
    ],
    ['工业感增强，目光会停在哪道线条上？', 'A more industrial feel. Which line catches your eye?'],
  ],
  [
    ['节奏放慢了，试着让视线停留一会儿。', 'The pace slows. Let your gaze rest a little longer.'],
    ['节奏变快，顺着画面的动势看下去。', 'The pace lifts. Follow the movement across the frame.'],
  ],
]
const paper = { paper: '#F7F6F1', linen: '#EDE3CE', night: '#1F282F' }
export function makeEdition(works: Art[], opt: EditionOptions): Book | undefined {
  const { zh, thread, hero } = opt
  const selected = [...new Set(works.map((a) => a.id))]
    .filter((id) => Object.hasOwn(byId, id))
    .slice(0, bookLimit)
  if (!selected.length) return
  const ids = thread === 'original' ? selected : sequence(selected, thread)
  const list = ids.map((id) => byId[id])
  const lang = zh ? 0 : 1
  const frames = list.map((a) => a.palette.slice(0, 4).map(pigment))
  const scores = new Map<(typeof inks)[number], number>()
  for (const row of frames) {
    for (const ink of new Set(row))
      scores.set(ink, (scores.get(ink) ?? 0) + 1 - row.indexOf(ink) * 0.12)
  }
  const ranked = [...scores].sort((a, b) => b[1] - a[1])
  const names = ranked.map(([v]) => (zh ? v.cn : v.en))
  const lead = names[0],
    second = names[1]
  const mean = (axis: number) => list.reduce((sum, a) => sum + a.v[axis], 0) / list.length
  const mood = mean(2) < 0.37 ? 'night' : mean(1) > 0.55 ? 'linen' : 'paper'
  const theme = opt.paper === 'auto' ? mood : opt.paper
  const name = zh
    ? thread === 'light'
      ? lead + '与光'
      : second
        ? lead + '与' + second
        : lead + '手记'
    : thread === 'light'
      ? cap(lead) + ' and light'
      : second
        ? cap(lead) + ' and ' + second
        : cap(lead) + ' studies'
  const subject = sharedSubject(list)
  const titles = {
    sea: ['潮汐之间', 'Between tides'],
    forest: ['林间光隙', 'Between the trees'],
    flower: ['花开的形状', 'Forms in bloom'],
    night: ['夜色渐起', 'As night falls'],
    city: ['城的侧影', 'City profiles'],
  }
  const automatic = subject ? titles[subject][lang] + ' · ' + (zh ? lead : cap(lead)) : name
  const title = bookText(opt.title?.trim() || automatic, 64)
  const book = newBook(title, ids)
  book.theme = theme
  const single = ids.length === 1
  const opening = zh ? '从' + lead + '出发，' : 'Start with ' + lead + '. '
  book.intro = bookText(
    single
      ? zh
        ? '把目光放在' + lead + '上。先看整个画面，再走近一点，寻找最容易错过的细节。'
        : 'Look for ' +
          lead +
          '. Take in the entire frame, then move closer and find one detail you almost missed.'
      : opening +
          (thread === 'light'
            ? zh
              ? '沿着光线由暗到亮翻阅这组作品。翻到最后，再回头看第一幅，最先注意到的还是同一处吗？'
              : 'Turn from lower to higher light. Return to the first page and see if your eye still lands in the same place.'
            : thread === 'color'
              ? zh
                ? '让上一幅的主色，在下一幅的色板里找到近邻。看一看，颜色相近的时候，画面的节奏怎样改变。'
                : 'Each work carries a color into the next. Notice how the rhythm changes even as related hues return.'
              : zh
                ? '保留选图的先后，沿途找一找重复出现的色彩。哪些画面看似遥远，却能接在一起？'
                : 'Follow the selection in its original order. Which pictures connect through a recurring color?'),
    240,
  )
  const coverId = hero && ids.includes(hero) ? hero : ids[0]
  const coverIds = [coverId, ...ids.filter((id) => id !== coverId)]
  book.cover = {
    ...book.cover,
    ids: coverIds.slice(0, opt.layout === 'poster' ? 1 : 3),
    layout: opt.layout,
    paper: paper[theme],
    align: opt.layout === 'poster' ? 'center' : 'left',
    subtitle: zh
      ? (single
          ? '单幅习作'
          : thread === 'light'
            ? '由暗入明'
            : thread === 'color'
              ? '沿色彩漫游'
              : '视觉手记') +
        '  /  ' +
        ids.length +
        ' 件作品'
      : (single
          ? 'Single study'
          : thread === 'light'
            ? 'Into the light'
            : thread === 'color'
              ? 'Color studies'
              : 'Visual notes') +
        '  /  ' +
        ids.length +
        (single ? ' work' : ' works'),
  }
  const used = new Set<string>()
  list.forEach((art, i) => {
    const tint = frames[i][0],
      color = zh ? tint.cn : tint.en
    let line: string
    if (i === 0)
      line = zh
        ? '从画面里的' + color + '开始，慢慢看向四周。'
        : 'Begin with ' + color + ' and follow it to the edges.'
    else {
      const prev = list[i - 1]
      const delta = art.v.map((x, k) => x - prev.v[k])
      const strong = delta
        .map((x, k) => ({ k, gap: Math.abs(x), phrase: observations[k][x > 0 ? 1 : 0][lang] }))
        .sort((a, b) => b.gap - a.gap)
      const feature = (
        strong.find((v) => v.gap >= Math.max(0.13, strong[0].gap * 0.55) && !used.has(v.phrase)) ??
        strong[0]
      ).k
      const shared = frames[i].find((v) => frames[i - 1].includes(v))
      if (shared && (i % 3 === 0 || Math.abs(delta[feature]) < 0.15))
        line = zh
          ? '上一页的' + shared.cn + '在这里再现。它换了位置吗？'
          : 'A trace of ' + shared.en + ' returns. Has its place in the frame changed?'
      else if (Math.abs(delta[feature]) < 0.08)
        line = zh
          ? '留意' + color + '在这一页占了多大的面积。'
          : 'Notice how much of this page is taken up by ' + color + '.'
      else line = observations[feature][delta[feature] > 0 ? 1 : 0][lang]
    }
    if (used.has(line))
      line = zh
        ? '把这一页的' + color + '和上一页的' + frames[i - 1][0].cn + '放在一起，你更想留下哪一种？'
        : 'Compare ' +
          color +
          ' here with ' +
          frames[i - 1][0].en +
          ' on the previous page. Which would you keep?'
    used.add(line)
    const subject = (zh ? details[art.id]?.zh : art.title) ? workTitle(art, zh) : art.credit
    book.captions[art.id] = bookText((subject.length < 42 ? subject + ' · ' : '') + line, 120)
  })
  return book
}
