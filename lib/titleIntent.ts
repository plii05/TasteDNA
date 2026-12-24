import { all, details } from './gallery'
import stock from './stockCaptions.json'
import { normalize } from './searchCatalog'

// The optional literal layer runs on the words that the concept parser left
// unresolved. Never match across two captions or inside an English word.
const stockCaptions: Record<string, string[]> = stock
const stop = new Set(
  `this those these there from over into around here right left above below across near next
among only other down under after behind through between against out off looking look
called named picture pictures background foreground image style scene outside inside close
up view views shot shoot front during portrait landscape than still very quite more color
colors colour colours photo photograph illustration details detail type something please
unusual made subject would like light lighting visual showing display featuring depicting
full has have place some several any feel mood vibe dream dreamy high low looks soft hard
large little bright natural strong simple atmospheric cinematic with many within single
narrow warm cool dark alone bokeh small stylish far for plain extra big two ten three four
five upper lower back open hot middle closeup such photos blue black beautiful best
perfect lovely nice great wide another almost about which photographed shiny smooth seen
either somewhere without gentle slight muted glowing lighted titled descriptions vivid day
time real old new line faded late crisp elegant dramatic stunning cute striking modern
mainly clean quiet especially mostly along one`.split(/\s+/),
)
const english = new Map<string, Set<string>>()
const chinese = new Map<string, string[]>()
let ready = false
function index() {
  if (ready) return
  for (const a of all) {
    const slug = a.url.includes('shopify.com/') ? a.url.split('/').at(-1) : undefined
    const fields = [...(stockCaptions[a.id] ?? []), a.title, details[a.id]?.zh, slug]
    for (const value of fields) {
      if (!value) continue
      const text = normalize(value)
      for (const word of text.match(/[a-z0-9]+/g) ?? []) {
        if (word.length < 3 || stop.has(word) || !/[a-z]/.test(word)) continue
        if (!english.has(word)) english.set(word, new Set())
        english.get(word)!.add(a.id)
      }
      for (const run of text.match(/\p{Script=Han}{2,}/gu) ?? []) {
        if (!chinese.has(a.id)) chinese.set(a.id, [])
        chinese.get(a.id)!.push(run)
      }
    }
  }
  ready = true
}

const framing =
  /^(?:照片|图片|画面|背景|镜头|主题|题材|色彩|图像|风格|气氛|感觉|氛围感?|气质|拍摄|一些|点点|正面|局部|身边|特写|较多|一片|我要|本人|附近|日常|前景|画中|画里|参考|包含|前面|后面|想看|想要|尽量|简单|元素|方向|中的|里的|下的|处的|带有|带点|穿过|可见|没有|不要|一张|一幅|多个|两张|这样|作为)$/
function chineseHits(word: string) {
  if (
    word.length < 2 ||
    /^(?:的|中的|里的|下的|上的|有|几张|一张|一点|找点)|(?:的|着|以及|里的|一点|一些|风格|图片|照片)$/.test(
      word,
    ) ||
    framing.test(word)
  )
    return
  const hits = new Set<string>()
  for (const [id, runs] of chinese) if (runs.some((text) => text.includes(word))) hits.add(id)
  if (hits.size) return hits
}

export type TitleTerms = Map<string, { word: string; ids: Set<string> }>
export function titleTerms(unknown: string[]): TitleTerms {
  const terms: TitleTerms = new Map()
  if (!unknown.length) return terms
  index()
  function add(word: string, ids?: Set<string>) {
    if (!ids?.size) return false
    terms.set('caption:' + word, { word, ids })
    return true
  }
  for (const chunk of unknown) {
    if (add(chunk, english.get(chunk))) continue
    for (const run of chunk.match(/\p{Script=Han}{2,}/gu) ?? []) {
      // Keep an exact multi-word phrase if available. Otherwise remove only
      // known grammatical framing. Do not hunt for arbitrary shorter substrings.
      if (add(run, chineseHits(run))) continue
      for (const word of run.split(
        /(?:[一二三四五六七八九十两几多]{1,4}[张幅个组种])|我要|想找|想看|看看|寻找|给我|展示|包括|请帮我|一些|一点|带有|带点|包含|出现|还有|以及|中的|里的|上的|的|和|与|或|有|请|找/gu,
      ))
        add(word, chineseHits(word))
    }
  }
  return terms
}
