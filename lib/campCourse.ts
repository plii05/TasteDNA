import type { Art } from './engine'

type Copy = {
  title: string
  short: string
  lead: string
  pick: string
  question: string
  tip: string
  exercise: string
}

// These describe the gallery measurements in scripts/features.py. The preference
// pair has no correct side. Only the separate comparison uses the day's axis.
const lessons: { axis: number; high: boolean; cn: Copy; en: Copy }[] = [
  {
    axis: 1,
    high: true,
    cn: {
      title: '光的温度',
      short: '暖色',
      lead: '让视线从最抢眼的颜色，慢慢移到整片背景。',
      pick: '如果要用一张图迎接新的一天，你会选哪张？',
      question: '哪一张的整体色调更暖？',
      tip: '先看占地最大的颜色。图库将每个像素的红色值减去蓝色值，再取全图平均。',
      exercise: '在窗边和暖灯下各拍一次白瓷碗，比较碗沿和碗底的颜色。',
    },
    en: {
      title: 'The warmth of light',
      short: 'Warmth',
      lead: 'Let your eye move from a bold accent to the background.',
      pick: 'Which image would you like to see as you start your day?',
      question: 'Which image is warmer overall?',
      tip: 'Look at the largest fields of color. Warmth measures the average difference between red and blue across the image.',
      exercise:
        'Photograph a white bowl by a window and under a warm lamp. Compare the rim and the base.',
    },
  },
  {
    axis: 2,
    high: false,
    cn: {
      title: '留住暗部',
      short: '暗调',
      lead: '一盏灯就能吸引视线，周围的阴影也有分量。',
      pick: '如果两张图各讲一个故事，你更想听哪一个？',
      question: '哪一张的平均亮度更低？',
      tip: '眯眼看亮块和暗块各占多少。把画面转成灰度后，所有像素的亮度都会参与平均。',
      exercise: '拍一盏亮着的台灯，再退两步拍一次。对比两张照片中暗处的面积。',
    },
    en: {
      title: 'Room for shadows',
      short: 'Shadows',
      lead: 'A lamp draws the eye. The shadows around it carry weight too.',
      pick: 'Which image tells a story you would like to follow?',
      question: 'Which image has lower average brightness?',
      tip: 'Squint to compare the sizes of light and dark areas. Every pixel in the grayscale image counts toward the average.',
      exercise:
        'Photograph a lit lamp, then step back and shoot again. Compare how much of each frame falls into shadow.',
    },
  },
  {
    axis: 0,
    high: true,
    cn: {
      title: '颜色的浓淡',
      short: '饱和度',
      lead: '从一小块鲜亮的颜色，看向周围更柔和的部分。',
      pick: '想借一组颜色做书封，你更喜欢哪张的配色？',
      question: '哪一张的平均饱和度更高？',
      tip: '看看有多少颜色显得鲜明，又有多少接近灰色。图库会把每个像素的饱和度取平均。',
      exercise: '给同一只杯子换上淡色和浓色两张桌布，各拍一张，看看杯子在什么底色上更突出。',
    },
    en: {
      title: 'Color intensity',
      short: 'Saturation',
      lead: 'Follow one vivid accent into the softer colors around it.',
      pick: 'Which palette would you borrow for a book cover?',
      question: 'Which image has higher average saturation?',
      tip: 'Notice how much of the image looks vivid and how much tends toward gray. Saturation is averaged across all pixels.',
      exercise:
        'Photograph the same cup on pale and vivid fabrics. Which background makes the cup stand out?',
    },
  },
  {
    axis: 3,
    high: true,
    cn: {
      title: '沿着纹理走',
      short: '细节',
      lead: '沿一条边缘慢慢看，留意明暗在哪里突然转折。',
      pick: '如果可以把其中一张放大挂在眼前，你选哪张？',
      question: '哪一张的局部明暗变化更强？',
      tip: '看细线、纹理和反差大的边缘。图库把图片缩到相同尺寸，比较相邻位置的明暗变化强度。',
      exercise: '拍一块平整的布，再揉出褶皱拍一次。对比布面出现的小块阴影。',
    },
    en: {
      title: 'Follow the grain',
      short: 'Texture',
      lead: 'Trace an edge and look for abrupt shifts in light.',
      pick: 'Which image would you enlarge for your wall?',
      question: 'Which image has stronger local changes in brightness?',
      tip: 'Look for fine lines, texture and crisp edges. The gallery resizes both images equally, then measures local shifts in light.',
      exercise:
        'Photograph a piece of fabric flat, then crumple it and shoot again. Compare the pockets of shadow.',
    },
  },
  {
    axis: 4,
    high: true,
    cn: {
      title: '把画面对折',
      short: '对称',
      lead: '想象把画面左右对折，看看亮处能否重合。',
      pick: '把这两张图做成明信片，你会留下哪一张？',
      question: '哪一张的左右明暗分布更对称？',
      tip: '沿竖直中线比较镜像位置。对应点之间的亮度差越小，明暗对称度越高。',
      exercise: '正对一扇窗拍一张，再横移半步拍一张。对比左右窗框外的亮暗变化。',
    },
    en: {
      title: 'Fold the frame',
      short: 'Symmetry',
      lead: 'Imagine folding each image in half. Do the highlights line up?',
      pick: 'Which image would you keep as a postcard?',
      question: 'Which image has more symmetrical lighting from left to right?',
      tip: 'Match points across the vertical center line. Smaller differences in brightness between mirrored points give higher symmetry.',
      exercise:
        'Photograph a window straight on, then step sideways and shoot again. Compare the light on either side.',
    },
  },
  {
    axis: 1,
    high: false,
    cn: {
      title: '阴影里的冷色',
      short: '冷色',
      lead: '再看一遍冷暖，这次让阴影也参与判断。',
      pick: '哪一张的氛围让你更愿意多停留一会儿？',
      question: '哪一张的整体色调更冷？',
      tip: '把背景和阴影也算进去。每个像素的红色值减去蓝色值，全图平均值越低，色调越冷。',
      exercise: '选一块跨过日照和阴影的浅色地面，分别取景拍下两侧，看看阴影偏什么颜色。',
    },
    en: {
      title: 'Cool in the shade',
      short: 'Cool tones',
      lead: 'Return to color temperature and give the shadows a closer look.',
      pick: 'Which atmosphere makes you want to linger?',
      question: 'Which image is cooler overall?',
      tip: 'Include shadows and background. Lower average values of red minus blue across the frame indicate cooler tones.',
      exercise:
        'Find pale paving in both sunlight and shade. Photograph each side and look for a tint in the shaded area.',
    },
  },
  {
    axis: 2,
    high: true,
    cn: {
      title: '让光铺开',
      short: '亮度',
      lead: '从最亮的一点出发，看看光在画面里铺了多远。',
      pick: '为这组练习选一张收尾的作品，你会用哪张？',
      question: '哪一张的平均亮度更高？',
      tip: '把两张图想成黑白照片。浅色区域占得越多、越亮，对整张图平均亮度的贡献越大。',
      exercise: '把同一件物品分别放在黑纸和白纸上，固定曝光各拍一张，选一张为本次练习收尾。',
    },
    en: {
      title: 'Where light spreads',
      short: 'Brightness',
      lead: 'Start with the brightest spot and see how far the light reaches.',
      pick: 'Which image would you choose to close this series?',
      question: 'Which image has higher average brightness?',
      tip: 'Picture both in grayscale. The larger and lighter a pale area is, the more it contributes to the average brightness.',
      exercise:
        'Photograph the same object on black and white paper with exposure locked. Choose a closing image for the series.',
    },
  },
]

export function lessonCopy(day: number, zh: boolean): Copy {
  const lesson = lessons[day]
  if (!lesson) throw new RangeError('Invalid day')
  return { ...(zh ? lesson.cn : lesson.en) }
}

const metrics = [
  ['饱和度', 'Saturation', '色彩更柔和', '色彩更鲜明', 'more muted colors', 'more vivid colors'],
  ['冷暖值', 'Warmth', '色调更冷', '色调更暖', 'cooler tones', 'warmer tones'],
  ['平均亮度', 'Brightness', '画面更暗', '画面更亮', 'darker images', 'brighter images'],
  [
    '细节强度',
    'Detail',
    '局部明暗变化更弱',
    '局部明暗变化更强',
    'smoother areas',
    'stronger local contrasts',
  ],
  [
    '明暗对称度',
    'Light symmetry',
    '左右明暗更不对称',
    '左右明暗更对称',
    'less symmetrical lighting',
    'more symmetrical lighting',
  ],
]
const rank = (a: Art, axis: number) => Math.round(a.v[axis] * 100)

export function quizFeedback(a: Art, b: Art, day: number, zh: boolean): string {
  const lesson = lessons[day]
  if (!lesson) throw new RangeError('Invalid day')
  const { axis, high } = lesson
  const x = rank(a, axis),
    y = rank(b, axis)
  const metric = metrics[axis]
  if (x === y)
    return zh
      ? '两张作品的' + metric[0] + '都在图库第 ' + x + ' 百分位。'
      : metric[1] + ' is tied at percentile ' + x + ' in the gallery.'
  const winner = (high ? x > y : x < y) ? 'A' : 'B'
  return zh
    ? `在图库中，A 的${metric[0]}位于第 ${x} 百分位，B 位于第 ${y} 百分位。${winner} ${metric[high ? 3 : 2]}。`
    : `Gallery percentiles for ${metric[1].toLowerCase()} are ${x} for A and ${y} for B. ${winner} ranks ${high ? 'higher' : 'lower'}.`
}

// Only count a pair for a direction if its displayed gallery ranks differ by
// at least ten points. Require support across all pairs, including near ties.
const minGap = 10
const furtherPractice = [
  [
    '把同一张照片的饱和度调高和调低各一次，隔天再看你会留下哪版。',
    'Make two edits of a photo, one vivid and one muted. Pick one tomorrow.',
  ],
  [
    '用冷暖两种白平衡处理同一张街景，看哪一版更贴近你当时的感受。',
    'Edit a street scene with a warm and a cool white balance. Which matches your memory?',
  ],
  [
    '选一张窗边人像，做一亮一暗两个版本，留意目光先落在哪里。',
    'Make a light and a dark edit of a window portrait. Where does your eye land first?',
  ],
  [
    '用相同的景别拍一枝花，分别对焦花和背景，看看纹理如何改变视线。',
    'Keep a flower in the same spot. Focus first on the petals, then on the background. Notice how texture guides your eye.',
  ],
  [
    '沿走廊中线和靠墙处各拍一张，比较两侧光影的呼应。',
    'Photograph a hallway from the center and then near the wall. Compare light and shadow on both sides.',
  ],
]
export function campReflection(picks: Art[], others: Art[], zh: boolean) {
  const n = Math.min(picks.length, others.length)
  const scores = metrics
    .flatMap((m, axis) =>
      [false, true].map((high) => {
        let count = 0
        for (let i = 0; i < n; i++) {
          const diff = rank(picks[i], axis) - rank(others[i], axis)
          if ((high ? diff : -diff) >= minGap) count++
        }
        return { axis, count, phrase: m[(zh ? 2 : 4) + Number(high)] }
      }),
    )
    .sort((a, b) => b.count - a.count)
  const top = scores[0]
  const minimum = Math.max(3, Math.ceil((n * 2) / 3))
  const threshold = zh
    ? `只统计两图相差至少 ${minGap} 个百分位点的特征。`
    : `Only gaps of ${minGap} percentile points or more count.`
  if (top.count < minimum) {
    const small = n < 3
    return {
      title: zh
        ? small
          ? '再挑几张'
          : '选择随画面变化'
        : small
          ? 'A few more picks'
          : 'Variety in your choices',
      body: zh
        ? small
          ? `已完成 ${n} 组选图。再比较几组，看看哪些特征反复出现。`
          : `这 ${n} 组里，同一方向的选择最多出现 ${top.count} 次，还看不出一致的倾向。${threshold}`
        : small
          ? `You have made ${n} ${n === 1 ? 'choice' : 'choices'}. Compare a few more pairs to look for a pattern.`
          : `Across ${n} pairs, no direction appeared more than ${top.count} times. ${threshold}`,
      next: zh
        ? '选一件你喜欢的物品，分别用两种光线拍摄。记下一处影响你选择的细节。'
        : 'Photograph a favorite object in two kinds of light. Note one detail that influences your choice.',
    }
  }
  const tied = scores.filter((s) => s.count === top.count)
  const phrase = tied.map((s) => s.phrase).join(zh ? '、' : ', ')
  const solo = tied.length === 1
  const cn = solo
    ? `这 ${n} 组里，你有 ${top.count} 次选了${top.phrase}的作品。`
    : `在 ${n} 组选择中，${phrase}这几种特征各出现了 ${top.count} 次。`
  const en = solo
    ? `In ${top.count} of ${n} pairs, you chose ${top.phrase}.`
    : `In these ${n} pairs, your choices showed each of these traits ${top.count} times — ${phrase}.`
  return {
    title: zh
      ? solo
        ? `你更常选${top.phrase}的作品`
        : '反复出现的偏好'
      : solo
        ? `You often chose ${top.phrase}`
        : 'Patterns across pairs',
    body: zh ? cn + threshold : en + ' ' + threshold,
    next: furtherPractice[top.axis][zh ? 0 : 1],
  }
}
