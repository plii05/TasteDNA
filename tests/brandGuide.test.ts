import test from 'node:test'
import assert from 'node:assert/strict'
import { brandCss, brandGuide } from '../lib/brandGuide'
import { bodyFont, dimensions, margin, scenes, titleFont, type Kit } from '../lib/brandTypes'

const kit: Kit = {
  name: '潮汐手记',
  colors: ['#f8f6ed', '#153438', '#0b5f77', '#9bc6c1', '#e87147'],
  face: 'editorial',
  composition: 'split',
  space: 'regular',
  align: 'left',
}
const copy = { title: '沿海漫游', subtitle: '海蓝与冷白', author: 'Yuki' }
const image = 'data:image/jpeg;base64,/9j/2Q=='

test('Visual guide and CSS export use the same palette, margins, type and composition as the scene renderer', () => {
  for (const [i, face] of (['editorial', 'book', 'sans'] as const).entries()) {
    const value: Kit = {
      ...kit,
      face,
      align: i ? 'center' : 'left',
      composition: (['split', 'frame', 'gallery'] as const)[i],
      space: (['regular', 'airy', 'compact'] as const)[i],
    }
    const css = brandCss(value),
      html = brandGuide(value, copy, true, Object.fromEntries(scenes.map((s) => [s, image])))
    assert.ok(html.includes(css))
    assert.ok(css.includes('--brand-title-font: ' + titleFont(value)))
    assert.ok(css.includes('--brand-title-weight: ' + (face === 'sans' ? 700 : 600)))
    assert.ok(css.includes('--brand-body-font: ' + bodyFont(value)))
    assert.ok(css.includes('--brand-margin: ' + margin(value) + '%'))
    assert.ok(css.includes('--brand-align: ' + value.align))
    assert.ok(css.includes('--brand-composition: ' + value.composition))
    for (const hex of kit.colors) {
      assert.ok(css.includes(hex))
      assert.ok(html.includes('<code>' + hex + '</code>'))
    }
    for (const text of [
      kit.name,
      copy.title,
      copy.subtitle,
      copy.author,
      '背景色',
      '文字色',
      '主色',
      '辅助色',
      '点缀色',
      '@media print',
      '@page',
      'break-before:page',
      'width=device-width',
    ]) {
      assert.ok(html.includes(text), text)
    }
    for (const s of scenes) assert.ok(html.includes(dimensions[s].join(' × ') + ' px'))
    assert.equal(html.split(image).length - 1, 4)
    assert.equal(html.match(/<article>/g)?.length, 2)
    assert.doesNotMatch(html, /https?:|<script|@import|url\(/i)
  }
})

test('Low-contrast ink stays in the color reference but guide and CSS expose the usable text color', () => {
  const pale: Kit = {
    ...kit,
    name: 'Fog',
    colors: ['#ffffff', '#ffffff', '#123456', '#234567', '#345678'],
  }
  const css = brandCss(pale)
  assert.ok(css.includes('--brand-ink: #ffffff;'))
  assert.ok(css.includes('--brand-caption: #123456;'))
  assert.ok(
    brandCss({ ...pale, colors: ['#000000', '#eeeeee', '#010101', '#eeeeee', '#ffffff'] }).includes(
      '--brand-caption: #ffffff;',
    ),
  )
  assert.ok(css.includes('--brand-text: #000000;'))
  const html = brandGuide(pale, { title: '', subtitle: '', author: '' }, false, { social: image })
  assert.ok(html.includes('1.00∶1'))
  assert.ok(html.includes('21.00∶1'))
  assert.equal(html.match(/Preview unavailable/g)?.length, 3)
  assert.equal(html.match(/<img /g)?.length, 1)
  assert.match(html, /lang="en"/)
  assert.doesNotMatch(html, /undefined|null|[\u4e00-\u9fff]/)
})

test('Export treats captions as text, ignores extra profile fields and rejects untrusted preview sources', () => {
  const unsafe = {
    ...kit,
    name: '</title><script>alert(1)</script>',
    ids: ['secret-artwork'],
    profile: 'private-data',
  }
  const caption = {
    title: '"<svg onload=alert(1)>',
    subtitle: 'Spring & Summer',
    author: "N'Z",
    ids: ['not-in-output'],
  }
  const html = brandGuide(unsafe, caption, true, {
    wallpaper: 'https://example.com/photo.jpg',
    social: 'data:image/svg+xml;base64,/9j/2Q==',
    poster: image + '" onerror="bad()',
    portfolio: 'javascript:foo()',
  })
  assert.match(html, /&lt;\/title&gt;&lt;script&gt;/)
  assert.match(html, /&quot;&lt;svg/)
  assert.match(html, /Spring &amp; Summer/)
  assert.match(html, /N&#39;Z/)
  assert.doesNotMatch(
    html,
    /secret-artwork|private-data|not-in-output|<img |<script|<svg|javascript:|example\.com|onerror/,
  )
  assert.match(html, /Content-Security-Policy/)
  assert.doesNotMatch(brandCss(unsafe), /script|secret-artwork/)
})

test('Only hex colors and known layout tokens can enter CSS', () => {
  const invalid = [
    { ...kit, colors: ['#ff00ff', '#123456', '#222222', 'red', '#555555'] },
    { ...kit, colors: [...kit.colors.slice(0, 4), '#000000;</style><script>script</script>'] },
    { ...kit, colors: Array(5) },
    { ...kit, face: '__proto__' },
    { ...kit, align: 'center;} body {background:black' },
    { ...kit, space: 'toString' },
    { ...kit, composition: 'url(foo)' },
  ]
  for (const value of invalid) {
    assert.throws(() => brandCss(value as Kit))
    assert.throws(() => brandGuide(value as Kit, copy, true))
  }
})
