import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { size, type Paper } from '../lib/moodTypes'
import { newNote, blankDoc } from '../lib/moodProject'
require.extensions['.css'] = () => {}
const { default: MoodStage, stageRect } =
  require('../app/MoodStage') as typeof import('../app/MoodStage')

const layer = { ...newNote('Title', 'head', '#222222'), x: 205, y: 301, w: 300, h: 179 }
test('resizing each paper and corner anchors the opposite corner even outside the page', () => {
  for (const p of ['portrait', 'landscape', 'square'] as Paper[])
    for (const c of ['nw', 'ne', 'se', 'sw'] as const) {
      const { w, h } = size(p)
      for (const dx of [-3000, -15.7, 0, 10, 3900])
        for (const dy of [-2700, -11, 0, 6.8, 2500]) {
          const r = stageRect(layer, p, c, dx, dy)
          assert.ok(
            r.x >= 0 && r.y >= 0 && r.w >= 24 && r.h >= 24 && r.x + r.w <= w && r.y + r.h <= h,
          )
          if (c.endsWith('w')) assert.equal(r.x + r.w, layer.x + layer.w)
          else assert.equal(r.x, layer.x)
          if (c.startsWith('n')) assert.equal(r.y + r.h, layer.y + layer.h)
          else assert.equal(r.y, layer.y)
        }
    }
})
test('movement snaps only when asked, keyboard nudges stay precise and locked frames never move', () => {
  const r = stageRect(layer, 'landscape', 'move', 244, 58, 6)
  assert.equal(r.x, 450)
  assert.equal(r.y, 361)
  assert.equal(stageRect(layer, 'landscape', 'move', 244, 58).x, 449)
  const locked = { ...layer, locked: true }
  for (const c of ['move', 'nw', 'ne', 'se', 'sw'] as const) {
    assert.deepEqual(stageRect(locked, 'portrait', c, -50, 200), { x: 205, y: 301, w: 300, h: 179 })
  }
})
test('canvas layers expose accessible names, one selected frame and handles only when unlocked', () => {
  const noop = () => {}
  const render = (locked: boolean, selected: string) =>
    renderToStaticMarkup(
      createElement(MoodStage, {
        zh: false,
        doc: { ...blankDoc(false), layers: [{ ...layer, locked }] },
        colors: [],
        images: new Map(),
        selected,
        select: noop,
        commit: noop,
        editText: noop,
        remove: noop,
      }),
    )
  const active = render(false, 'head')
  assert.match(active, /Canvas layer 1 · Title/)
  assert.equal((active.match(/mw-outline/g) || []).length, 1)
  assert.equal((active.match(/mw-corner/g) || []).length, 4)
  assert.doesNotMatch(render(true, 'head'), /mw-corner/)
  assert.doesNotMatch(render(false, ''), /mw-outline/)
})
