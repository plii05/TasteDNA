import { normalize } from './searchCatalog'
import { visualIntent } from './visualIntent'

export type Refinement = {
  query: string
  axes: Partial<Record<number, number>>
  keep?: 'layout' | 'color' | 'balanced'
  index?: number
  issue?: 'unknown' | 'conflict' | 'long'
  unknown: string[]
}

type Intent = ReturnType<typeof visualIntent>
type Chip = Intent['chips'][number]

// A comparative is a ranking signal, not a hard catalog filter. For instance,
// asking for warmer night scenes should not lose all but the warmest third.
const directions: [number, string[], string[]][] = [
  [0, ['mutedTone', 'pastel'], ['saturated']],
  [1, ['cool', 'chilly'], ['warm']],
  [2, ['dark'], ['light']],
  [3, ['minimal'], ['ornate']],
  [7, ['serene'], ['dynamic']],
]
const axis = new Map<string, [number, number]>()
for (const [n, down, up] of directions) {
  for (const id of down) axis.set(id, [n, -1])
  for (const id of up) axis.set(id, [n, 1])
}

export const directionFor = (id: string) => axis.get(id)

const shapes = [['phone', 'tall', 'posterLayout', 'coverLayout'], ['desktop', 'wide'], ['square']]
const uses = ['phone', 'desktop', 'posterLayout', 'coverLayout']
const groups = [
  ['photos', 'illustration'],
  ['modern', 'vintage'],
  ['high-contrast', 'gentleContrast'],
]
function shape(id: string) {
  return shapes.findIndex((g) => g.includes(id))
}
function same(a: string, b: string) {
  return (
    a === b ||
    (shape(a) >= 0 && shape(a) === shape(b)) ||
    (axis.has(a) && axis.get(a)?.[0] === axis.get(b)?.[0] && axis.get(a)?.[1] === axis.get(b)?.[1])
  )
}
function opposite(a: string, b: string) {
  if (same(a, b)) return false
  return (
    (shape(a) >= 0 && shape(b) >= 0) ||
    (axis.has(a) && axis.get(a)?.[0] === axis.get(b)?.[0]) ||
    groups.some((g) => g.includes(a) && g.includes(b))
  )
}

function ordinal(s: string) {
  if (/^\d+$/.test(s)) return Number(s)
  const names = [
    'first',
    'second',
    'third',
    'fourth',
    'fifth',
    'sixth',
    'seventh',
    'eighth',
    'ninth',
    'tenth',
  ]
  if (names.includes(s)) return names.indexOf(s) + 1
  const digit = (x: string) => '零一二三四五六七八九'.indexOf(x.replace('两', '二'))
  const tens = /^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/.exec(s)
  return tens ? (tens[1] ? digit(tens[1]) : 1) * 10 + (tens[2] ? digit(tens[2]) : 0) : digit(s)
}

// Translate control phrases only. The existing parser still decides which
// words are subjects, filters or exclusions, including bilingual queries.
function comparisons(text: string) {
  return text
    .replace(/(?:人物|行人|人像|路人)(?=再|更|同时)/gu, '$&, ')
    .replace(/\b(people|persons|figures) and (?=(?:make|more|less|\w+er)\b)/g, '$1, ')
    .replace(/(?:更多|多一点)留白|留白(?:再|更)?多(?:一点)?/gu, '留白')
    .replace(
      /(?:整体|这次|这回|更符合|只要(?=横|竖|方|手机|电脑|桌面|照片|插画|人物)|接下来|换成|换为|调成|调得|改成|改为|换做|变得|稍微|来个|可以|帮我把|请把|变成)/gu,
      ' ',
    )
    .replace(
      /(?:降低|减少|调低)饱和度|饱和度(?:再|更)?(?:低|淡)|(?:淡|素)(?=一点|一些|点|些)/gu,
      '低饱和',
    )
    .replace(/(?:提高|增加|调高)饱和度|饱和度(?:再|更)?高|(?<!鲜)艳(?=一点|一些|点|些)/gu, '高饱和')
    .replace(
      /(?:提高|增加|调高)亮度|亮度(?:再|更)?高|(?:更|再)?明?亮(?:一点儿?|一些|点|些)/gu,
      '明亮',
    )
    .replace(
      /(?:降低|减少|调低)亮度|亮度(?:再|更)?低|(?:更|再)?暗(?:一点儿?|一些|点|些)|昏暗/gu,
      '暗调',
    )
    .replace(/(?:更|再)?(?<!清)冷(?:一点儿?|一些|点|些)|(?<!清)冷(?=$|[，、,。\s])/gu, '冷色')
    .replace(/(?:更|再)?温?暖(?:一点儿?|一些|点|些)|(?<!温)暖(?=$|[，、,。\s])/gu, '暖色')
    .replace(/(?:加强|提高|增强|增加)对比度?|\b(?:more|higher|stronger) contrast\b/gu, '高对比')
    .replace(/(?:减少|降低|减弱)对比度?|\b(?:less|lower|weaker) contrast\b/gu, '低反差')
    .replace(/更亮|再亮/gu, '明亮')
    .replace(/更暗|再暗/gu, '暗调')
    .replace(/简单|简练|简化/gu, '极简')
    .replace(/复杂|繁复/gu, '华丽')
    .replace(/(?:有|更有)?活力|热闹/gu, '动感')
    .replace(/(?:用来做|适合做|适合作|作为|做成|设为)?手机(?:的)?(?:壁纸|锁屏|背景)/gu, '手机壁纸')
    .replace(
      /(?<=色|冷|暖|艳|亮|暗|洁|静|简|饱和|谧|复古|感|白|柔和|和|净|些|淡)(?:一些|些)/gu,
      ' ',
    )
    .replace(
      /\b(?:switch|change|turn) (?:it |this )?(?:to|into)\b|\b(?:make it|a little|a bit|even|again|also|better suited|suitable|better|instead|keep it)\b/g,
      ' ',
    )
    .replace(
      /\b(?:less saturated|less vivid|less colou?rful|reduce saturation|lower saturation|more muted)\b/g,
      'muted',
    )
    .replace(
      /\b(?:more saturated|more colou?rful|higher saturation|increase saturation)\b/g,
      'vivid',
    )
    .replace(/\b(?:colder|less warm)\b/g, 'cool')
    .replace(/\b(?:less cool|less cold)\b/g, 'warm')
    .replace(/\b(?:brighter|lighter|less dark)\b/g, 'bright')
    .replace(/\b(?:darker|dimmer|less bright)\b/g, 'dark')
    .replace(/\b(?:simpler|cleaner|less busy|less cluttered|less complex)\b/g, 'minimal')
    .replace(/\b(?:busier|more complex|more intricate)\b/g, 'ornate')
    .replace(/\b(?:calmer|quieter|more peaceful|more relaxed|less energetic)\b/g, 'serene')
    .replace(/\b(?:more energetic|livelier)\b/g, 'dynamic')
    .replace(/\b(?:softer)\b/g, 'soft')
    .replace(/\b(?:phone|mobile) (?:lock screen|wallpaper)\b/g, 'phone wallpaper')
}

export function refineText(query: string, message: string, zh: boolean): Refinement {
  const failure = (issue: Refinement['issue'], unknown: string[] = []): Refinement => ({
    query,
    axes: {},
    issue,
    unknown,
  })
  if (message.length > 180 || query.length > 180) return failure('long')
  const read = (q: string) => visualIntent({ query: q, hidden: [], muted: [], zh })
  const result: Refinement = { query, axes: {}, unknown: [] }
  let text = normalize(message)
  if (
    /(?:不要|别|不想|排除|去掉)\s*(?:保留|保持|参考|像|第)|\b(?:do not|don't|not|no|avoid) (?:keep|like|use|match|#)/u.test(
      text,
    )
  )
    return failure('unknown', [message])
  const numbers = new Set<number>()
  text = text.replace(
    /(?:第\s*([一二三四五六七八九十两零\d]+)\s*(?:张|幅|个|图)?|#\s*(\d+)|\b(\d+)(?:st|nd|rd|th)\b|\b(?:image|picture|photo|result|number)\s+(\d+)\b|\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b)/gu,
    (_, a, b, c, d, e) => {
      numbers.add(ordinal(a || b || c || d || e))
      return ' @ '
    },
  )
  if (numbers.size > 1) return failure('conflict')
  if (numbers.size) {
    result.index = [...numbers][0]
    if (!Number.isSafeInteger(result.index) || result.index <= 0)
      return failure('unknown', [message])
    text = text
      .replace(
        /\b(?:keep|preserve|use|match)\s+@\s*'s\s+(?=layout|composition|palette|colou?rs?\b)/g,
        '@ ',
      )
      .replace(/(?:给我看|找几张|请给我|我想要)(?=\s*@)/gu, ' ')
      .replace(
        /(?:以|参考|用|像|跟|按|选|和|取)?\s*@\s*(?:的?图片|的?作品|图)?\s*(?:一样的?|那样的?|这样的?|类似|相似|作为参考图?|为参考图?|做参考图?|作参考图?|当参考图?|的)?/gu,
        ' ',
      )
      .replace(
        /\b(?:as (?:a |the )?reference|like|similar to|use|using|match|the|photo|image|result|picture)\b/g,
        ' ',
      )
  }
  text = normalize(text)
  const layout =
    /(?:保留|保持|沿用|同样的|相同的)\s*(?:原来|之前|当前|这张|原图|参考图)?的?\s*(?:构图|布局)|(?:构图|布局)(?:不变|保持不变)|\b(?:keep|same|preserve|match) (?:the |its )?(?:composition|layout|framing)\b/gu
  const color =
    /(?:保留|保持|沿用|同样的|相同的)\s*(?:原来|之前|当前|这张|原图|参考图)?的?\s*(?:配色|颜色|色彩|色调)|(?:配色|颜色|色彩|色调)(?:不变|保持不变)|\b(?:keep|same|preserve|match) (?:the |its )?(?:colou?r palette|palette|colou?rs?)\b/gu
  let wantsLayout = false,
    wantsColor = false
  text = text
    .replace(layout, () => {
      wantsLayout = true
      return ' '
    })
    .replace(color, () => {
      wantsColor = true
      return ' '
    })
  if (result.index) {
    text = text
      .replace(/构图|布局|\b(?:composition|layout|framing)\b/g, () => {
        wantsLayout = true
        return ' '
      })
      .replace(/配色|颜色|色彩|(?<!冷|暖|亮|暗)色调|\b(?:palette|colou?rs?)\b/g, () => {
        wantsColor = true
        return ' '
      })
  }
  if (wantsLayout || wantsColor || result.index)
    result.keep = wantsLayout === wantsColor ? 'balanced' : wantsLayout ? 'layout' : 'color'
  const instruction = comparisons(text)
  const addition = read(instruction)
  // Search treats the last mention of a word as authoritative. A refinement
  // must not lose an explicit negative to a later contradictory clause.
  if (
    /不要|无|去掉|排除|不含|避开|不带|不想|不喜欢|没有|\b(?:not|exclude|without|no|avoid)\b/u.test(
      instruction,
    )
  ) {
    const parts = instruction
      .split(/[,.。;!?]+|但要|\bbut\b/u)
      .map((s) => s.trim())
      .filter(Boolean)
    if (parts.length > 12) return failure('long')
    if (parts.length > 1) {
      const terms = parts.flatMap((p) => read(p).chips)
      if (terms.some((c) => c.negative && terms.some((t) => !t.negative && same(c.id, t.id))))
        return failure('conflict')
    }
  }
  const unsupported = addition.chips
    .filter((c) => c.id.startsWith('caption:') || c.id.startsWith('title:'))
    .map((c) => c.label)
  const unknown = [...addition.unknown, ...unsupported]
  if (unknown.length) return failure('unknown', unknown)
  if (!addition.chips.length) {
    if (
      !result.keep ||
      /(?:不要|不想|禁止|别|拒绝|取消|排除|去掉|\b(?:avoid|not|no|without|exclude)\b)/u.test(text)
    )
      return failure('unknown', [message])
    return result
  }

  const before = read(query)
  const changes = addition.chips
  const positives = changes.filter((c) => !c.negative)
  for (const { id } of positives) {
    if ([...before.chips, ...changes].some((c) => c.negative && same(c.id, id)))
      return failure('conflict')
    if (
      positives.some(
        (c) => opposite(c.id, id) || (uses.includes(c.id) && uses.includes(id) && id !== c.id),
      )
    )
      return failure('conflict')
    const delta = axis.get(id)
    if (delta) result.axes[delta[0]] = delta[1]
  }
  const removeOld = (old: Chip) =>
    !old.negative &&
    changes.some((c) =>
      c.negative
        ? same(old.id, c.id)
        : opposite(old.id, c.id) ||
          (uses.includes(c.id) && uses.includes(old.id) && c.id !== old.id),
    )
  const retained = before.chips.filter((c) => !removeOld(c))
  const matching = (a: Chip, b: Chip) => a.id === b.id && a.negative === b.negative
  const append = changes.filter(
    (c) => (c.negative || !axis.has(c.id)) && !retained.some((r) => matching(r, c)),
  )
  // Use the catalog's own serializer (phone wallpaper is not a wallpaper pattern).
  // Verify a round trip before exposing a changed query, especially for negatives.
  function without(intent: Intent, chips: Chip[], raw: string) {
    for (const { id } of chips) {
      raw = intent.remove(id)
      intent = read(raw)
    }
    return raw
  }
  const base = without(before, before.chips.filter(removeOld), query)
  const extra = append.length
    ? without(
        addition,
        changes.filter((c) => !append.includes(c)),
        addition.remove(''),
      )
    : ''
  const merged = [base, extra].filter(Boolean).join(zh ? '，' : ', ')
  if (merged.length > 180) return failure('long')
  const next = read(merged)
  const expected = [...retained, ...append]
  if (
    next.chips.length !== expected.length ||
    expected.some((c) => !next.chips.some((k) => matching(c, k) && (c.soft || !k.soft))) ||
    next.unknown.some((w) => !before.unknown.includes(w))
  )
    return failure('conflict')
  result.query = merged
  return result
}
