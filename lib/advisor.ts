import type { Entry } from './archive'
import { allIds, isCorrect, type Journal } from './campJournal'
import { lessonCopy } from './campCourse'
import type { Art } from './engine'
import { visualAxes } from './insightSignals'
import { axisNames, toneName } from './photoInsights'
import type { PersonalPhoto } from './photoTypes'
import type { StyleRecord } from './styleArchive'
import type { Visual } from './reference'
import catalogue from './reference-index.json'
import { oklab } from './colorMatch'

export type Goal = 'balance' | 'light' | 'color' | 'frame'
export type AdvisorInput = {
  photo: PersonalPhoto
  zh: boolean
  goal: Goal
  items: Art[]
  likes: string[]
  target?: number[]
  history: Entry[]
  journal: Journal
  styles: StyleRecord[]
  excludeId?: string
  variant: number
}
export type Advice = {
  title: string
  strength: string
  adjust: string
  why: string
  axis: number
  values: number[]
  baseline?: number[]
  personal: string[]
  task: { title: string; steps: string[]; day: number }
  references: { id: string; reason: string }[]
}

const library: Record<string, Visual> = catalogue
const tr = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const percent = (n: number) => Math.round(n * 100)
const positions = [
  [
    '左上角',
    '上方偏左',
    '上方偏右',
    '右上角',
    '左侧偏上',
    '中央偏左上',
    '中央偏右上',
    '右侧偏上',
    '左侧偏下',
    '中央偏左下',
    '中央偏右下',
    '右侧偏下',
    '左下角',
    '下方偏左',
    '下方偏右',
    '右下角',
  ],
  [
    'top left corner',
    'upper edge, left of center',
    'upper edge, right of center',
    'top right corner',
    'upper left edge',
    'upper left of center',
    'upper right of center',
    'upper right edge',
    'lower left edge',
    'lower left of center',
    'lower right of center',
    'lower right edge',
    'bottom left corner',
    'lower edge, left of center',
    'lower edge, right of center',
    'bottom right corner',
  ],
]

// Each layout cell is the mean luma in one tile minus the mean for the whole frame.
// Avoid treating a small numerical difference between nearly flat tiles as a focal point.
function reading(photo: PersonalPhoto, axis: number, values: number[], zh: boolean) {
  const t = tr(zh)
  const { layout, palette, raw } = photo.visual
  const max = Math.max(...layout),
    min = Math.min(...layout)
  const gap = percent(max - min)
  const active = positions[zh ? 0 : 1][layout.indexOf(max)]
  const color = palette.reduce((a, b) => (a.weight >= b.weight ? a : b))
  const name = toneName(color.hex, zh)
  const value = values[axis]
  const axisName = axisNames(zh)[axis]
  const key = t(
    axisName + '在馆藏中位于第 ' + value + ' 百分位。',
    axisName + ' ranks at percentile ' + value + ' in the gallery.',
  )
  const distribution = t(
    '明暗网格中，最亮与最暗两格相差全灰阶的 ' + gap + '%。',
    'The brightest and darkest tiles span ' + gap + '% of the grayscale range.',
  )
  const share = percent(color.weight)
  const why =
    key +
    (zh ? '' : ' ') +
    (axis < 2
      ? t(name + '约占画面的 ' + share + '%。', name + ' covers about ' + share + '% of the frame.')
      : distribution)
  const result = (
    title: string,
    strength: string,
    adjust: string,
    exercise: string,
    first: string,
    second: string,
    check: string,
  ) => ({ title, strength, adjust, why, exercise, steps: [first, second, check] })
  if (axis === 2) {
    const dark = value < 35,
      bright = value > 65
    return result(
      gap < 8
        ? t('给柔光添一点起伏', 'A little shape in even light')
        : dark
          ? t('让暗处托住光', 'Light held by shadow')
          : bright
            ? t('在亮处留下纹理', 'Texture in the light')
            : t('跟着亮处看', 'Follow the light'),
      gap < 8
        ? t(
            '各处受光接近，视线可以从容地扫过整个画面。',
            'Light falls evenly, giving the eye room to roam.',
          )
        : t(
            '最亮的一格在' +
              active +
              '。' +
              (dark
                ? '大片暗调衬出了这处亮色。'
                : bright
                  ? '明快的底色里，还留着一处更亮的落点。'
                  : '这里适合作为视线的起点。'),
            'The brightest tile is at the ' +
              active +
              '. ' +
              (dark
                ? 'It stands out against the low tones.'
                : bright
                  ? 'It adds a glint to an already light frame.'
                  : 'It gives the eye a place to start.'),
          ),
      gap < 8
        ? t(
            '试着用侧光，让一小片阴影进入画面，看看轮廓会不会更清晰。',
            'Try side lighting and let a small shadow define an edge.',
          )
        : dark
          ? t(
              '在背光一侧放一张白纸，给暗部补一点光，保留原有的深色基调。',
              'Bounce light into the shadows with white paper and keep the deep tones.',
            )
          : t(
              '先对亮处测光，略降曝光，看看那里能否多留下几层明暗。',
              'Meter the bright area, then lower exposure slightly to see if more tones appear.',
            ),
      t('同一机位，两种光', 'One viewpoint, two lights'),
      t(
        '选一件有纹理的物品，固定机位拍一张。',
        'Frame a textured object and make a first exposure.',
      ),
      gap < 8
        ? t('从侧面打光，再拍一张。', 'Light it from the side for the second shot.')
        : dark
          ? t(
              '把白纸移近背光面，再拍一张。',
              'Move a white card toward the shadow side and shoot again.',
            )
          : t(
              '把曝光调低约三分之一档，再拍一张。',
              'Reduce the exposure by about a third of a stop and shoot again.',
            ),
      t(
        '放大同一处纹理，看哪张的层次更清楚。',
        'Zoom in on the same patch and compare how much texture survives.',
      ),
    )
  }
  if (axis === 1) {
    const warm = raw[1] > 0
    return result(
      warm
        ? t('给暖色留一点冷', 'A cool note among the warm tones')
        : t('在冷调里放一点暖', 'A warm note in a cool frame'),
      t(
        (warm ? '暖色' : '冷色') +
          '把画面连在一起。可以从面积最大的' +
          name +
          '区域开始，看相邻颜色怎样过渡。',
        'The ' +
          (warm ? 'warm' : 'cool') +
          ' cast ties the frame together. Trace the colors around the largest patch of ' +
          name.toLowerCase() +
          '.',
      ),
      warm
        ? t(
            '试着在画面边缘留一点偏蓝的阴影，让暖色更显眼。',
            'Keep a small blue shadow near the edge so the warmth stands out.',
          )
        : t(
            '试着只留一小块暖色，放在希望视线停下的位置。',
            'Add one warm accent where you want the eye to rest.',
          ),
      t('一小块对比色', 'A single accent'),
      t(
        '找一处和照片色调相近的背景，先拍下它。',
        'Take a picture of a background with a similar cast.',
      ),
      warm
        ? t(
            '放入一件浅蓝小物，保持光线和白平衡不变。',
            'Add a pale blue object without changing light or white balance.',
          )
        : t(
            '加一件琥珀色小物，保持光线和白平衡不变。',
            'Add an amber object without changing light or white balance.',
          ),
      t(
        '再拍一张，比较两张照片里第一眼看到的位置。',
        'Shoot again and compare where you look first.',
      ),
    )
  }
  if (axis === 0) {
    const vivid = value > 60
    return result(
      vivid
        ? t('浓色也需要留白', 'Give vivid color some room')
        : value < 35
          ? t('让浅淡的颜色说话', 'Subtle color, clear shapes')
          : t('把主色放大一点', 'Give one color more space'),
      t(
        name +
          '是占比最大的色块。' +
          (vivid
            ? '浓郁的颜色能让视线迅速聚拢。'
            : value < 35
              ? '低饱和的配色让明暗变化更容易被看见。'
              : '可以沿着它与相邻颜色的边界读图。'),
        name +
          ' occupies the largest area. ' +
          (vivid
            ? 'The rich palette draws attention quickly.'
            : value < 35
              ? 'The muted palette gives tonal differences room to show.'
              : 'Follow its edges to see how adjacent colors meet.'),
      ),
      vivid
        ? t(
            '换个角度，试着让一块素色背景靠近最鲜艳的部分。',
            'Change your angle to put a plain background behind the strongest color.',
          )
        : t(
            '保留大面积底色，只加一个更鲜明的色点，看看它能否带动视线。',
            'Keep the broad base color and test one vivid accent as a focal point.',
          ),
      t('只换背景', 'Change just the background'),
      t(
        '把一件彩色小物放在相近色的背景前拍一张。',
        'Photograph a colorful object against a similar hue.',
      ),
      t(
        '换成同样明亮的灰色背景，保持构图重拍。',
        'Use a gray backdrop of similar brightness and repeat the framing.',
      ),
      t(
        '把两张图缩成小图，比较哪个色点更突出。',
        'View both as thumbnails and see which accent stands out.',
      ),
    )
  }
  if (axis === 3) {
    const dense = value > 60
    return result(
      dense
        ? t('在纹理之间留一口气', 'A pause between textures')
        : t('用一条边缘引路', 'Let one edge lead'),
      dense
        ? t(
            '画面里有不少细小的明暗转折，适合放大慢看。',
            'Frequent small changes in light reward a closer look.',
          )
        : t(
            '局部明暗变化相对平缓，单独一条清晰的边缘就能引导视线。',
            'Local contrasts are fairly gentle, so a single crisp edge can lead the eye.',
          ),
      dense
        ? t(
            '把取景框向纹理较少的一侧移动一点，给密集的细节留出停顿。',
            'Shift toward a plainer area to give the dense texture a quiet margin.',
          )
        : t(
            '让一条线从画面边缘伸进来，试着把它指向想强调的位置。',
            'Bring a line in from the edge and aim it at the area you want to emphasize.',
          ),
      t('给纹理换个边框', 'Reframe a texture'),
      t('找一面有纹理的墙，先让它铺满画面。', 'Fill the frame with a textured surface.'),
      t(
        '后退一点，让一侧出现一条平整的边。',
        'Step back to include a smooth strip along one edge.',
      ),
      t('比较两张照片，哪一张能让视线停留得更久？', 'Which picture holds your gaze longer?'),
    )
  }
  const even = value > 60
  return result(
    even
      ? t('打破一点对称', 'A small break in symmetry')
      : value < 35
        ? t('让两侧彼此呼应', 'Balance unequal halves')
        : t('试试移动中线', 'Move the center line'),
    even
      ? t(
          '沿中线对折，左右的明暗分布相近，画面有安定感。',
          'Light and dark roughly mirror each other across the center, giving the frame stability.',
        )
      : gap >= 8
        ? t(
            '最亮的一格在' + active + '，可以从这里开始比较两侧的视觉分量。',
            'The brightest tile is at the ' +
              active +
              '. Use it to compare the visual weight of the two sides.',
          )
        : t(
            '大片区域亮度接近，适合从细小的左右差异里寻找节奏。',
            'Broad areas share similar brightness. Look for rhythm in small differences between the two sides.',
          ),
    even
      ? t(
          '往侧面挪半步，让一处亮色偏离中线，看看画面会不会更生动。',
          'Step sideways to move one highlight off center and see if the frame comes alive.',
        )
      : t(
          '试着把最醒目的轮廓移近中线，观察两边的空隙是否更平衡。',
          'Move a strong outline toward the center and compare the space on either side.',
        ),
    t('中线与三分线', 'Center or third'),
    t('找一扇门或窗，正对中心拍一张。', 'Face a door or window squarely and center it.'),
    t(
      '保持距离，把中心移到画面的三分线再拍一次。',
      'Keep the distance and move its center to a third of the frame.',
    ),
    t(
      '遮住一半画面再放开，感受另一侧增加了多少分量。',
      'Cover half of each picture, then reveal it to see how the other side changes the balance.',
    ),
  )
}

const metrics = new Map<string, number[]>()
function ranks(id: string) {
  if (!metrics.has(id)) metrics.set(id, visualAxes([library[id]]))
  return metrics.get(id)!
}
function paletteMean(photo: Visual) {
  return photo.palette.reduce(
    (avg, c) => {
      const lab = oklab(c.hex)
      return avg.map((x, i) => x + c.weight * lab[i])
    },
    [0, 0, 0],
  )
}
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((n, i) => n - b[i]))

function suggestions(
  input: AdvisorInput,
  works: Art[],
  liked: Set<string>,
  values: number[],
  axis: number,
  baseline?: number[],
) {
  const { photo, excludeId, zh, variant } = input
  const t = tr(zh)
  const hue = paletteMean(photo.visual)
  const candidates = works
    .filter((a) => a.id !== excludeId && a.id !== photo.id.replace(/^local-sample-/, ''))
    .map((a) => {
      const visual = library[a.id]
      const v = ranks(a.id)
      const gap = v[axis] - values[axis]
      const other = distance(
        v.filter((_, i) => i !== axis),
        values.filter((_, i) => i !== axis),
      )
      const close =
        distance(v, values) +
        70 * distance(hue, paletteMean(visual)) +
        28 * distance(photo.visual.layout, visual.layout)
      const stretch = other + 2 * Math.abs(Math.abs(gap) - 40) + (Math.abs(gap) < 20 ? 100 : 0)
      return { a, v, close, stretch }
    })
  const refs: Advice['references'] = []
  const selected = new Set<string>()
  const axisLabel = axisNames(zh)[axis]
  const pick = (
    score: (row: (typeof candidates)[number]) => number,
    reason: (row: (typeof candidates)[number]) => string,
  ) => {
    const pool = candidates
      .filter((r) => !selected.has(r.a.id))
      .sort((x, y) => score(x) - score(y) || x.a.id.localeCompare(y.a.id))
    if (!pool.length) return
    const count = Math.min(pool.length, 6)
    const row = pool[Number.isSafeInteger(variant) ? Math.abs(variant) % count : 0]
    selected.add(row.a.id)
    refs.push({ id: row.a.id, reason: reason(row) })
    return row.a.cat
  }
  const category = pick(
    (r) => r.close,
    (r) => {
      const gaps = r.v.map((v, i) => Math.abs(v - values[i]))
      const best = gaps.indexOf(Math.min(...gaps))
      const feature = axisNames(zh)[best]
      return t(
        gaps[best]
          ? '对照' + feature + '，两图相差 ' + gaps[best] + ' 个百分位点。'
          : '两图的' + feature + '处在同一百分位。',
        gaps[best]
          ? 'Compare ' +
              feature.toLowerCase() +
              '. The gap is ' +
              gaps[best] +
              (gaps[best] === 1 ? ' percentile point.' : ' percentile points.')
          : feature + ' ranks at the same percentile in both.',
      )
    },
  )
  pick(
    (r) => r.stretch,
    (r) =>
      t(
        '换个角度看' + axisLabel + '，从第 ' + values[axis] + ' 到第 ' + r.v[axis] + ' 百分位。',
        'Compare ' +
          axisLabel.toLowerCase() +
          ' at percentiles ' +
          values[axis] +
          ' and ' +
          r.v[axis] +
          '.',
      ),
  )
  pick(
    (r) =>
      (r.a.cat === category ? 12 : 0) +
      (baseline ? distance(r.v, baseline) : r.close) +
      (liked.has(r.a.id) ? -300 : 0),
    (r) => {
      const from = liked.has(r.a.id)
        ? t('回看你选过的作品', 'Revisit your pick')
        : t('再看一件作品', 'One more study')
      return t(
        from +
          '，' +
          [
            '找出颜色最鲜明的一角。',
            '看看冷暖色各占多大面积。',
            '看亮处把视线引向哪里。',
            '看看纹理在哪里停下来。',
            '沿中线对比两边的明暗。',
          ][axis],
        from +
          '. ' +
          [
            'Find the strongest patch of color.',
            'Compare the areas of warm and cool color.',
            'Follow the highlights across the frame.',
            'Notice where the texture stops.',
            'Compare both sides of the vertical midline.',
          ][axis],
      )
    },
  )
  return refs
}

export function advise(input: AdvisorInput): Advice {
  const { photo, zh, items, goal, likes, target, history, journal, styles } = input
  const t = tr(zh)
  const pool = new Map(items.filter((a) => Object.hasOwn(library, a.id)).map((a) => [a.id, a]))
  const works = [...pool.values()]
  const liked = new Set(likes.filter((id) => pool.has(id)))
  const values = visualAxes([photo.visual])
  const profile =
    target &&
    target.length >= 5 &&
    target.slice(0, 5).every((n) => Number.isFinite(n) && n >= 0 && n <= 1)
  const useProfile =
    profile &&
    (likes.length === 0
      ? target.slice(0, 5).some((x) => x !== 0.5)
      : liked.size === new Set(likes).size)
  const baseline = useProfile
    ? target!.slice(0, 5).map(percent)
    : liked.size
      ? visualAxes([...liked].map((id) => library[id]))
      : undefined
  const axisPool =
    goal === 'light' ? [2] : goal === 'color' ? [0, 1] : goal === 'frame' ? [3, 4] : [0, 1, 2, 3, 4]
  const [sat, warmth] = photo.visual.raw
  const eligible = axisPool.filter((i) => i !== 1 || (sat > 0.045 && Math.abs(warmth) >= 0.03))
  const run = journal.runs[0]
  const answered = run
    ? run.plan.flatMap((d, i) =>
        run.answers[i]?.answer && allIds(d).every((id) => pool.has(id)) ? [i] : [],
      )
    : []
  const missed = answered.filter(
    (i) => !isCorrect(run.plan[i], run.answers[i]) && !run.answers[i].reviewed,
  )
  const priority = (i: number) =>
    Math.abs(values[i] - 50) +
    (baseline ? Math.abs(values[i] - baseline[i]) * 0.25 : 0) +
    (missed.some((j) => run.plan[j].axis === i) ? 10 : 0)
  const axis = eligible.sort((a, b) => priority(b) - priority(a))[0]
  const { exercise, steps, ...copy } = reading(photo, axis, values, zh)
  if (goal === 'balance') {
    const { palette, layout } = photo.visual
    const color = palette.reduce((a, b) => (a.weight >= b.weight ? a : b))
    const name = toneName(color.hex, zh)
    const peak = Math.max(...layout)
    const area = positions[zh ? 0 : 1][layout.indexOf(peak)]
    const even = peak - Math.min(...layout) < 0.08
    const dense = values[3] >= 70
    const light = values[2] >= 70,
      dark = values[2] <= 30
    copy.title = even
      ? t(name + '里的柔光', 'Even light in ' + name.toLowerCase())
      : dense
        ? t(name + '与细密的纹理', 'Texture in ' + name.toLowerCase())
        : light
          ? t('亮调里的' + name, name + ' in high key')
          : dark
            ? t('暗调里的' + name, name + ' in low key')
            : t('从' + name + '看向亮处', 'From ' + name.toLowerCase() + ' to light')
    copy.strength = t(
      name +
        '占画面约 ' +
        percent(color.weight) +
        '%，' +
        (even
          ? '各区明暗接近，适合观察细微的颜色变化。'
          : '最亮的一格在' +
            area +
            '。' +
            (dense
              ? '先看大色块，再看细节，更容易读出层次。'
              : '从这里向画面深处看，感受光线怎样变柔。')),
      name +
        ' covers about ' +
        percent(color.weight) +
        '% of the frame. ' +
        (even
          ? 'The even light makes subtle shifts in color easier to study.'
          : 'The brightest tile is at the ' +
            area +
            '. ' +
            (dense
              ? 'Take in the broad colors before moving closer to the texture.'
              : 'From there, follow the light as it fades.')),
    )
    copy.why = t(
      axisNames(zh)[axis] +
        '位于馆藏第 ' +
        values[axis] +
        ' 百分位，画面平均亮度位于第 ' +
        values[2] +
        ' 百分位。',
      axisNames(zh)[axis] +
        ' ranks at percentile ' +
        values[axis] +
        ' in the gallery. Mean brightness ranks at ' +
        values[2] +
        '.',
    )
    if (axis === 2)
      copy.why = t(
        '亮度位于馆藏第 ' + values[2] + ' 百分位，细节位于第 ' + values[3] + ' 百分位。',
        'Brightness ranks at percentile ' +
          values[2] +
          ' in the gallery. Detail ranks at ' +
          values[3] +
          '.',
      )
  }
  const personal: string[] = []
  const focus = axisNames(zh)[axis]
  const curr = values[axis]
  if (baseline) {
    const n = baseline[axis]
    const direction = n > curr ? 1 : 0
    const next = [
      [
        t('想靠近这个倾向，可减少鲜艳色块的面积。', 'Try a smaller patch of vivid color.'),
        t('想靠近这个倾向，可试试更鲜明的底色。', 'Try a more saturated background.'),
      ],
      [
        t('想靠近这个倾向，可试试背阴处的光。', 'Try taking a shot in open shade.'),
        t('想靠近这个倾向，可试试一盏暖灯。', 'Try adding a warm lamp.'),
      ],
      [
        t('想靠近这个倾向，可以留出更多阴影。', 'Try leaving more of the frame in shadow.'),
        t('想靠近这个倾向，可换到浅色背景前。', 'Try moving in front of a lighter backdrop.'),
      ],
      [
        t(
          '想靠近这个倾向，可给背景多留一点空白。',
          'Try leaving more empty space in the background.',
        ),
        t('想靠近这个倾向，可用侧光突出纹理。', 'Try raking light across a texture.'),
      ],
      [
        t('想靠近这个倾向，可以让一侧落入阴影。', 'Try leaving one side in shadow.'),
        t('想靠近这个倾向，可以让两侧受光更均匀。', 'Try lighting both sides evenly.'),
      ],
    ][axis][direction]
    const source = useProfile
      ? t('你的偏好画像', 'Your profile')
      : t('你选过的作品均值', 'Your selection average')
    personal.push(
      t(
        '这张照片的' +
          focus +
          '为 ' +
          curr +
          '，' +
          source +
          '为 ' +
          n +
          '。' +
          (Math.abs(n - curr) < 10 ? '两者较接近。' : next),
        source +
          ' puts ' +
          focus.toLowerCase() +
          ' at ' +
          n +
          ', compared with ' +
          curr +
          ' here. ' +
          (Math.abs(n - curr) < 10 ? 'They are close.' : next),
      ),
    )
  }
  // Historical targets are frozen with their original inputs. Never rely on
  // a snapshot that includes a now-hidden selection, or repeat today's profile.
  const old = history
    .slice()
    .reverse()
    .find(
      (h) =>
        h.ids.length &&
        h.ids.every((id) => pool.has(id)) &&
        Number.isFinite(h.target[axis]) &&
        percent(h.target[axis]) !== baseline?.[axis],
    )
  if (old) {
    const prior = percent(old.target[axis])
    personal.push(
      t(
        '较早一份审美档案的' +
          focus +
          '为 ' +
          prior +
          '，与本张相差 ' +
          Math.abs(curr - prior) +
          ' 点。',
        'An earlier profile put ' +
          focus.toLowerCase() +
          ' at ' +
          prior +
          ', a gap of ' +
          Math.abs(curr - prior) +
          ' points.',
      ),
    )
  }
  const stage = styles.slice().sort((a, b) => b.at - a.at)[0]?.stats
  if (stage) {
    const diff = values.map((v, i) => Math.abs(v - stage.axes[i]))
    const k = diff.indexOf(Math.max(...diff))
    const label = axisNames(zh)[k]
    personal.push(
      diff[k] === 0
        ? t(
            '五项指标都与最近保存的照片风格档案一致。',
            'All five measures match your latest saved photo style.',
          )
        : t(
            '和最近保存的照片风格相比，' +
              label +
              '变化最明显，从 ' +
              stage.axes[k] +
              ' 到 ' +
              values[k] +
              '。',
            label +
              ' differs most from your latest saved photo style, from ' +
              stage.axes[k] +
              ' to ' +
              values[k] +
              '.',
          ),
    )
  }
  const related = (i: number) => run.plan[i].axis === axis
  const lesson = missed.find(related) ?? answered.find(related)
  const day = lesson ?? [2, warmth > 0 ? 0 : 5, curr >= 50 ? 6 : 1, 3, 4][axis]
  if (lesson !== undefined) {
    const name = lessonCopy(lesson, zh).title
    const p = run.answers[lesson]
    personal.push(
      missed.includes(lesson)
        ? t(
            '本轮「' + name + '」初答时选错了。试着用下方任务再辨认一次。',
            'You missed “' + name + '” on the first try. Revisit it with the exercise below.',
          )
        : p.reviewed
          ? t(
              '你已在复练中答对「' + name + '」，可以把观察用到实拍中。',
              'You got “' + name + '” right on retry. Apply that observation to a shoot.',
            )
          : t(
              '本轮「' + name + '」已答对，试着在拍摄时主动控制' + focus + '。',
              'You got “' +
                name +
                '” right. Try controlling ' +
                focus.toLowerCase() +
                ' in your next shot.',
            ),
    )
  }
  return {
    ...copy,
    axis,
    values,
    baseline,
    personal,
    task: { title: exercise, steps, day },
    references: suggestions(input, works, liked, values, axis, baseline),
  }
}
