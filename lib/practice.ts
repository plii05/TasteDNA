import { isCorrect, type Journal } from './campJournal'
import { axisNames } from './photoInsights'

export type Attempt = {
  day: number
  level: number
  at: number
  before: number[]
  after: number[]
}

type Text = [string, string]
type Assignment = {
  axis: number
  sign: 1 | -1
  control: 1 | 2
  title: Text
  instruction: Text
  tip: Text
}

// Follow the shooting exercise, which on day five moves *away* from the
// symmetry of the quiz example. The camera never needs to identify the subject.
const assignments: Assignment[] = [
  {
    axis: 1,
    sign: 1,
    control: 2,
    title: ['借一束暖光', 'Borrow warm light'],
    instruction: [
      '先在窗边拍一只白瓷碗，再把它移到暖灯下，用相同的角度拍第二张。',
      'Photograph a white bowl by a window, then under a warm lamp from the same angle.',
    ],
    tip: [
      '固定白平衡，让灯光的暖色留在碗沿和碗底。',
      'Lock white balance to keep the warm tint on the rim and base.',
    ],
  },
  {
    axis: 2,
    sign: -1,
    control: 1,
    title: ['给暗处留空间', 'Make room for shadows'],
    instruction: [
      '先近拍一盏亮着的台灯，再退两步，把周围的暗墙也拍进来。',
      'Start close to a lit lamp. Step back and include more of the dark wall in the second shot.',
    ],
    tip: [
      '第一张就锁定曝光，避免相机把暗墙自动提亮。',
      'Lock exposure on the first shot so the camera won’t brighten the wall.',
    ],
  },
  {
    axis: 0,
    sign: 1,
    control: 2,
    title: ['铺开一片浓色', 'Fill the frame with color'],
    instruction: [
      '先拍浅灰桌布上的杯子，再换成鲜艳的桌布，保持杯子位置不变。',
      'Photograph a cup on pale gray fabric, then switch to vivid fabric without moving the cup.',
    ],
    tip: [
      '让桌布占到画面的一半以上，避开反光。',
      'Let the fabric cover over half the frame and avoid glare.',
    ],
  },
  {
    axis: 3,
    sign: 1,
    control: 1,
    title: ['让褶皱显形', 'Bring out the folds'],
    instruction: [
      '在侧光下拍一块铺平的布，再把布揉出细褶，原位拍第二张。',
      'Photograph flat fabric in side light. Gather it into small folds and shoot again from the same spot.',
    ],
    tip: [
      '把光线压低，让每道褶皱投下窄窄的影子。',
      'Lower the light so each fold casts a narrow shadow.',
    ],
  },
  {
    axis: 4,
    sign: -1,
    control: 2,
    title: ['把窗移到一侧', 'Move the window off center'],
    instruction: [
      '先让窗框在画面里左右对称，再横移半步，让亮窗偏到画面一侧。',
      'Center a window in the first frame. Step sideways so the bright window sits off center in the second.',
    ],
    tip: [
      '保持镜头朝向不变，让一侧多出一片暗墙。',
      'Keep the camera facing forward and include a strip of dark wall on one side.',
    ],
  },
  {
    axis: 1,
    sign: -1,
    control: 2,
    title: ['走进冷色阴影', 'Step into cool shade'],
    instruction: [
      '选一块浅色地面，先拍阳光照到的一侧，再拍背阴的一侧。',
      'Find pale paving. Photograph the sunlit part first, then the shaded part.',
    ],
    tip: [
      '固定日光白平衡，找一处能映出蓝天冷光的阴影。',
      'Keep white balance on daylight and look for shade lit by blue sky.',
    ],
  },
  {
    axis: 2,
    sign: 1,
    control: 1,
    title: ['换一张亮底', 'Lighten the backdrop'],
    instruction: [
      '先把一件小物放在黑纸上拍，再换成白纸，固定曝光拍第二张。',
      'Photograph a small object on black paper. Lock exposure, swap in white paper and shoot again.',
    ],
    tip: [
      '稍微拉远镜头，让白纸填满物件周围的画面。',
      'Pull back a little so white paper fills the space around the object.',
    ],
  },
]

const controls = {
  1: [
    '固定白平衡，两次都用同一处光源。',
    'Lock white balance and use the same light for both shots.',
  ],
  2: [
    '微调第二张的曝光，让两张的整体亮度接近。',
    'Adjust the second exposure until overall brightness matches the first.',
  ],
}

export function brief(day: number, level: number, zh: boolean) {
  const task = assignments[day]
  if (!task || ![1, 2, 3].includes(level)) throw new RangeError('Invalid practice assignment')
  const { axis, sign, control } = task
  const names = axisNames(zh)
  const lang = zh ? 0 : 1
  const target = level === 1 ? 8 : 15
  const limit = 10
  let goal = zh
    ? `${names[axis]}至少${sign > 0 ? '上升' : '下降'} ${target} 个百分位点`
    : `${sign > 0 ? 'Raise' : 'Lower'} ${names[axis].toLowerCase()} by at least ${target} percentile points`
  if (level === 3)
    goal += zh
      ? `，${names[control]}变化不超过 ${limit} 点`
      : `, keeping ${names[control].toLowerCase()} within ${limit} points`
  return {
    title: task.title[lang],
    axis,
    sign,
    target,
    ...(level === 3 ? { control, limit } : {}),
    instruction: task.instruction[lang],
    tip: task.tip[lang],
    goal,
    levelName: (zh ? ['入门', '进阶', '精控'] : ['Basics', 'Stretch', 'Precision'])[level - 1],
  }
}

export function grade(a: Attempt, zh: boolean) {
  const { day, level, before, after } = a
  const { axis, sign, target, control, limit, tip } = brief(day, level, zh)
  const delta = after[axis] - before[axis]
  const movement = delta * sign
  const names = axisNames(zh)
  const change = (i: number) => `${names[i]} ${before[i]} → ${after[i]}`
  const gap = Math.max(0, target - movement)
  let why = zh
    ? `${change(axis)}，目标${sign > 0 ? '上升' : '下降'} ${target} 个百分位点。`
    : `${change(axis)}. The target was a ${target}-point ${sign > 0 ? 'rise' : 'drop'} in gallery percentile.`
  // Progress is capped by the less complete requirement. Never round a miss to 100.
  let progress = Math.floor((Math.max(0, Math.min(movement, target)) * 100) / target)
  let next = tip
  let headline =
    movement === 0
      ? zh
        ? '这项指标没变'
        : 'No change yet'
      : movement < 0
        ? zh
          ? '变化方向相反'
          : 'The change went the other way'
        : zh
          ? `还差 ${gap} 个百分位点`
          : `${gap} more ${gap === 1 ? 'point' : 'points'} to go`
  if (control !== undefined && limit !== undefined) {
    const drift = Math.abs(after[control] - before[control])
    why += zh
      ? `${change(control)}，相差 ${drift} 点，上限为 ${limit} 点。`
      : ` ${change(control)}. The gap was ${drift} ${drift === 1 ? 'point' : 'points'} against a limit of ${limit}.`
    if (drift > limit) {
      progress = Math.min(progress, Math.floor((limit * 100) / drift))
      if (!gap) {
        headline = zh
          ? `主目标已达到，再稳住${names[control]}`
          : `Main target met. Steady the ${names[control].toLowerCase()}.`
        next = controls[control][zh ? 0 : 1]
      }
    }
  }
  const pass = progress === 100
  if (pass) {
    headline = zh ? '达到本次目标' : 'Target met'
    next =
      level === 3
        ? zh
          ? '换个场景再拍一组，看看能否同时保持这两项变化。'
          : 'Try a new scene and see if you can meet both targets again.'
        : (zh ? '下次试试让' : 'Next level · ') + brief(day, level + 1, zh).goal + (zh ? '。' : '.')
  } else if ((sign > 0 ? 100 - before[axis] : before[axis]) < target) {
    const bound = sign > 0 ? 100 - target : target
    next = zh
      ? `第一张留出的变化空间不够。选一张${names[axis]}在第 ${bound} 百分位${sign > 0 ? '或以下' : '或以上'}的照片作为起点。`
      : `Leave room for the change. Start with ${names[axis].toLowerCase()} at percentile ${bound} or ${sign > 0 ? 'below' : 'above'}.`
  }
  return { pass, delta, headline, why, next, progress }
}

export function recommendPractice(rows: Attempt[], journal: Journal, zh: boolean) {
  const run = journal.runs[0]
  // The journal and attempts are newest first. A later success retires a
  // previous miss, and old quiz answers never overrule a measured result.
  const choices = assignments.map((_, day) => {
    const index = rows.findIndex((a) => a.day === day)
    if (index >= 0) {
      const last = rows[index]
      const { pass, progress } = grade(last, zh)
      const level = Math.min(3, Math.max(1, last.level + (pass ? 1 : -1)))
      const reason = !pass
        ? zh
          ? '上次没有达到目标，先把这组再拍一次。'
          : 'The last pair missed its target. Try this exercise again.'
        : last.level === 3
          ? zh
            ? '七组都已完成，换个场景复习最久没练的一组。'
            : 'All seven are complete. Revisit the oldest pair in a different scene.'
          : zh
            ? '上次达到了目标，这次试试更高难度。'
            : 'Your last pair met its target. Try the next level.'
      return { day, level, reason, priority: pass ? 4 + last.level : 0, progress, index }
    }
    const reply = run?.answers[day]
    const missed = reply?.answer && !reply.reviewed && !isCorrect(run.plan[day], reply)
    const pending = reply?.answer && !reply.practice
    const reason = missed
      ? zh
        ? '训练营这道错题还没复习，试着亲自拍出差别。'
        : 'Revisit a missed camp question by photographing the difference.'
      : pending
        ? zh
          ? '这一天已做完辨识题，接着完成实拍。'
          : 'You finished this camp quiz. Try the photo assignment next.'
        : zh
          ? '这组还没有实拍记录，从两张照片的对比开始。'
          : 'No pair yet for this exercise. Start by comparing two shots.'
    return { day, level: 1, reason, priority: missed ? 1 : pending ? 2 : 3, progress: 0, index }
  })
  const levels = choices.map((c) => c.level)
  const { day, reason } = choices.sort(
    (a, b) =>
      a.priority - b.priority || a.progress - b.progress || b.index - a.index || a.day - b.day,
  )[0]
  return { day, reason, levels }
}
