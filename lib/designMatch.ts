import type { DesignInput, DesignMatch, FindDesign } from './designTypes'
import type { Art } from './engine'
import { all, vectors, workTitle } from './gallery'
import { nearestClipScores } from './clipScores'
import { visualIntent } from './visualIntent'
import { oklab } from './colorMatch'

// A travel brief describes a scene, not necessarily a work with "travel" in
// its caption. Use the catalogue's landscapes and outdoor photographs.
function tripScene(a: Art) {
  const name = workTitle(a, true)
  if (a.cat === 'nature') return true
  if (a.cat === 'architecture')
    return /天|纽约|楼|桥|电车|建筑|古道|教堂|屋|寺|塔|庙|街|大厦|清真|雪|城市|海/.test(name)
  return (
    a.cat === 'photo' &&
    /峰|谷|林|沙丘|海|岸|滩|皮划艇|栈桥|公路|群山|雪山|瀑布|沙漠|独木舟|徒步|山间|乡间|水上|浪花|草原|旅行风景/.test(
      name,
    )
  )
}

function readDesign(input: string) {
  let travel = 0,
    cream = 0
  const clean = input
    .normalize('NFKC')
    .replace(/不能有|不想有|别出现|不出现|不能出现|别放|去掉|不要出现/g, '不要')
    .replace(/\b(cool|warm)[- ]toned\b/gi, '$1')
    .replace(/\bcold\b/gi, 'chilly')
    .replace(/\bhome(?: decor| styling)?\b/gi, 'interiors')
    .replace(/\bsunlit\b/gi, 'natural light')
    // The dialogue parser may have replaced the punctuation marking the
    // end of a leading people exclusion with a space.
    .replace(/^(不要人(?:物|像|群)?|无人物|没有人(?:物)?|(?:without|no) people)\s+/i, '$1 , ')
    .replace(
      /(不要|排除|不含|避免|without\b|no\b|exclude\b)?\s*(?:旅[行游]|出游|度假|远行|旅途|\b(?:travell?ing|travels?|road trip|vacation|journey|trip|wanderlust)\b)/gi,
      (_, neg) => {
        travel = neg ? -1 : 1
        return ' '
      },
    )
    .replace(
      /(不要|排除|不含|避免|without\b|no\b|exclude\b)?\s*(?:奶油(?:色|风|调|白)|米白色?|米色|\b(?:cream(?:y)?|beige|ivory)\b)/gi,
      (_, neg) => {
        cream = neg ? -1 : 1
        return ' '
      },
    )
    .replace(/\b(?:mood\s*board|inspiration board)\b|灵感板|情绪板|主题|氛围感/gi, ' ')
    .replace(/(?:北欧风?|\bscandinavian\b)/gi, ' 极简 木质 ')
    .replace(/清新|\bairy\b/gi, ' 低饱和 自然光 ')
    .replace(/\bclean\b/gi, ' minimal ')
    .replace(/(?:日系|日式)(?:风格|风)?/g, ' 静谧 胶片 ')
    .replace(/[的、，,\s]+$/g, '')
    .trim()
  return { travel, cream, clean }
}

function creamScore(a: Art) {
  // Prefer light, low-chroma warm swatches for cream interiors.
  return Math.max(
    ...a.palette.map((hex, i) => {
      const [l, x, y] = oklab(hex)
      return Math.max(0, 1 - Math.hypot(l - 0.9, 2 * x, 2 * (y - 0.04)) * 4 - i * 0.04)
    }),
  )
}

function profileFit(a: Art, target: number[]) {
  return 1 - Math.sqrt(a.v.reduce((s, v, i) => s + (v - target[i]) ** 2, 0) / a.v.length)
}

export function designMatch(req: FindDesign, input: DesignInput): DesignMatch {
  const { zh } = input
  const t = (cn: string, en: string) => (zh ? cn : en)
  const { clean, travel, cream } = readDesign(req.query)
  const intent = visualIntent({ query: clean, zh, hidden: [], muted: [] })
  const scope = new Set(input.pool.map((a) => a.id)),
    skip = new Set(req.skip)
  const valid = (a: Art) => scope.has(a.id) && Object.hasOwn(vectors, a.id)
  const references = req.reference.filter(valid)
  const profile =
    input.target?.length === 8 && input.target.every((x) => Number.isFinite(x) && x >= 0 && x <= 1)
      ? input.target
      : undefined
  const fallback = !req.query.trim() && !profile && !references.length
  const tags = [...intent.chips.map((c) => (c.negative ? t('排除', 'No ') : '') + c.label)]
  if (travel || fallback) tags.unshift((travel < 0 ? t('排除', 'No ') : '') + t('旅行', 'Travel'))
  if (cream) tags.push((cream < 0 ? t('排除', 'No ') : '') + t('奶油色', 'Cream'))
  const unknown = intent.unknown
  const plus = new Set(intent.chips.filter((c) => !c.negative).map((c) => c.id))
  const topic = intent.chips.some(
    (c) =>
      !c.soft &&
      !c.negative &&
      ![
        'photos',
        'illustration',
        'wide',
        'tall',
        'square',
        'warm',
        'cool',
        'light',
        'dark',
      ].includes(c.id),
  )
  // Do not fulfill an unknown subject with only a style or a negative clause.
  const ambiguous = unknown.length && !topic && !travel
  const search =
    ambiguous || (!clean && req.query.trim() && !travel && !cream) ? [] : clean ? intent.items : all
  const pool = search.filter(
    (a) =>
      valid(a) &&
      !skip.has(a.id) &&
      (!(travel || fallback) || (travel < 0 ? !tripScene(a) : tripScene(a))) &&
      (cream >= 0 || creamScore(a) < 0.55),
  )
  const available = pool.length
  const personal = !!profile && available > 1
  const n = Math.min(available, 12, Math.max(0, Math.floor(req.count)))
  if (!n)
    return {
      works: [],
      available,
      tags,
      unknown,
      personal: false,
      reason: t('没有符合条件的可用图片。', 'No available images match.'),
    }
  const vector = pool.map((a) => vectors[a.id])
  const scoreNear = (seeds: Art[]) =>
    seeds.length
      ? nearestClipScores(
          vector,
          seeds.map((a) => vectors[a.id]),
        )
      : pool.map(() => 0)
  const similar = scoreNear(references)
  const taste = scoreNear(personal ? input.positive.filter(valid) : [])
  const requestedArt = plus.has('illustration') || plus.has('art') || plus.has('design')
  const ranked = pool
    .map((a, i) => {
      const name = workTitle(a, true)
      let score = plus.size ? 0.86 / (1 + i / 11) : 0
      if (
        !requestedArt &&
        ['art', 'design'].includes(a.cat) &&
        (plus.has('city') || plus.has('sunset') || plus.has('night'))
      )
        score -= 0.49
      if (plus.has('chilly')) score += 0.18 * (1 - a.v[1])
      if (plus.has('vintage')) score += 0.14 * (1 - a.v[5])
      if (plus.has('mutedTone')) score += 0.13 * (1 - a.v[0])
      if (plus.has('night')) score += 0.41 * (1 - a.v[2])
      if (plus.has('city') && a.cat === 'architecture') score += 0.13
      if (plus.has('rain') && /雨|雾|水洼/.test(name)) score += 0.21
      if (plus.has('sunset') && /暮|日落|夕阳|落日|晚霞|粉霞/.test(name)) score += 0.38
      if (plus.has('natural-light'))
        score += 0.24 * a.v[2] + (/自然光|晨光|向阳|阳光/.test(name) ? 0.14 : 0)
      if (plus.has('space') && /沙发|房间|起居|家居|客厅|厨房|卧室|家具|办公区/.test(name))
        score += 0.16
      if (cream > 0) score += 0.55 * creamScore(a) + 0.25 * (a.v[2] - a.v[0])
      if (personal && profile) score += 0.65 * profileFit(a, profile) + 0.34 * taste[i]
      if (references.length) score += (plus.size ? 0.28 : 1.08) * similar[i]
      if ((travel > 0 || fallback) && !plus.size && /山|海|街|巴黎|灯塔|冰川|公路/.test(name))
        score += 0.1
      return { a, score, i }
    })
    .sort((a, b) => b.score - a.score)
  // Rerolls rotate within a short list. Never admit an excluded candidate.
  const span = Math.min(ranked.length, Math.max(4 * n, 12))
  // The current board is already excluded for swaps and rerolls. Start
  // with the best remaining works, then advance on later requests.
  const cycle = Math.max(0, Math.floor(req.variant) - (skip.size ? 1 : 0))
  const offset = (cycle % Math.ceil(span / n)) * n
  if (offset)
    ranked.slice(0, offset).forEach((r) => {
      r.score -= 1.8
    })
  const works: Art[] = []
  while (works.length < n) {
    let index = 0,
      best = -Infinity
    const close = scoreNear(works)
    for (let j = 0; j < ranked.length; j++) {
      const { a, score, i } = ranked[j]
      const repeated = works.filter((w) => w.cat === a.cat).length
      const adjusted = score - 0.038 * repeated - 0.65 * Math.max(0, close[i] - 0.64)
      if (adjusted > best) {
        index = j
        best = adjusted
      }
    }
    works.push(ranked.splice(index, 1)[0].a)
  }
  const reason = [
    tags.slice(0, 4).join(' · '),
    references.length ? t('参考画面风格', 'Reference style') : '',
    personal ? t('个人审美偏好', 'Taste profile') : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return { works, available, personal, tags, unknown, reason }
}
