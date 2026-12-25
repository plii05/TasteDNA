import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Trial, { exercises } from '../app/Trial'
import { tasks } from '../lib/acceptance'
import { byId } from '../lib/gallery'
import { coreSection } from '../lib/coreNav'
test('all five trial tasks use existing destinations and public gallery IDs', () => {
  assert.equal(exercises.length, tasks.length)
  for (const [page, id] of exercises) {
    assert.ok(coreSection(page))
    assert.ok(byId[id])
  }
  assert.equal(coreSection('trial'), 'home')
})
test('trial instructions render locally in both languages and never start on normal pages', () => {
  for (const zh of [true, false]) {
    const render = (page: string) =>
      renderToStaticMarkup(createElement(Trial, { zh, page, go() {} }))
    assert.equal(render('home'), '')
    const html = render('trial')
    assert.match(html, /aria-current="step"/)
    assert.ok(html.includes(zh ? '开始体验' : 'Start task'))
    assert.equal((html.match(/aria-pressed="false"/g) || []).length, 5)
    assert.ok(!html.includes('type="checkbox"'))
  }
})
