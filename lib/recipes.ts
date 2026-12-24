import type { Art, Cat } from './engine'
import {
  attribution,
  byId,
  tags,
  style,
  axes as labels,
  categories,
  category,
  workTitle,
} from './gallery'
import { boardColors } from './poster'

/** A saved recipe freezes the actual six slots separately from subsequent board edits. */
export type Recipe = {
  axes: number[]
  diversity: number
  cat: Cat | ''
  ids: string[]
  pinned: string[]
}

export const looks = [
  { zh: '日光白', en: 'Daylight', values: [22, 58, 87, 21, 63, 63, 29, 26] },
  { zh: '老唱片', en: 'Warm vinyl', values: [53, 80, 41, 60, 40, 10, 45, 41] },
  { zh: '午夜蓝', en: 'Midnight', values: [77, 6, 7, 51, 68, 64, 68, 44] },
  { zh: '高彩派对', en: 'Technicolor', values: [97, 60, 70, 72, 42, 62, 45, 94] },
  { zh: '山野之间', en: 'Field notes', values: [55, 49, 60, 70, 36, 43, 4, 18] },
  { zh: '秩序之城', en: 'City lines', values: [28, 33, 55, 34, 95, 75, 91, 45] },
]

export const normalize = (r: Recipe) => r.axes.map((x) => x / 100)
export const titleFor = (r: Recipe, zh: boolean) => {
  const look = looks.find((l) => l.values.every((v, i) => r.axes[i] === v))
  return look ? (zh ? look.zh : look.en) : style(normalize(r))[zh ? 1 : 0]
}
export const seedRecipe = (target?: number[]): Recipe => ({
  axes: target ? target.map((v) => Math.round(v * 100)) : [...looks[0].values],
  diversity: 32,
  cat: '',
  ids: [],
  pinned: [],
})
export function eligible(arts: Art[], hidden: string[], muted: string[]) {
  const blocked = new Set(hidden)
  const excluded = new Set(muted)
  return arts.filter((a) => !blocked.has(a.id) && !tags(a).some((t) => excluded.has(t)))
}

function distance(v: number[], w: number[]) {
  return Math.sqrt(v.reduce((d, x, i) => d + (x - w[i]) ** 2, 0) / 8)
}

// Greedy selection. Maintain the physical position of locked tiles where possible.
// On shuffle prioritize fresh photos, cycling older ones only when the pool runs out.
export function fill(r: Recipe, pool: Art[], recent: string[] = [], replace?: string): Recipe {
  const available = new Set(pool.map((a) => a.id))
  const pinned = r.pinned.filter((id) => available.has(id) && r.ids.includes(id))
  if (replace && (pinned.includes(replace) || !r.ids.includes(replace))) return r
  const slots = Array.from({ length: 6 }, (_, i) => {
    const id = r.ids[i]
    return id && available.has(id) && (pinned.includes(id) || (replace && id !== replace)) ? id : ''
  })
  const kept = slots.filter(Boolean).map((id) => byId[id])
  const queue = pool.filter((a) => (!r.cat || a.cat === r.cat) && !slots.includes(a.id))
  const target = normalize(r)
  // An explicit move toward either end should matter more than a neutral axis.
  const weights = target.map((v) => 1 + 4 * Math.abs(2 * v - 1) ** 3)
  const mass = weights.reduce((total, w) => total + w, 0)
  const costs = new Map(
    queue.map((a) => [
      a.id,
      Math.sqrt(a.v.reduce((d, x, i) => d + weights[i] * (x - target[i]) ** 2, 0) / mass),
    ]),
  )
  const recency = new Map(recent.map((id, i) => [id, (i + 1) / Math.max(1, recent.length)]))
  for (let i = 0; i < slots.length; i++) {
    if (slots[i] || !queue.length || (replace && r.ids[i] !== replace)) continue
    let best = Infinity,
      at = -1
    for (const [j, a] of queue.entries()) {
      let separation = 1
      for (const prev of kept) {
        const diff = distance(prev.v, a.v) + (a.cat !== prev.cat ? 0.15 : 0)
        separation = Math.min(separation, diff)
      }
      const age = recency.get(a.id)
      const cost =
        costs.get(a.id)! -
        ((0.68 * r.diversity) / 100) * separation +
        (age === undefined ? 0 : 2 + age * 0.6) +
        (recent.length && r.ids.includes(a.id) ? 3 : 0)
      if (cost < best) {
        at = j
        best = cost
      }
    }
    if (at >= 0) {
      const [pick] = queue.splice(at, 1)
      kept.push(pick)
      slots[i] = pick.id
    }
  }
  return { ...r, ids: slots.filter(Boolean), pinned }
}

export function restoreRecipe(r: Recipe, pool: Art[]) {
  if (r.ids.length && r.ids.every((id) => pool.some((a) => a.id === id))) return r
  const retained = r.ids.filter((id) => pool.some((a) => a.id === id))
  const next = fill({ ...r, pinned: retained }, pool)
  return { ...next, pinned: next.pinned.filter((id) => r.pinned.includes(id)) }
}

export function fromBoard(ids: string[], pool: Art[]) {
  const works = ids.map((id) => byId[id]).filter((a) => a && pool.includes(a))
  if (!works.length) return fill(seedRecipe(), pool)
  const r = seedRecipe(
    works[0].v.map((_, i) => works.reduce((sum, a) => sum + a.v[i], 0) / works.length),
  )
  r.ids = works.slice(0, 6).map((a) => a.id)
  r.pinned = r.ids.slice(0, Math.min(2, r.ids.length))
  return fill(r, pool)
}

export function nextRecent(recent: string[], ids: string[]) {
  return recent.filter((id) => !ids.includes(id)).concat(ids)
}

export function compareRecipes(a: Recipe, b: Recipe) {
  const changes = a.axes
    .map((from, i) => ({ i, from, to: b.axes[i], delta: b.axes[i] - from }))
    .filter((x) => x.delta)
    .sort((l, r) => Math.abs(r.delta) - Math.abs(l.delta))
  return { changes, shared: b.ids.filter((id) => a.ids.includes(id)).length }
}

// Each direction is a concrete styling option, not a claim about the person.
export function ideas(r: Recipe, zh: boolean) {
  const t = (a: string, b: string) => (zh ? a : b)
  const [chroma, warm, light, detail, symmetry, time, material, energy] = r.axes
  const colors = boardColors(r.ids.map((id) => byId[id])).map((c) => c.toUpperCase())
  if (!colors.length) return []
  const base = light >= 50 ? colors.at(-1)! : colors[0]
  const accent =
    colors
      .filter((c) => c !== base)
      .sort((x, y) => {
        const range = (hex: string) => {
          const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
          return Math.max(...rgb) - Math.min(...rgb)
        }
        return range(y) - range(x)
      })[0] ?? base
  const options: Record<Cat, string[]> = {
    photo: [
      warm >= 50
        ? t('在傍晚侧光里拍一张近景', 'Shoot a close-up in late afternoon side light')
        : t('到背阴处用天空散射光拍一张近景', 'Shoot a close-up in open shade under skylight'),
      energy >= 50
        ? t(
            '让一个移动的主体穿过画面，连拍三张。',
            'Shoot three frames of a subject moving across the scene.',
          )
        : t(
            '固定机位，等移动的人物离开画面。',
            'Keep the camera still and wait for people to leave the frame.',
          ),
    ],
    fashion: [
      time >= 50
        ? t('用直线剪裁的外套做主件', 'Start with a clean-cut jacket')
        : t('用有旧质感的衬衫做主件', 'Build around a vintage shirt'),
      detail >= 50
        ? t(
            '叠穿两种不同纹理，再用配件呼应主色。',
            'Layer two textures and match an accessory to the base color.',
          )
        : t(
            '鞋和包用同一色系，只留一个配件。',
            'Match your bag to your shoes and keep just one accessory.',
          ),
    ],
    space: [
      material >= 50
        ? t('用金属或磨砂玻璃搭配主家具', 'Pair the main furniture with metal or frosted glass')
        : t('用原木或亚麻搭配主家具', 'Pair the main furniture with linen or natural wood'),
      light >= 50
        ? t(
            '窗边留出通道，用浅色织物反光。',
            'Clear the space by a window and reflect light with pale fabric.',
          )
        : t(
            '关掉顶灯，分开设置两处局部照明。',
            'Turn off the overhead light and set up two pools of lamplight.',
          ),
    ],
    architecture: [
      symmetry >= 50
        ? t(
            '沿建筑中轴取景，让两侧边线对齐',
            'Align the camera with the central axis of the facade',
          )
        : t(
            '站在转角，把消失点放在画面一侧',
            'Shoot from a corner with the vanishing point off-center',
          ),
      detail >= 50
        ? t('用窗格或立面细节填满画面。', 'Fill the frame with windows or facade details.')
        : t(
            '为一面干净的墙或天空留出三分之一画幅。',
            'Leave one third of the frame for a blank wall or sky.',
          ),
    ],
    art: [
      light >= 50
        ? t(
            '在白纸上薄涂一层底色，留出最亮的纸白',
            'Lay down a pale wash and leave the highlights as bare paper',
          )
        : t(
            '用深色铺满底面，趁湿擦出主体的亮部',
            'Cover the paper with a dark wash and lift out the highlights while it is wet',
          ),
      energy >= 50
        ? t(
            '沿对角线用三笔浓色画出动势。',
            'Add three bold strokes along a diagonal to suggest motion.',
          )
        : t(
            '用平缓的横笔收尾，把最清晰的边缘留给主体。',
            'Finish with level strokes and keep the sharpest edge on the subject.',
          ),
    ],
    design: [
      symmetry >= 50
        ? t(
            '把海报分成两栏，让标题和主图共用一条中轴',
            'Split the poster into two columns and center the title and image on the same axis',
          )
        : t(
            '把标题靠左上角排，主图从右下角切入',
            'Set the headline at the top left and crop the image into the bottom right',
          ),
      detail >= 50
        ? t(
            '用三档字号区分标题、日期和说明，再重复一个小图形。',
            'Use three type sizes for the title, date and notes, then repeat one small motif.',
          )
        : t(
            '只用一种字体，至少空出三分之一的版面。',
            'Use one typeface and leave at least a third of the page empty.',
          ),
    ],
    nature: [
      warm >= 50
        ? t(
            '在日落前从侧面拍山脊或树梢，让轮廓透出金光',
            'Frame a ridge or treetops in golden side light just before sunset',
          )
        : t(
            '在日出前取景，让天光勾出蓝灰色的山脊或树梢',
            'Frame the blue-grey silhouette of a ridge or treetops before sunrise',
          ),
      detail >= 50
        ? t(
            '把近处的枝叶放在一角，分出前景、中景和远景。',
            'Place nearby leaves in one corner to separate the foreground, middle distance and horizon.',
          )
        : t(
            '把地平线压到下三分之一，让天空占满其余画面。',
            'Keep the horizon on the lower third and fill the rest of the frame with sky.',
          ),
    ],
    life: [
      material >= 50
        ? t(
            '在窗边摆一只玻璃杯和一把金属勺，让两道反光交叠',
            'Arrange a glass and a metal spoon by a window so their reflections overlap',
          )
        : t(
            '把粗陶杯放在亚麻布上，让窗边侧光照出纹理',
            'Place a stoneware cup on linen and let side light reveal both textures',
          ),
      energy >= 50
        ? t(
            '倒入茶水，连拍几张，选出水面刚泛起涟漪的一张。',
            'Pour in tea and shoot a short burst to catch the first ripples.',
          )
        : t(
            '等水面平静，从正上方拍下杯沿和斜落的影子。',
            'Wait for the tea to settle and photograph the rim and its angled shadow from above.',
          ),
    ],
  }
  const cats = r.cat ? [r.cat] : categories
  return [
    [
      t('用色', 'Color'),
      t(
        '以 ' +
          base +
          ' 打底，' +
          accent +
          (chroma >= 55 ? ' 用在第二个大色块上。' : ' 只作小面积点缀。'),
        'Use ' +
          base +
          ' as a base and ' +
          accent +
          (chroma >= 55 ? ' for a second color block.' : ' for small accents.'),
      ),
    ],
    ...cats.map((cat) => [category(cat, zh), options[cat].join(zh ? '，' : '. ')]),
  ]
}

export function creativeBrief(r: Recipe, zh: boolean) {
  const photos = r.ids.map((id) => byId[id])
  const t = (a: string, b: string) => (zh ? a : b)
  return (
    [
      '# TasteDNA · ' + titleFor(r, zh),
      t('## 创作建议', '## Creative directions'),
      ideas(r, zh)
        .map(([topic, tip]) => '- **' + topic + '**  ' + tip)
        .join('\n'),
      t('## 五色色卡', '## Swatches'),
      boardColors(photos)
        .map((c) => c.toUpperCase())
        .join(' · '),
      t('## 方案参数', '## Recipe'),
      (r.cat ? category(r.cat, zh) : t('所有领域', 'All categories')) +
        ' · ' +
        t('多样性 ', 'Variety ') +
        r.diversity +
        '%',
      labels(zh)
        .map(([l, h], i) => '- ' + l + ' (0) — ' + h + ' (100) · ' + r.axes[i])
        .join('\n'),
      t('## 参考作品', '## Gallery credits'),
      photos
        .map(
          (a, i) =>
            i +
            1 +
            '. [' +
            workTitle(a, zh).replace(/[\[\]]/g, '') +
            ' · ' +
            a.id +
            '](' +
            a.url +
            ') · ' +
            attribution(a) +
            (r.pinned.includes(a.id) ? t(' · 已锁定', ' · Locked') : ''),
        )
        .join('\n'),
    ].join('\n\n') + '\n'
  )
}
