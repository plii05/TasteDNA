import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, categories, details, path, tags } from '../lib/gallery'
import { scenes, sceneFor, sceneChoices, composeScene, pinScene, closestTrait } from '../lib/scenes'

require.extensions['.css'] = () => {}
const { default: Scenes } = require('../app/Scenes') as typeof import('../app/Scenes')

test('bilingual scene briefs use six distinct purpose-specific roles with verified alternatives', () => {
  assert.equal(new Set(scenes.map((s) => s.slug)).size, 6)
  assert.equal(sceneFor('__proto__'), scenes[0])
  const seen = new Set()
  for (const s of scenes) {
    assert.equal(sceneFor(s.slug), s)
    assert.ok(s.zh && s.en && s.brief.every(Boolean))
    assert.equal(s.roles.length, 6)
    const ids = s.roles.flatMap((r) => r.choices)
    assert.equal(new Set(ids).size, ids.length)
    assert.ok(ids.includes(s.cover))
    for (const r of s.roles) {
      assert.ok(r.zh && r.en && r.choices.length >= 5)
      for (const id of r.choices) {
        const art = byId[id]
        assert.ok(art, id)
        seen.add(art.cat)
        if (s.slug === 'poster') assert.equal(details[id]?.kind, 'poster')
        if (s.slug === 'table') assert.ok(['photo', 'space', 'life'].includes(art.cat))
        if (s.slug === 'exhibit') assert.equal(art.cat, 'art')
      }
    }
  }
  assert.deepEqual(seen, new Set(categories))
})
test('personal ordering responds to preferences within roles, preserves the curated path and defers already-liked picks', () => {
  for (const s of scenes) {
    const curated = sceneChoices(s, [], [])
    assert.deepEqual(
      curated,
      s.roles.map((r) => r.choices),
    )
    const favorites = curated.map((q) => byId[q[0]])
    const ranked = (value: number) => sceneChoices(s, [], [], Array(8).fill(value), favorites)
    assert.deepEqual(ranked(0.1), ranked(0.1))
    assert.notDeepEqual(
      ranked(0.1).map((q) => q[0]),
      ranked(0.9).map((q) => q[0]),
    )
    ranked(0.1).forEach((pool, i) => {
      assert.deepEqual(new Set(pool), new Set(curated[i]))
      assert.equal(pool.at(-1), favorites[i].id)
    })
  }
})
test('locked picks stay in position, single swaps affect only one slot and shuffles exhaust alternatives before recycling', () => {
  for (const s of scenes) {
    const choices = sceneChoices(s, [], [])
    const first = composeScene(choices)
    const fixed = pinScene(first, first.ids[0])
    assert.deepEqual(pinScene(fixed, first.ids[0]), first)
    assert.equal(pinScene(first, '__proto__'), first)
    assert.deepEqual(composeScene(choices, fixed, 0), fixed)
    const next = composeScene(choices, fixed, 1)
    assert.deepEqual(next.ids, [first.ids[0], choices[1][1], ...first.ids.slice(2)])
    assert.equal(composeScene(choices, fixed), fixed)
    const ranked = composeScene(
      choices.map((xs) => xs.slice().reverse()),
      fixed,
      'rank',
    )
    assert.equal(ranked.ids[0], fixed.ids[0])
    assert.equal(ranked.ids[1], choices[1].at(-1))
    let sheet = fixed
    for (let i = 1; i <= 16; i++) {
      sheet = composeScene(choices, sheet, 'shuffle')
      assert.equal(sheet.ids[0], first.ids[0])
      assert.equal(new Set(sheet.ids).size, 6)
      assert.equal(new Set(sheet.seen).size, sheet.seen.length)
      for (let j = 1; j < 6; j++) assert.equal(sheet.ids[j], choices[j][i % choices[j].length])
    }
  }
})
test('hidden or muted works cannot leak through a pin, partial set, exhausted role or subsequent save', () => {
  const scene = sceneFor('journey')
  const slots = sceneChoices(scene, [], [])
  const first = composeScene(slots)
  const pinned = pinScene(first, first.ids[2])
  const hidden = [...slots[1], first.ids[2]]
  const partial = composeScene(sceneChoices(scene, hidden, []), pinned)
  assert.deepEqual(partial.pinned, [])
  assert.equal(partial.ids[1], '')
  assert.ok(partial.ids[2] && slots[2].includes(partial.ids[2]))
  assert.equal(partial.ids[3], first.ids[3])
  const muted = tags(byId[first.ids[3]])[0]
  const options = sceneChoices(scene, hidden, [muted], Array(8).fill(0.7), [byId[first.ids[2]]])
  assert.ok(options.flat().every((id) => !hidden.includes(id) && !tags(byId[id]).includes(muted)))
  const empty = composeScene(sceneChoices(scene, slots.flat(), []), pinned)
  assert.ok(empty.ids.every((id) => !id))
  assert.deepEqual(empty.pinned, [])
})
test('scene comparison uses displayed rounded averages, not a forecast or a fabricated value', () => {
  const target = Array(8).fill(0.6)
  const picks = all.slice(0, 6)
  assert.equal(closestTrait([], target), null)
  const result = closestTrait(picks, target)!
  const means = target.map((_, i) =>
    Math.round((100 * picks.reduce((acc, w) => acc + w.v[i], 0)) / 6),
  )
  assert.equal(result.mean, means[result.i])
  assert.equal(result.profile, 60)
  assert.equal(result.gap, Math.min(...means.map((x) => Math.abs(x - 60))))
})
test('scene links render correctly without a profile and both languages explain personalized ranking', () => {
  const noop = () => assert.fail('static rendering must not change user data')
  const render = (slug: string, zh: boolean, profile = false, hidden: string[] = []) =>
    renderToStaticMarkup(
      createElement(Scenes, {
        tools: { zh, open: noop, toggle: noop, saved: [] },
        initial: slug,
        positive: profile ? all.slice(0, 3) : [],
        target: profile ? all[0].v : undefined,
        hidden,
        muted: [],
        back: noop,
        save: noop,
        studio: noop,
        onScene: noop,
      }),
    )
  for (const zh of [true, false]) {
    for (const s of scenes) {
      const markup = render(s.slug, zh)
      assert.ok(markup.includes('<h2>' + (zh ? s.zh : s.en) + '</h2>'))
      assert.ok(markup.includes(path(byId[s.cover])))
      assert.equal(markup.match(/<article>/g)?.length, 6)
      assert.equal(markup.match(/class="scene-pin"/g)?.length, 6)
      assert.ok(!markup.includes('scene-trait'))
      const ranked = render(s.slug, zh, true)
      assert.ok(ranked.includes(zh ? '与画像最接近的维度' : 'Closest to your profile'))
      assert.ok(ranked.includes(zh ? '调整搭配' : 'Remix'))
    }
    const empty = render(
      'table',
      zh,
      true,
      all.map((a) => a.id),
    )
    assert.doesNotMatch(empty, /<img |scene-trait|整组存板|Save as board/)
    assert.match(empty, /role="status"/)
  }
})
