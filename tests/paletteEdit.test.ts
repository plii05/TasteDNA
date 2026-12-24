import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all } from '../lib/gallery'
import { paletteCss, paletteSvg, setShare, startMix, swapBase, lettering } from '../lib/paletteEdit'

const palette = ['#000', '#fff', '#6d9bbb', '#c9b686', '#f2eaee']

test('planning a share keeps every available color and totals exactly 100 even at either extreme', () => {
  for (let count = 1; count <= 5; count++) {
    const { shares } = startMix(palette.slice(0, count))
    const original = shares.slice()
    for (let index = 0; index < count; index++) {
      for (let amount = -1; amount <= 101; amount++) {
        const planned = setShare(shares, index, amount)
        assert.equal(
          planned.reduce((a, b) => a + b, 0),
          100,
        )
        assert.ok(planned.every((n) => Number.isInteger(n) && n >= 1))
        assert.equal(planned[index], count === 1 ? 100 : Math.max(1, Math.min(101 - count, amount)))
      }
    }
    assert.deepEqual(shares, original)
  }
  assert.deepEqual(setShare([96, 1, 1, 1, 1], 0, 20), [20, 20, 20, 20, 20])
  assert.deepEqual(setShare([1, 99], 0, NaN), [1, 99])
})

test('color edits and base swaps preserve the input palette and adjust ink for the new background', () => {
  const input = ['#000', 'FFF', 'abc']
  const mix = startMix(input)
  assert.deepEqual(mix.colors, ['#000000', '#ffffff', '#aabbcc'])
  const swapped = swapBase(mix.colors, 1)
  assert.deepEqual(swapped, ['#ffffff', '#000000', '#aabbcc'])
  assert.deepEqual(input, ['#000', 'FFF', 'abc'])
  assert.equal(lettering(mix.colors[0]), '#ffffff')
  assert.equal(lettering(swapped[0]), '#000000')
  assert.equal(lettering('#00ff00'), '#000000')
  assert.equal(lettering('#0000ff'), '#ffffff')
  assert.ok(paletteCss({ ...mix, colors: swapped }).includes('--taste-ink-1: #000000;'))
})

test('exported CSS and both SVG designs match the planned ratios and contain no photo resources', () => {
  const mix = startMix(palette)
  mix.shares = setShare(mix.shares, 2, 57)
  assert.notEqual(paletteSvg(mix, 'web'), paletteSvg(mix, 'poster'))
  const css = paletteCss(mix)
  for (const layout of ['poster', 'web'] as const) {
    const svg = paletteSvg(mix, layout)
    const preview = paletteSvg(mix, layout, false)
    assert.doesNotMatch(svg, /<image|<script|href=|data:image|undefined|NaN/)
    assert.doesNotMatch(preview, /<text[^>]*>#/)
    let x = 0
    mix.colors.forEach((c, i) => {
      const ratio = mix.shares[i]
      assert.ok(css.includes('--taste-color-' + (i + 1) + ': ' + c + ';'))
      assert.ok(css.includes('--taste-share-' + (i + 1) + ': ' + ratio + '%;'))
      assert.ok(svg.includes('>' + c.toUpperCase() + '</text>'))
      assert.ok(svg.includes('>' + ratio + '%</text>'))
      const stripe =
        '<rect x="' + x + '" y="436" width="' + ratio * 8 + '" height="28" fill="' + c + '"/>'
      assert.ok(preview.includes(stripe) && svg.includes(stripe))
      x += ratio * 8
    })
    assert.equal(x, 800)
  }
  for (const art of all) assert.ok(paletteSvg(startMix(art.palette), 'web').includes('</svg>'))
  assert.ok(paletteSvg(startMix(['#696969']), 'poster').includes('>100%</text>'))
})

test('the export boundary accepts only normalized colors and valid integer shares', () => {
  for (const mix of [
    { colors: ['#fff"/><script/>'], shares: [100] },
    { colors: ['red; background: url(about:blank)'], shares: [100] },
    { colors: [], shares: [] },
    { colors: [...palette, '#ff0'], shares: [20, 20, 20, 20, 10, 10] },
    { colors: ['#fff', '#000'], shares: [100] },
    { colors: ['#fff', '#000'], shares: [-1, 101] },
    { colors: ['#fff', '#000'], shares: [50.2, 49.8] },
    { colors: ['#fff', '#000'], shares: [30, 20] },
  ]) {
    assert.throws(() => paletteSvg(mix, 'poster'))
    assert.throws(() => paletteCss(mix))
  }
})

require.extensions['.css'] = () => {}
const { default: PaletteEdit } = require('../app/PaletteEdit') as typeof import('../app/PaletteEdit')
test('the bilingual editor only renders while open and handles monochrome sources', () => {
  const draw = (visible: boolean, zh: boolean, colors: string[]) =>
    renderToStaticMarkup(
      createElement(PaletteEdit, {
        visible,
        zh,
        colors,
        hasUploads: true,
        close() {},
        onColor() {},
      }),
    )
  assert.equal(draw(false, true, palette), '')
  const zh = draw(true, true, palette)
  assert.match(zh, /调配色卡/)
  assert.match(zh, /用此色找图/)
  assert.match(zh, /type="range"/)
  assert.match(zh, /下载 SVG 色卡/)
  assert.match(zh, /导出 CSS 变量/)
  const en = draw(true, false, ['#123'])
  assert.match(en, /Edit palette/)
  assert.match(en, /100%/)
  assert.doesNotMatch(en, /type="range"/)
})
