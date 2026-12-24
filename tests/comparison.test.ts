import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, axes } from '../lib/gallery'
import index from '../lib/reference-index.json'
import { describeReferences } from '../lib/visualSet'
import { traits, type Visual } from '../lib/reference'

require.extensions['.css'] = () => {}
const { default: PhotoComparison } =
  require('../app/PhotoComparison') as typeof import('../app/PhotoComparison')
const library = Object.values(index)
const samples = all.slice(0, 6).map((art, i) => ({
  data: (index as Record<string, Visual>)[art.id],
  preview: 'data:image/jpeg;base64,' + i,
  example: i % 2 ? art : undefined,
}))
function render(count: number, zh: boolean, target?: number[]) {
  return renderToStaticMarkup(
    createElement(PhotoComparison, {
      photos: samples.slice(0, count),
      zh,
      target,
      inspect() {},
    }),
  )
}

test('photo comparison starts collapsed, accepts mixed sources and requires at least two photos', () => {
  assert.equal(render(1, true), '')
  for (let n = 2; n <= 6; n++) {
    const html = render(n, true)
    assert.match(html, /逐张对比/)
    assert.doesNotMatch(html, /<details[^>]* open|DNA/)
    assert.equal(html.match(/查看单图分析/g)?.length, n)
    assert.equal(html.match(/class="pc-value"/g)?.length, n * 5)
    assert.equal(html.match(/scope="row"/g)?.length, 6)
    for (const { example, data } of samples.slice(0, n)) {
      const palette = example?.palette ?? data.palette.map((color) => color.hex)
      assert.ok(html.includes(palette.join(', ')))
    }
  }
})

test('each column matches the individual analysis for all five percentiles and the optional DNA score', () => {
  const target = all[3].v
  const html = render(6, false, target)
  assert.match(html, /My DNA match/)
  assert.doesNotMatch(render(2, false, [0, 1]), /DNA/)
  const fits = [...html.matchAll(/<b>(\d+)<\/b> \/ 100/g)].map((m) => Number(m[1]))
  assert.deepEqual(
    fits,
    samples.map(({ data }) => describeReferences([data], library, target)!.match),
  )
  const scores = [...html.matchAll(/left:(\d+)%/g)].map((m) => Number(m[1]))
  assert.deepEqual(
    scores,
    axes(false)
      .slice(0, 5)
      .flatMap(([lo, hi], k) => {
        assert.ok(html.includes('0 · ' + lo) && html.includes('100 · ' + hi))
        return samples.map(({ data }) => Math.round(traits(data, library)[k] * 100))
      }),
  )
})
