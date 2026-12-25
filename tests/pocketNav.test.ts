import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
require.extensions['.css'] = () => {}
const { default: PocketNav } = require('../app/PocketNav') as typeof import('../app/PocketNav')

function render(page: string, zh: boolean, visible = true) {
  return renderToStaticMarkup(createElement(PocketNav, { page, zh, visible, visit: () => {} }))
}

test('mobile navigation presents five named controls in each language', () => {
  const zh = render('home', true)
  const en = render('assistant', false)
  assert.match(zh, /role="navigation" lang="zh-CN" aria-label="底部导航"/)
  assert.match(en, /role="navigation" lang="en" aria-label="Bottom navigation"/)
  for (const [markup, labels] of [
    [zh, ['首页', '探索', 'DNA', '创作', '我的']],
    [en, ['Home', 'Explore', 'DNA', 'Create', 'Me']],
  ] as const) {
    assert.equal(markup.match(/<button type="button"/g)?.length, 5)
    assert.equal(markup.match(/<span aria-hidden="true">/g)?.length, 5)
    assert.deepEqual(
      [...markup.matchAll(/<\/span>([^<]+)<\/button>/g)].map((match) => match[1]),
      labels,
    )
  }
})

test('only the current section is marked, including related routes', () => {
  for (const [page, current] of Object.entries({
    home: 'Home',
    discover: 'Explore',
    explore: 'Explore',
    assistant: 'Explore',
    dna: 'DNA',
    creative: 'Create',
    community: 'Explore',
    boards: 'Me',
    books: 'Create',
    profile: 'Me',
    portfolio: 'Me',
    space: 'Me',
    history: 'DNA',
  })) {
    const markup = render(page, false)
    const active = markup.match(/<button [^>]*aria-current="page".*?<\/button>/g)
    assert.equal(active?.length, 1, page)
    assert.ok(active[0].endsWith(current + '</button>'), page)
  }
  assert.doesNotMatch(render('unknown', true), /aria-current/)
})

test('button activation visits the five destinations in display order', () => {
  const visited: string[] = []
  const nav = PocketNav({
    page: 'home',
    visible: true,
    zh: true,
    visit: (dest) => visited.push(dest),
  })
  assert.ok(nav)
  const buttons: ReactElement<{ onClick: () => void }>[] = nav.props.children
  for (const button of buttons) button.props.onClick()
  assert.deepEqual(visited, ['home', 'explore', 'dna', 'creative', 'profile'])
})

test('immersive screens can omit all controls and the extra page inset', () => {
  assert.equal(render('test', true, false), '')
  assert.equal(render('home', false, false), '')
})
