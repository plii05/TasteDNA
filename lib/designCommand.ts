import type { ColorMood, DesignCommand } from './designTypes'

const numerals = '零一二三四五六七八九'
const digits = '[-+]?\\d+(?:\\.\\d+)?|[零一二三四五六七八九十两百]+'
const words =
  'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(
    ' ',
  )
const ordinals =
  'first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth'.split(
    ' ',
  )
const ordinal = '(?:#?\\s*(?:' + digits + ')(?:st|nd|rd|th)?|\\b(?:' + ordinals.join('|') + ')\\b)'
function numberOf(value: string) {
  const s = value
    .toLowerCase()
    .replace(/[\s#]/g, '')
    .replace(/(st|nd|rd|th)$/g, (m) => (/\d/.test(value) ? '' : m))
    .replace('两', '二')
  if (words.includes(s)) return words.indexOf(s) + 1
  if (ordinals.includes(s)) return ordinals.indexOf(s) + 1
  if (s.length === 1 && numerals.includes(s)) return numerals.indexOf(s)
  if (/^一?十[一二三四五六七八九]?$/.test(s))
    return 10 + (s.endsWith('十') ? 0 : numerals.indexOf(s.at(-1)!))
  return Number(s)
}
const colors: Record<string, string> = {
  白: '#ffffff',
  纯白: '#ffffff',
  white: '#ffffff',
  黑: '#000000',
  纯黑: '#000000',
  black: '#000000',
  米: '#f3ead8',
  米白: '#f7f3e9',
  奶白: '#fffcf5',
  象牙白: '#fffaf0',
  ivory: '#fffaf0',
  cream: '#f7f3e9',
  beige: '#f3ead8',
  灰: '#888888',
  gray: '#888888',
  grey: '#888888',
  浅灰: '#edecea',
  深灰: '#333333',
  红: '#bd4031',
  red: '#bd4031',
  橙: '#e48035',
  orange: '#e48035',
  黄: '#efd367',
  yellow: '#efd367',
  蓝: '#356e9f',
  blue: '#356e9f',
  浅蓝: '#d9ebf4',
  天蓝: '#abd9f1',
  深蓝: '#142944',
  藏青: '#142944',
  navy: '#142944',
  绿: '#407561',
  green: '#407561',
  深绿: '#183e33',
  墨绿: '#183e33',
  浅绿: '#dcead4',
  粉: '#ebbac4',
  粉红: '#ebbac4',
  pink: '#ebbac4',
  紫: '#8363a0',
  purple: '#8363a0',
  棕: '#745541',
  brown: '#745541',
}
const names =
  '(?:#[a-z0-9]+|' +
  Object.keys(colors)
    .sort((a, b) => b.length - a.length)
    .join('|') +
  ')'
const link = '(?:改成|改为|换成|换为|设为|设置为|调成|变成|为|用|是|叫|写成|写|加上|to|is|=|:)?'
const marker = '(?:副标题|主标题|标题|\\bsubtitle\\b|\\btitle\\b|\\bheadline\\b|\\btitled\\b)'
const erase =
  '(?:删除|去掉|去除|移除|取消|删掉|隐藏|不要|不加|无|关掉|关闭|\\b(?:no|hide|remove|delete|without|turn off)\\b)'
const suffix = '(?:张(?:照?片|图(?:片)?)?|幅|图(?:片)?)?'
const unit = '(?:images?|photos?|pictures?|shots?|pics?)'
const palette =
  '(?:配色色条|主题色条|配色条|色条|色带|色卡|色板|\\b(?:colo[u]?r strip|swatches|palette(?: strip)?)\\b)'

// Remove identified editing commands before calling image search. Capture copy
// first so a title like “Grid, #2” cannot accidentally edit the composition.
export function designCommand(raw: string, zh: boolean): DesignCommand {
  const out: DesignCommand = { query: '' }
  const t = (cn: string, en: string) => (zh ? cn : en)
  const fail = (cn: string, en: string) => {
    out.issue ??= t(cn, en)
  }
  if (raw.length > 480)
    return {
      query: '',
      issue: t('请将指令缩短至 480 个字符以内。', 'Keep the request within 480 characters.'),
    }
  let text = raw
    .replace(/“[^”]*”|「[^」]*」|《[^》]*》|"[^"]*"|‘[^’]*’|'[^']*'|『[^』]*』|[！-～]/gu, (x) =>
      x.length === 1 ? x.normalize('NFKC') : x,
    )
    .trim()
  if (!text)
    return { query: '', issue: t('先描述想做的主题或修改。', 'Describe a theme or edit first.') }
  const action = text
    .toLowerCase()
    .replace(/[。.！!？?]+$/, '')
    .trim()
  if (/^(?:new title|new headline)$/.test(action)) return { query: '', autoTitle: true }
  if (/^(?:撤销|撤回|上一步|回退|回到上一版|undo|go back)$/.test(action))
    return { query: '', undo: true }
  if (/^(?:重做|恢复上一步|下一步|redo)$/.test(action)) return { query: '', redo: true }
  if (/^(?:重置|重新开始|还原|回到起点|回到最初|初始版本|reset|start over)$/.test(action))
    return { query: '', reset: true }
  function set<K extends keyof DesignCommand>(k: K, value: DesignCommand[K]) {
    if (out[k] !== undefined && out[k] !== value)
      fail('同一项有多个不同要求，请选一个。', 'Choose just one setting per option.')
    else out[k] = value
  }
  function eat(pattern: string | RegExp, handle: (...parts: string[]) => void) {
    const re = typeof pattern === 'string' ? new RegExp(pattern, 'giu') : pattern
    text = text.replace(re, (...m) => {
      handle(...m.slice(0, -2))
      return ' '
    })
  }
  function write(key: string, value: string) {
    const slot = /^副|^sub/i.test(key) ? 'subtitle' : 'title'
    if (value.length > (slot === 'title' ? 52 : 240))
      fail(
        '标题最多 52 个字符，副标题最多 240 个字符。',
        'Use at most 52 characters for the title or 240 for the subtitle.',
      )
    else set(slot, value.trim())
  }
  const textPrefix =
    '(?:把|将|新|修改|设置|添加|加上|加个|\\b(?:change|rename|set|add)(?: the)?)?\\s*(' +
    marker +
    ')\\s*' +
    link +
    '\\s*:?\\s*'
  eat(
    textPrefix +
      '(?:“([^”]*)”|「([^」]*)」|《([^》]*)》|"([^"]*)"|‘([^’]*)’|\'([^\']*)\'|『([^』]*)』)',
    (_, k, ...parts) => write(k, parts.find((s) => s !== undefined) ?? ''),
  )
  eat(
    erase + '\\s*(?:the )?(' + marker + ')(?:\\s*(?:和|与|and|&)\\s*(?:the )?(' + marker + '))?',
    (_, k, other) => {
      write(k, '')
      if (other) write(other, '')
    },
  )
  eat(
    /(?:再|自动|重新)?(?:换|取|起|想|拟|写|生成|设计|推荐)(?:一?个|一个新的?|个新的?|一版|一个不一样的)?(?:主标题|标题|名字|题目)|(?:自动|重新)(?:起名|命名|取名|拟题)|\b(?:suggest|rewrite|generate|change|replace|give me|write|pick)(?: the| a| another)?(?: new| different)? (?:title|headline)\b(?!\s*(?:to\b|:|=))/giu,
    () => set('autoTitle', true),
  )
  eat(textPrefix + '([^,;。!?\\n]+?)(?=副标题|[,;。!?\\n]|$)', (_, k, v) => {
    if (/^[“「《"‘'『]/.test(v) || !v.trim())
      fail('请补全标题的引号和内容。', 'Complete the text and closing quote.')
    else write(k, v)
  })
  if (out.autoTitle && out.title !== undefined)
    fail('已指定标题，请去掉自动起名的要求。', 'Choose a custom title or an automatic title.')
  if (
    /(?:图片|照片|原图|图像|相片)(?:的?(?:颜色|色温|亮度|饱和度|色调))?\s*(?:调色|(?:(?:调|变|换成|改成|改|再|更|得|为|成)+)(?:温?暖|清?冷|明?亮|暗|淡|鲜艳|饱和|黑白)|暖一点|冷一点|亮一点|暗一点)|(?:提亮|调亮|调暗|调色|改变颜色)(?:图片|照片|原图|图像)|(?:修改|调整|降低|提高)(?:图片|照片|原图|图像)的?(?:颜色|色温|亮度|饱和度|色调)|\b(?:images?|photos?|pictures?) (?:more |less )?(?:warmer|cooler|brighter|darker|saturated|vivid)\b|\b(?:recolou?r|brighten|darken|desaturate) (?:the )?(?:photos?|images?|pictures?)\b/iu.test(
      text,
    )
  )
    return {
      query: '',
      issue: t(
        '无法修改照片本身的颜色。可以调整底色和字色，或换一组图片。',
        'Photo recoloring is unavailable. Try changing background and text colors or choosing new images.',
      ),
    }
  // English ordinals and Chinese image numbers are 1-based. Resolve them
  // before background colors, since "#1" is an image reference here.
  const check = (s: string) => {
    const n = numberOf(s)
    if (!Number.isInteger(n) || n < 1 || n > 12)
      fail(
        '图片数量和序号须为 1 到 12 的整数。',
        'Use whole numbers from 1 to 12 for counts and positions.',
      )
    return n
  }
  text = text.replace(
    /保持(?:原有|当前)?(?:构图|版式|排版|布局)|(?:其他|其余|剩下)(?:的)?(?:图(?:片)?)?(?:都)?(?:别动|不变|不动)|别动(?:其他|其余|剩下)(?:的)?(?:图(?:片)?)?/gu,
    ' ',
  )
  if (
    /(?:换掉|更换|替换|换)\s*[\d零一二三四五六七八九十两]+\s*张|\b(?:replace|swap)\s+\d+\s+(?:images|photos|pictures)\b/iu.test(
      text,
    )
  )
    fail('请指定图片序号，例如「换第 2 张」。', 'Specify a position, such as “Replace #2”.')
  const item = '(?:第|' + unit + '\\s*)?\\s*' + ordinal + '\\s*' + suffix + '(?:\\s*' + unit + ')?'
  const items = item + '(?:\\s*(?:、|,|和|与|及|and|&)\\s*' + item + ')*'
  function slots(verb: string, value: string) {
    const positions = Array.from(
      new Set((value.match(new RegExp(ordinal, 'giu')) ?? []).map(check)),
    )
    if (/保留|留下|留住|固定|keep|retain/i.test(verb))
      out.keep = [...new Set([...(out.keep ?? []), ...positions])]
    else if (positions.length !== 1)
      fail('一次只能指定替换一张图片。', 'Replace one numbered image at a time.')
    else set('swap', positions[0])
  }
  const verb =
    '(?:保留|留下|留住|固定|换掉|更换|替换|重选|换(?!一(?:组|批|版|套))|\\b(?:replace|swap|change|keep|retain)\\b)'
  eat('(' + verb + ')\\s*(?:the\\s+)?(' + items + ')(?!\\s*[:：])', (_, v, n) => slots(v, n))
  eat(
    '((?:第|#)\\s*' +
      items +
      ')\\s*(保留|不要换|不变|换掉|换成|换为|更换(?:为|成)?|替换(?:为|成)?)',
    (_, n, v) => slots(/不变|不要换/.test(v) ? '保留' : v, n),
  )
  eat(
    /(?:保留|保持)(?:所有|原有|原来的|现有|当前|全部|原)?(?:的)?(?:选图|图片|照片|素材|画面|原图)(?:都?不变)?|(?:选图|图片|照片|素材|原图|图)(?:都)?(?:保持)?不变|(?:不要|别|不)(?:更换|替换|换|改)(?:图片|图|选图|照片)|(?:只|仅)(?:改|换|调整)(?:版式|布局|排版|配色)(?:为|成)?|\b(?:keep|preserve|retain) (?:all |the |current |same |these )*(?:images|photos|pictures|picks)\b/giu,
    () => set('preserve', true),
  )
  eat(
    /(?:(?:其余|其他|其它|剩下)(?:的|图片|照片)?(?:都|全部)?(?:换掉|更换|替换|重选)|(?:再|重新)?(?:换|来|生成)(?:一|另[一外]?)?(?:组|批|套|版)(?:图(?:片)?|素材|照片)?|重新(?:选图|挑图|挑选|生成)|全部换掉|换一换|\b(?:shuffle(?: the rest)?|reroll|regenerate|another (?:version|set)|new (?:images|selection|variation)|(?:replace|swap|change) (?:all|the rest|the others))\b)/giu,
    () => set('reroll', true),
  )
  let photograph = false
  // A single board may contain many images.
  text = text.replace(
    /(?<![\d零一二三四五六七八九十两])(?:一|1)\s*张(?!\s*(?:照片|图|相片))(?=[^,;。]{0,60}(?:灵感板|情绪板|心情板|画布|海报|拼贴|mood\s*board))/giu,
    ' ',
  )
  if (/第\s*[\d零一二两三四五六七八九十]+\s*(?:张|幅|图)/u.test(text))
    fail('请说明要保留还是替换哪张图片。', 'Say whether to keep or replace the numbered image.')
  eat(
    '(' +
      digits +
      ')\\s*(?:张(?:照片|图片|图|相片)?|幅(?:图|画)?|个图片|图(?=\\s|$|[网拼杂,。]))|(?:\\b(' +
      words.join('|') +
      '|' +
      digits +
      ')\\s*' +
      unit +
      '\\b)',
    (phrase, cn, en) => {
      photograph ||= /照片|相片|photos?$/iu.test(phrase)
      set('count', check(cn ?? en))
    },
  )
  eat(
    /(?:数量|总数|张数)\s*(?:为|改为|改成|换成|设为|:)?\s*(\d+)|\bcount\s*(?:to|is|:|=)?\s*(\d+)\b/giu,
    (_, cn, en) => set('count', check(cn ?? en)),
  )
  if (out.swap && out.keep?.includes(out.swap))
    fail('同一张图片不能同时保留和替换。', 'Cannot keep and replace the same image.')
  if (out.preserve && (out.swap || out.reroll))
    fail('保留当前选图和换图不能同时进行。', 'Choose whether to keep or replace your images.')
  eat(/\bmatch (?:the )?palette\b/giu, () => set('tone', 'auto'))
  eat(erase + '\\s*(?:the )?' + palette, () => set('strip', false))
  eat(
    '(?:显示|打开|恢复|添加|加上|加|带|保留|\\b(?:show|add|restore|turn on)\\b)?\\s*' + palette,
    () => set('strip', true),
  )
  const bg = '(?:背景(?:色)?|底色|纸张颜色|画布颜色|\\bbackground(?: colo[u]?r)?\\b)'
  const decode = (color: string) => {
    const value = color.toLowerCase()
    if (/^#([a-f0-9]{6}|[a-f0-9]{3})$/.test(value))
      set(
        'bg',
        value.length === 4
          ? '#' +
              value
                .slice(1)
                .split('')
                .map((c) => c + c)
                .join('')
          : value,
      )
    else if (Object.hasOwn(colors, value)) set('bg', colors[value])
    else fail('请用十六进制色值，例如 #F8F3E8。', 'Use a hex color such as #F8F3E8.')
  }
  eat(
    bg +
      '\\s*' +
      link +
      '\\s*(' +
      names +
      ')色?|(' +
      names +
      ')色?\\s*(?:的|做|作|作为)?\\s*(?:背景色?|底色|底|\\bbackground\\b)',
    (_, left, right) => decode(left ?? right),
  )
  eat(/#[a-z0-9]+/giu, decode)
  eat(/(\d+)\s*[:×x/]\s*(\d+)/giu, (_, a, b) => {
    const key = a + ':' + b
    if (!['4:3', '3:4', '1:1'].includes(key))
      fail('可选画幅有 4:3、3:4 和 1:1。', 'Available formats are 4:3, 3:4 and 1:1.')
    else set('paper', key === '4:3' ? 'landscape' : key === '3:4' ? 'portrait' : 'square')
  })
  eat(
    /横(?:向|版|幅|屏)|横构图|\b(?:horizontal|landscape(?!\s+(?:photography|photos?|images?)))\b/giu,
    () => set('paper', 'landscape'),
  )
  eat(
    /竖(?:向|版|幅|屏)|直式|纵向|竖构图|\b(?:vertical|portrait(?!\s+(?:photography|photos?|images?)))\b/giu,
    () => set('paper', 'portrait'),
  )
  eat(/方(?:形|版|图|幅)|正方形|\bsquare\b/giu, () => set('paper', 'square'))
  eat(/杂志(?:式|版|风格?|排版)?|\b(?:editorial|magazine)(?:[- ]style)?\b/giu, () =>
    set('layout', 'editorial'),
  )
  eat(/网格(?:式|版)?|宫格|格栅|\bgrid\b/giu, () => set('layout', 'grid'))
  eat(/拼贴(?:式|版|风格?)?|拼图|\bcollage\b/giu, () => set('layout', 'collage'))
  eat(
    /重新排版|自动排版|重排(?:一下)?|重新布局|一键排版|\b(?:reflow|rearrange|auto[- ]layout)\b/giu,
    () => set('reflow', true),
  )
  const direction = (m: ColorMood) => () => set('tone', m)
  eat(
    /自动配色|智能配色|重新配色|一键配色|\b(?:auto color|match palette|match colors)\b/giu,
    direction('auto'),
  )
  eat(
    /(?:再|更|偏|调|稍微|有点)温?暖(?:一点儿?|一些|点|些)?|温?暖(?:一点儿?|一些|点|些)|暖色(?:调|系)?(?=\s*(?:$|[,;。]))|\bwarmer\b/giu,
    direction('warm'),
  )
  eat(
    /(?:再|更|偏|调|稍微|有点)(?:清|冰)?冷(?:一点儿?|一些|点|些)?|冷(?:一点儿?|一些|点|些)|冷色(?:调|系)?(?=\s*(?:$|[,;。]))|\bcooler\b/giu,
    direction('cool'),
  )
  eat(
    /(?:再|更|偏|稍微)明?亮(?:一点儿?|一些|点|些)?|明?亮(?:一点儿?|一些|点|些)|提亮|调亮|提高亮度|\b(?:lighter|brighter)\b/giu,
    direction('light'),
  )
  eat(
    /(?:再|更|偏|稍微)暗(?:一点儿?|一些|点|些)?|暗(?:一点儿?|一些|点|些)|调暗|压暗|降低亮度|\b(?:darker|dimmer)\b/giu,
    direction('dark'),
  )
  eat(
    /(?:调低|降低|减少)饱和度|饱和度(?:再|更)?低(?:一点|些)?|(?:淡|柔和)(?:一点|一些|点|些)|\b(?:less saturated|more muted|desaturate|lower saturation)\b/giu,
    direction('muted'),
  )
  eat(
    /(?:调高|提高|增加)饱和度|饱和度(?:再|更)?高(?:一点|些)?|(?:更|再)(?:鲜艳|饱和)(?:一点|一些|点|些)?|(?:鲜艳|饱和)(?:一点|一些|点|些)|\b(?:more saturated|more vivid|more vibrant|increase saturation)\b/giu,
    direction('vivid'),
  )
  if (out.tone)
    text = text.replace(
      /(?:让|将|把)?(?:整体|风格|背景色?|底色|画布|图片以外的部分|色彩|颜色|氛围|调子|看起来|调得|变得|一些|一点)|\b(?:background|tone|look|feel|palette)\b/giu,
      ' ',
    )
  if (out.count !== undefined)
    text = text.replace(
      /(?:增加|扩展|扩大|减少|缩减|调整|减|增|加)(?:到|至|成|为)|\b(?:increase|reduce|decrease)(?: the count)? to\b/giu,
      ' ',
    )
  if (out.strip) text = text.replace(/补回|放回|补上/gu, ' ')
  if (out.paper === 'portrait') text = text.replace(/手机(?:壁纸)?|\bphone\b/giu, ' ')
  if (out.reroll)
    text = text.replace(/(?:其他|其余|剩下|其它)(?:的|都|图片|照片)?|\b(?:the )?rest\b/giu, ' ')
  out.query = text
    .replace(
      /(?:仅(?=改|换|调整|\s|$)|只(?=改|换|调整|\s|$)|保留不变|保持不变|限定|限制|限(?=\s|$)|麻烦|请你|请|帮我|给我|我想要?|我要|能不能|可不可以|来个|来一|做个|设计|生成|制作|创建|做|灵感板|情绪板|心情板|风格板|画布|一(?:个|幅|份|款|版|套)|改成|改为|换成|换为|改用|用上|使用|调整为|变成|设为|切换成|切换为|切换到|切换|换到|变为|改一下|调整|采用|选择|加入|换|选用|改|再把|然后|同时|并且|并|把|将|再|整体|配色|色调|版式|排版|布局|画幅|比例|格式|主题是|以|为主题|设置|调成|用|(?<!未)来|的|一下)/gu,
      ' ',
    )
    .replace(
      /\b(?:i want|please|could you|can you|make|give|me|a|an|the|with|without changing the layout|create|generate|design|build|mood\s*board|board|layout|format|aspect ratio|switch|to|into|use|using|of|for|and|then|in|it|only|change|set|turn|modify|slightly|little|bit|colo[u]?rs?)\b/giu,
      ' ',
    )
    .replace(/[\s、,;:。!！?？.]+/gu, ' ')
    .trim()
  // A count-only follow-up should still reuse the current subject.
  if (photograph && out.query && !/照片|相片|photos?/iu.test(out.query))
    out.query = (zh ? '照片 ' : 'photos ') + out.query
  return out
}
