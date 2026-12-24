import type { Art } from './engine'
import { byId, personalized } from './gallery'
import { eligible } from './recipes'

type Role = { zh: string; en: string; choices: string[] }
export type Scene = {
  slug: string
  zh: string
  en: string
  cover: string
  brief: [string, string]
  roles: Role[]
}

// Each column of the brief has its own subject constraints. A pinned layout
// example should never turn into a wallpaper or landscape after a reshuffle.
const role = (zh: string, en: string, ids: string): Role => ({ zh, en, choices: ids.split(' ') })
export const scenes: Scene[] = [
  {
    slug: 'weekend',
    zh: '周末穿搭',
    en: 'Weekend style',
    cover: 'f24743',
    brief: [
      '先从廓形里挑一套，再借街景里的颜色选外套或配饰。试着把最亮的颜色只用在一处。',
      'Choose a silhouette first. Borrow a color from the street for a jacket or accessory, keeping the brightest shade to one small detail.',
    ],
    roles: [
      role('整体廓形', 'Silhouette', 'f24743 f8593 f17613 f22312 f9953 f9002 f6252 f23934 f13887'),
      role('叠穿层次', 'Layering', 'f19755 f4382 f11464 f1328 f4959 f4950 f4080 f4419'),
      role('中性色', 'Neutrals', 'f19780 f8993 f24699 f24750 f4316 f23676 f24986 f19759'),
      role('配饰细节', 'Accessories', 'f4397 f2161 f12604 f5581 p24960'),
      role('街头造型', 'Street looks', 'f8331 f2247 f10552 f2202 f8391 f975 f1358 f12760'),
      role('街景配色', 'Street palette', 'a24917 a18729 a11965 a11453 a24519 a23439 a15248 a20899'),
    ],
  },
  {
    slug: 'home',
    zh: '家居焕新',
    en: 'Home refresh',
    cover: 's50003',
    brief: [
      '先选一张最接近你家采光的照片。把它的主色用在大件家具上，再从织物图案里挑一个小面积的对比色。',
      'Start with a room that gets light like yours. Use its main color for the largest piece of furniture and a contrasting thread from the pattern for small details.',
    ],
    roles: [
      role('空间布局', 'Room layout', 's50003 s50004 s50019 s50032 s50043 s1190 s16554 s21838'),
      role(
        '织物图案',
        'Pattern',
        'g141146 g141149 g194522 g141157 g141169 g141147 g141135 g141139',
      ),
      role('窗边光线', 'Window light', 's50014 s50013 s50024 s50062 s24624 s50002 s50060'),
      role('家具轮廓', 'Furniture', 's20161 s50039 s50108 s50054 s16332 s50027 s50031 s50057'),
      role('小件陈设', 'Small touches', 'l13217 s50045 s23708 s50098 s50035 l6948 s50041 l5974'),
      role('植物点缀', 'Greenery', 's50021 s4924 s3683 s50113 l3682 l25071'),
    ],
  },
  {
    slug: 'journey',
    zh: '旅行取景',
    en: 'Travel shots',
    cover: 'n61058',
    brief: [
      '试着用三个距离拍一段路。先收进远景，再等一个人走进画面，最后靠近一扇门或一片叶子拍细节。',
      'Plan three distances for one walk. Start wide, wait for someone to enter the frame, then move close to a doorway or leaf.',
    ],
    roles: [
      role(
        '开阔远景',
        'Wide view',
        'n61058 n61000 n61017 n61159 n61063 n61132 n61099 n61162 n61069 n61171',
      ),
      role(
        '引导线',
        'Leading lines',
        'a18729 n61019 n61075 n61078 n61137 n61086 n61193 p21220 p7249',
      ),
      role('人物比例', 'Human scale', 'p11869 p1973 p9408 p11861 p1570 p23489 n61020 a21040 a4288'),
      role(
        '建筑视角',
        'Architecture',
        'a11965 a6481 a5514 a10254 a19321 a17063 a5449 a16482 a6668',
      ),
      role('局部特写', 'Close detail', 'n61048 a17356 n61010 n61023 p50007 a21024 a20707 p4199'),
      role('入夜之前', 'Dusk', 'p19970 n61123 n61130 n61141 n61152 p1978 p11890 a4304 n61021'),
    ],
  },
  {
    slug: 'poster',
    zh: '海报设计',
    en: 'Poster design',
    cover: 'g9367027',
    brief: [
      '从旧招贴里找一处醒目的标题，再观察它和主体之间隔了多少空间。先用两种颜色画出大块关系，再补一行小字。',
      'Pick a headline and study the gap between type and subject. Start your sketch with two blocks of color, then add one line of smaller text.',
    ],
    roles: [
      role(
        '视觉主角',
        'Focal point',
        'g9367027 g91124875 g9171278 g91122791 g91123205 g953244 g9171432',
      ),
      role('标题位置', 'Headline', 'g224572 g9192628 g9219473 g9361418 g9192656 g9171174 g9193052'),
      role('轮廓与动势', 'Movement', 'g9619603 g91100926 g9360938 g91070986 g91070994 g9219309'),
      role('风景构图', 'Scenery', 'g91021929 g91123237 g9171310 g91016184 g91123507'),
      role('字体与图形', 'Type & shape', 'g91122517 g91071300 g91071306 g924352 g953172 g91314905'),
      role(
        '信息层次',
        'Hierarchy',
        'g91123519 g91016344 g91124211 g91125223 g91124664 g91121774 g91123111',
      ),
    ],
  },
  {
    slug: 'table',
    zh: '餐桌摄影',
    en: 'Food photography',
    cover: 'l10028',
    brief: [
      '把桌子移到窗边，先拍食材，再拍一双手入镜的瞬间。最后换个高度，留下一张能交代整桌关系的照片。',
      'Move the table near a window. Photograph an ingredient, capture the hands at work, then change height to show the whole setting.',
    ],
    roles: [
      role('倒入瞬间', 'The pour', 'l10028 l23407 l9 s19060 l24406'),
      role(
        '食材色块',
        'Ingredients',
        'l7486 l13023 l1369 l7476 l11386 l6879 l22998 l24831 l25076 p25024',
      ),
      role('双手入镜', 'Hands at work', 'l21751 l24854 l19517 l18232 l19731 l21493'),
      role('桌面摆放', 'Table setting', 'l18757 l22122 l19699 l4869 l12778 l1826 l7757 l20401'),
      role('杯具搭配', 'Cups & glasses', 'l14330 l12204 l5556 l7657 l12202 l1992 l20390 p3676'),
      role('甜点收尾', 'Dessert', 'l7138 l24325 l1111 l25026 l18308 l2791 l7720 p10207'),
    ],
  },
  {
    slug: 'exhibit',
    zh: '展览配色',
    en: 'Exhibition colors',
    cover: 'r136510',
    brief: [
      '把第一幅画当作展厅的主色，选一幅反差更强的作品放在转角。用最后一幅的深浅关系决定出口处的墙色。',
      'Let the first painting set the room color. Turn the corner with a contrasting work and borrow light and dark values from the last piece for the exit wall.',
    ],
    roles: [
      role(
        '开场主色',
        'Opening color',
        'r136510 r125234 r172828 r131338 r135310 r152499 r144967 r135185 r95272',
      ),
      role(
        '花与静物',
        'Still life',
        'r172894 r136207 r115067 r152833 r146148 r153724 r123249 r143237 r130391',
      ),
      role(
        '人物用色',
        'Portrait',
        'r135299 r128394 r102578 r155860 r111676 r127571 r135382 r167142 r130163',
      ),
      role('转角重音', 'Accent', 'r143278 r141639 r122351 r120225 r103244 r151904 r111654 r147393'),
      role(
        '墨色过渡',
        'Ink tones',
        'r149413 r149615 r129859 r142579 r160136 r152333 r149658 r145426 r136950',
      ),
      role(
        '出口光线',
        'Exit light',
        'r167560 r156858 r128074 r172815 r106088 r81391 r134072 r111470 r149665',
      ),
    ],
  },
]
export const sceneFor = (slug?: string) => scenes.find((s) => s.slug === slug) ?? scenes[0]

export function sceneChoices(
  scene: Scene,
  hidden: string[],
  muted: string[],
  target?: number[],
  positive: Art[] = [],
): string[][] {
  const examples = eligible(positive, hidden, muted)
  const used = new Set(examples.map((a) => a.id))
  return scene.roles.map((slot) => {
    const pool = eligible(
      slot.choices.map((id) => byId[id]),
      hidden,
      muted,
    )
    const list = target ? personalized(pool, target, examples, [], 0.22) : pool
    // Use favorites as references rather than immediately returning those same works.
    return [...list.filter((a) => !used.has(a.id)), ...list.filter((a) => used.has(a.id))].map(
      (a) => a.id,
    )
  })
}

export type SceneSheet = { ids: string[]; pinned: string[]; seen: string[] }
export type Rotation = 'keep' | 'shuffle' | 'rank' | number

// Empty roles keep their slot. Disjoint pools let each role cycle through all
// alternatives independently, including after filtering or hiding a pinned work.
export function composeScene(
  choices: string[][],
  previous?: SceneSheet,
  change: Rotation = 'keep',
): SceneSheet {
  const seen = previous?.seen ?? []
  const ids = choices.map((options, index) => {
    const id = previous?.ids[index]
    if (!options.length) return ''
    if (
      id &&
      options.includes(id) &&
      (previous?.pinned.includes(id) ||
        change === 'keep' ||
        (typeof change === 'number' && index !== change))
    )
      return id
    if (change === 'rank') return options[0]
    const alternatives = options.filter((o) => o !== id)
    const unseen = alternatives.find((o) => !seen.includes(o))
    return unseen ?? alternatives.sort((a, b) => seen.indexOf(a) - seen.indexOf(b))[0] ?? options[0]
  })
  const pinned = previous?.pinned.filter((id) => ids.includes(id)) ?? []
  if (change === 'keep' && previous && ids.every((id, i) => id === previous.ids[i])) return previous
  const history = change === 'rank' ? [] : seen.filter((o) => !ids.includes(o))
  return { ids, pinned, seen: [...history, ...ids.filter(Boolean)] }
}

export function pinScene(sheet: SceneSheet, id: string) {
  if (!id || !sheet.ids.includes(id)) return sheet
  const pinned = sheet.pinned.includes(id)
    ? sheet.pinned.filter((x) => x !== id)
    : [...sheet.pinned, id]
  return { ...sheet, pinned }
}

export function closestTrait(works: Art[], target: number[]) {
  if (!works.length) return null
  return target
    .map((value, i) => {
      const mean = Math.round((100 * works.reduce((sum, a) => sum + a.v[i], 0)) / works.length)
      const profile = Math.round(value * 100)
      return { i, mean, profile, gap: Math.abs(mean - profile) }
    })
    .sort((a, b) => a.gap - b.gap || Math.abs(b.profile - 50) - Math.abs(a.profile - 50))[0]
}
