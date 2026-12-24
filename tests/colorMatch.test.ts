import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { matchColor, normalizeHex } from '../lib/colorMatch'
import type { Art } from '../lib/engine'

function photo(id: string, ...palette: string[]): Art {
  return { id, palette, v: [], cat: 'photo', url: '', credit: '', w: 800, h: 800 }
}

test('HEX input accepts pasted and abbreviated colors without treating partial or alpha values as RGB', () => {
  for (const code of ['#AaBBcc', ' AaBBcC ', '#aBC', 'abc']) assert.equal(normalizeHex(code), '#aabbcc')
  const items = [photo('1', '#fff'), photo('2', '#000')]
  for (const code of ['', ' ', '#a', '#abcd', '#12gg34', '##ffa', '#ff00ff00', 'warm', 'FFF!']) {
    assert.equal(normalizeHex(code), '')
    assert.equal(matchColor(items, code), items)
  }
})

test('color ranking respects swatch prominence, ties, candidate scope and incoming order', () => {
  const items = [
    photo('other', '#eee'),
    photo('accent', '#fff', '#aaa', '#468', '#bbb', '#ff0000'),
    photo('main', '#f00'),
    photo('tied', '#ff0000', '#aaa'),
    photo('empty'),
    photo('bad', '#ffff'),
  ]
  const original = structuredClone(items)
  const ranked = matchColor(items, '#f00')
  assert.deepEqual(
    ranked.map((a) => a.id),
    ['main', 'tied', 'accent', 'other', 'empty', 'bad'],
  )
  assert.deepEqual(items, original)
  assert.deepEqual(matchColor(items.slice(0, 2), '#EEE'), items.slice(0, 2))
  assert.deepEqual(matchColor([], '#111'), [])
})

test('perceptual distance distinguishes a change in green from the same shift in blue', () => {
  const green = photo('green', '#80b080')
  const blue = photo('blue', '#8080b0')
  assert.deepEqual(matchColor([green, blue], '#808080'), [blue, green])
})

test('bilingual color control keeps the current HEX and reset button available when closed', () => {
  require.extensions['.css'] = () => {}
  const { default: ColorSearch } = require('../app/ColorSearch') as typeof import('../app/ColorSearch')
  const render = (value: string, zh: boolean) =>
    renderToStaticMarkup(createElement(ColorSearch, { zh, value, onChange() {} }))
  const blank = render('', true)
  assert.match(blank, /按颜色找图/)
  assert.doesNotMatch(blank, /清除颜色|color-panel/)
  const selected = render('#f2b', false)
  assert.match(selected, /Find by color/)
  assert.match(selected, /#FF22BB/)
  assert.match(selected, /Clear color/)
  assert.doesNotMatch(selected, /color-panel/)
})
