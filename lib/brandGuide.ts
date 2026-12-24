import { contrast, readable } from './brandEngine'
import {
  bodyFont,
  bodySerif,
  compositions,
  dimensions,
  faces,
  margin,
  spaces,
  titleFont,
  titleSerif,
  type Caption,
  type Kit,
  type Scene,
} from './brandTypes'

const tokens = ['paper', 'ink', 'primary', 'secondary', 'accent'] as const
const titleWeight = (kit: Kit) => (titleSerif(kit) ? 600 : 700)

// None of the user-entered labels are CSS. Only allow the defined colors and options.
export function brandCss(kit: Kit): string {
  if (
    !Array.isArray(kit.colors) ||
    kit.colors.length !== tokens.length ||
    !tokens.every(
      (_, i) => typeof kit.colors[i] === 'string' && /^#[\da-f]{6}$/i.test(kit.colors[i]),
    ) ||
    !faces.includes(kit.face) ||
    !spaces.includes(kit.space) ||
    !compositions.includes(kit.composition) ||
    !['left', 'center'].includes(kit.align)
  ) {
    throw new Error('Invalid visual style')
  }
  const [paper, ink] = kit.colors
  return `:root {
${tokens.map((name, i) => `  --brand-${name}: ${kit.colors[i]};`).join('\n')}
  --brand-text: ${readable(ink, paper)};
  --brand-caption: ${readable(kit.colors[2], paper)};
  --brand-title-font: ${titleFont(kit)};
  --brand-title-weight: ${titleWeight(kit)};
  --brand-body-font: ${bodyFont(kit)};
  --brand-body-weight: 500;
  --brand-align: ${kit.align};
  --brand-margin: ${margin(kit)}%;
  --brand-composition: ${kit.composition};
}`
}

function escape(value: string) {
  return typeof value === 'string'
    ? value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;')
    : ''
}

// A JPEG from canvas.toDataURL starts with the JPEG marker. Never embed a remote URL,
// SVG, HTML, or a string that could escape an attribute. No scripts or web fonts.
function jpeg(value?: string) {
  if (typeof value !== 'string' || !value.startsWith('data:image/jpeg;base64,/9j/')) return ''
  const bytes = value.slice('data:image/jpeg;base64,'.length)
  return bytes.length % 4 === 0 && /^[a-zA-Z0-9+/]+=*$/.test(bytes) && !bytes.endsWith('===')
    ? value
    : ''
}

const styles = `
*{box-sizing:border-box}
body{margin:0;background:#e7e7e4;color:var(--brand-text);font:400 1rem/1.55 "DM Sans Variable","PingFang SC","Noto Sans CJK SC",sans-serif;overflow-wrap:anywhere}
main{max-width:69rem;margin:auto;padding:2rem 1rem}
article{padding:clamp(1.25rem,5vw,4.5rem);background:var(--brand-paper);box-shadow:0 8px 32px #18160910}
article+article{margin-top:1.5rem}
header,footer,.heading,.caption{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:.25rem 1rem}
header{font-size:.9rem;font-weight:600;letter-spacing:.045em;align-items:center}
header span:first-child{display:flex;align-items:center;gap:.5rem}
header span:first-child::before{content:"";background:var(--brand-primary);box-shadow:.55rem 0 var(--brand-accent);width:.55rem;height:1.1rem;margin-right:.55rem}
header span+span{font-weight:400;letter-spacing:.018em}
section,.board{border-top:1px solid currentColor;margin-top:2rem;padding-top:1.15rem}
h1,h2,h3,p,figure,dl,dt,dd{margin:0}
h1,.headline{font:var(--brand-title-weight) clamp(2.2rem,6.4vw,5rem)/1.16 var(--brand-title-font);text-align:var(--brand-align);text-wrap:balance}
h1{margin:.6em 0}
h1.long{font-size:clamp(1.8rem,4.6vw,3.2rem)}
h2{font:600 1.28rem/1.3 var(--brand-title-font)}
h3,dt{font-size:.96rem;font-weight:600}
.heading{margin-bottom:1.125rem}
small,dd,figcaption p,footer,.heading span{font-size:.9rem}
.swatches{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:.5rem}
.chip{height:clamp(4.25rem,8vw,6rem);margin-bottom:.65rem;border:1px solid #87878755;display:grid;align-items:center;justify-items:center;font:var(--brand-title-weight) 1.8rem/1 var(--brand-title-font)}
code{font:500 .94rem/1.5 ui-monospace,monospace;letter-spacing:.01em}
figcaption small,figcaption code{display:block}
.note{font-size:.925rem;margin-top:1rem}
.spec{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);align-items:center;gap:2rem}
.sample{padding:1.1rem;background:var(--brand-paper);border-left:3px solid var(--brand-primary);text-align:var(--brand-align)}
.headline{font-size:clamp(1.6rem,3.5vw,2.8rem)}
.headline.long{font-size:1.65rem}
.sample p,.sample small{display:block;font:500 1rem/1.5 var(--brand-body-font);margin-top:.6rem}
.sample p{color:var(--brand-caption)}
.sample small{font-size:.875rem}
dt+dd{margin-top:.2rem}
dd+dt{margin-top:.8rem}
.settings{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:1.25rem}
.settings dt{margin-bottom:.35rem}
.settings dd{margin:0}
.board{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.7fr);gap:1.75rem 1.3rem}
.frame{height:clamp(13rem,32vw,22rem);display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center;background:color-mix(in srgb,var(--brand-text) 7%,var(--brand-paper));padding:.8rem}
.frame img{width:100%;height:100%;min-width:0;min-height:0;object-fit:contain}
.caption{margin:.6rem 0 .15rem}
footer{border-top:1px solid currentColor;margin-top:1.8rem;padding-top:.75rem}
aside{text-align:center;margin:1.2rem 0 0;color:#41413e;font-size:.94rem}
@media screen and (max-width:42rem){
  main{padding:0}
  article+article{margin-top:.65rem}
  .spec,.settings,.board,.swatches{grid-template-columns:1fr;gap:1rem}
  .swatches figure{display:flex;align-items:center;gap:.8rem}
  .chip{width:25%;height:3.9rem;margin:0}
  .swatches figcaption{flex:1;display:grid;grid-template-columns:1fr auto;column-gap:.3rem;align-items:center}
  .swatches small{grid-column:span 2}
  .frame{height:min(74vw,22rem)}
  .portrait .frame{height:min(115vw,31rem)}
  aside{padding:0 1rem 1.5rem}
}
@page{size:A4 portrait;margin:10mm}
@media print{
  *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
  html{font-size:10pt}
  body,main{background:white;padding:0;margin:0}
  article{box-shadow:none;margin:0;padding:7mm}
  article+article{break-before:page;margin:0}
  .board,section{padding-top:3mm;margin-top:5mm}
  h1{font-size:29pt}
  h1.long{font-size:21pt}
  h2{font-size:13pt}
  .heading{margin-bottom:3.5mm}
  .chip{height:17mm}
  .note{margin-top:3mm}
  .headline{font-size:19pt}
  .headline.long{font-size:14pt}
  .spec{gap:5mm}
  .frame{height:78mm;padding:3mm}
  .board{gap:6mm}
  .caption{margin:2mm 0 .5mm}
  .settings,figure,.spec,.swatches{break-inside:avoid}
  footer{margin-top:5mm}
  aside{display:none}
}`

export function brandGuide(
  kit: Kit,
  copy: Caption,
  zh: boolean,
  previews: Partial<Record<Scene, string>> = {},
): string {
  const css = brandCss(kit)
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [paper, ink] = kit.colors
  const effective = readable(ink, paper)
  const name = escape(kit.name)
  const title = escape(copy.title) || name
  const guide = t('个人视觉风格指南', 'Visual identity guide')
  const roles = [
    t('背景色', 'Paper'),
    t('文字色', 'Ink'),
    t('主色', 'Primary'),
    t('辅助色', 'Secondary'),
    t('点缀色', 'Accent'),
  ]
  const pair = {
    editorial: t('杂志混排', 'Editorial'),
    sans: t('现代黑体', 'Modern sans'),
    book: t('经典衬线', 'Classic serif'),
  }[kit.face]
  const [composition, tip] = {
    split: [
      t('分栏', 'Split'),
      t(
        '让主图延伸至边缘，把标题留在独立的文字区。',
        'Extend the lead image to the edge and give the title its own column.',
      ),
    ],
    frame: [
      t('画框', 'Frame'),
      t(
        '用留白围合图片，将题签与画框边缘对齐。',
        'Surround the image with open space and align the caption with the frame.',
      ),
    ],
    gallery: [
      t('画廊', 'Gallery'),
      t(
        '用大小不同的照片组成一组，让主图先被看见。',
        'Pair a large lead image with smaller supporting photographs.',
      ),
    ],
  }[kit.composition]
  const space = {
    compact: t('紧凑', 'Compact'),
    regular: t('标准', 'Regular'),
    airy: t('宽松', 'Airy'),
  }[kit.space]
  const align = kit.align === 'left' ? t('左对齐', 'Left aligned') : t('居中', 'Centered')
  const font = (serif: boolean) =>
    serif
      ? 'Cormorant Garamond · Songti SC · Noto Serif CJK SC'
      : 'DM Sans Variable · PingFang SC · Noto Sans CJK SC'
  const ratio = (a: string, b: string) => contrast(a, b).toFixed(2) + '∶1'
  const swatches = kit.colors
    .map((c, i) => {
      const other = i === 0 ? ink : paper
      const label = t(
        '与' + roles[i === 0 ? 1 : 0] + '对比',
        'Against ' + roles[i === 0 ? 1 : 0].toLowerCase(),
      )
      return `<figure><div class="chip" style="background:${c};color:${readable(ink, c)}" aria-hidden="true">Aa</div>
    <figcaption><h3>${roles[i]}</h3><code>${c}</code><small>${label} ${ratio(c, other)}</small></figcaption></figure>`
    })
    .join('')
  const inkNote =
    ink.toLowerCase() === effective.toLowerCase()
      ? t('标题和署名使用文字色。', 'Use the chosen ink for titles and credits.')
      : t(
          '所选文字色与背景色的对比度低于 4.5∶1。标题和署名改用 ',
          'The chosen ink has less than 4.5∶1 contrast on paper. Use ',
        ) +
        effective +
        t('，实际对比度为 ', ' instead for a contrast of ') +
        ratio(effective, paper) +
        t('。', '.')
  const captionInk = readable(kit.colors[2], paper)
  const captionNote =
    captionInk.toLowerCase() === kit.colors[2].toLowerCase()
      ? t('副标题使用主色。', 'Subheadings use the primary color.')
      : t('主色与背景的对比度不足，副标题改用 ', 'Use ') +
        captionInk +
        t('，对比度为 ', ' for subheadings, with a contrast of ') +
        ratio(captionInk, paper) +
        t('。', '.')
  const sceneInfo: Record<Scene, [string, string]> = {
    wallpaper: [
      t('手机壁纸', 'Phone wallpaper'),
      t(
        '上方留给时间和通知，把主体放在画面中下部。',
        'Keep the top clear for the clock and place the subject lower in the frame.',
      ),
    ],
    social: [
      t('社交封面', 'Social cover'),
      t(
        '保留一个清晰的视觉焦点，用短标题呼应主图。',
        'Choose one focal point and echo it with a short headline.',
      ),
    ],
    poster: [
      t('海报', 'Poster'),
      t(
        '先读标题，再看署名。缩小画面检查两者的层次。',
        'Check the hierarchy at thumbnail size. The title should lead and the byline should follow.',
      ),
    ],
    portfolio: [
      t('作品集封面', 'Portfolio cover'),
      t(
        '先放代表作，再用细节图补充材质、光线或视角。',
        'Lead with a signature work. Use detail shots to show texture, light or a different angle.',
      ),
    ],
  }
  const proof = (key: Scene) => {
    const [label, note] = sceneInfo[key]
    const [w, h] = dimensions[key]
    const src = jpeg(previews?.[key])
    return `<figure class="${w < h ? 'portrait' : 'landscape'}"><div class="frame">${src ? `<img alt="${label}" src="${src}">` : `<small>${t('暂无预览', 'Preview unavailable')}</small>`}</div>
      <figcaption><div class="caption"><h3>${label}</h3><small>${w} × ${h} px</small></div><p>${note}</p></figcaption></figure>`
  }
  const long = (s: string) => (Array.from(s).length > 18 ? 'long' : '')
  return `<!doctype html>
<html lang="${zh ? 'zh-CN' : 'en'}"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name} · ${guide}</title><style>${css}\n${styles}</style></head>
<body><main><article>
<header><span>${guide}</span><span>TasteDNA</span></header>
<h1 class="${long(kit.name)}">${name}</h1>
<section><div class="heading"><h2>${t('品牌色卡', 'Color palette')}</h2><span>HEX · ${t('相对亮度对比度', 'Contrast ratios')}</span></div>
<div class="swatches">${swatches}</div>
<p class="note">${inkNote} ${captionNote} ${t('用辅助色衔接图文，用点缀色突出重点。', 'Use secondary to link image and copy, and accent for the most important detail.')}</p>
</section>
<section><div class="heading"><h2>${t('字体搭配', 'Typography')}</h2><span>${pair}</span></div>
<div class="spec"><div class="sample">
<div class="headline ${long(copy.title || kit.name)}">${title}</div>
${copy.subtitle ? `<p>${escape(copy.subtitle)}</p>` : ''}
${copy.author ? `<small>${escape(copy.author)}</small>` : ''}
</div>
<dl><dt>${t('标题', 'Headline')} · ${titleWeight(kit)}</dt><dd>${font(titleSerif(kit))}</dd>
<dt>${t('正文', 'Body')} · 500</dt><dd>${font(bodySerif(kit))}</dd></dl></div>
<p class="note">${t('从左到右依次尝试本机字体，缺少相应字体时使用系统的衬线或无衬线字体。', 'Use the first available local font in each list. Fall back to the matching system serif or sans serif.')}</p>
</section><section>
<div class="heading"><h2>${t('排版规则', 'Layout rules')}</h2></div>
<div class="settings">
<dl><dt>${composition}</dt><dd>${tip}</dd></dl>
<dl><dt>${space} · ${margin(kit)}%</dt><dd>${t('以画布短边计算基础留白，满版照片可延伸至边缘。', 'Base margins on the shorter edge. Full-bleed images can run to the edge.')}</dd></dl>
<dl><dt>${align}</dt><dd>${kit.align === 'left' ? t('让标题和副标题沿同一条左边线排列。', 'Align the title and subtitle to the same left edge.') : t('让标题、副标题和署名落在同一条中轴线上。', 'Center the title, subtitle and credit on the same axis.')}</dd></dl></div>
</section></article>
<article><header><span>${t('应用示例', 'Applications')}</span><span>${name}</span></header>
<div class="board">${proof('wallpaper')}${proof('social')}${proof('poster')}${proof('portfolio')}</div>
<footer>${t('尺寸为原图导出像素。请在应用内单独下载高清作品。', 'Dimensions refer to full-size exports. Download the original images separately in the app.')}</footer></article>
<aside>${t('在浏览器中选择「打印」，开启背景图形后保存为 PDF。', 'Select Print in your browser, enable background graphics and choose Save as PDF.')}</aside>
</main></body></html>`
}
