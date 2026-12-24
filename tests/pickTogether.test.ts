import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, tags, path } from '../lib/gallery'
import { edits } from '../lib/edits'
import {
  examplePicks,
  pickCode,
  pickDraft,
  pickLink,
  readPicks,
  roundResult,
  togglePick,
  visibleRound,
} from '../lib/pickTogether'
require.extensions['.css'] = () => {}
const { default: PickTogether } =
  require('../app/PickTogether') as typeof import('../app/PickTogether')
const ids = edits[1].ids
const host = [1, 3]
const guest = [1, 5]
const invite = pickCode({ ids, host })
const reply = pickCode({ ids, host, guest })
const pairs = ids.flatMap((_, i) => ids.slice(i + 1).map((_, k) => [i, i + 1 + k]))
const noop = () => {}

test('all 15 invitations and 225 replies preserve six stable IDs and both unordered pairs', () => {
  const messages = new Set<string>()
  for (const a of pairs) {
    const message = pickCode({ ids, host: a })
    messages.add(message)
    assert.equal(message, pickCode({ ids, host: [...a].reverse() }))
    assert.deepEqual(readPicks('#together/' + message), { ids, host: a })
    assert.equal(roundResult({ ids, host: a }), null)
    for (const b of pairs) {
      const code = pickCode({ ids, host: a, guest: b })
      messages.add(code)
      assert.deepEqual(readPicks(code), { ids, host: a, guest: b })
      const result = roundResult({ ids, host: a, guest: b })!
      const shared = a.filter((i) => b.includes(i)).map((i) => ids[i])
      assert.deepEqual(result.shared, shared)
      assert.deepEqual(result.joint.slice(0, shared.length), shared)
      assert.equal(result.joint.length, 4 - shared.length)
      assert.deepEqual(new Set(result.joint), new Set([...a, ...b].map((i) => ids[i])))
      const flipped = roundResult({ ids, host: b, guest: a })!
      assert.equal(flipped.gap, result.gap)
      assert.equal(flipped.guestValue, result.hostValue)
      assert.deepEqual(result.joint, flipped.joint)
    }
  }
  assert.equal(messages.size, 240)
})

test('generated links strip unrelated query strings, fragment and credentials, while offline sharing uses the code', () => {
  const link = pickLink(invite, 'https://test:fake@example.com/catalog/?notes=private#taste=abc')
  assert.equal(link, 'https://example.com/catalog/#together/' + invite)
  assert.deepEqual(readPicks(link), { ids, host })
  assert.deepEqual(readPicks('  ' + invite.toLowerCase() + ' '), { ids, host })
  assert.deepEqual(readPicks('#together/' + reply), { ids, host, guest })
  assert.equal(pickLink(reply, 'file:///tmp/TasteDNA.html'), '')
  assert.equal(pickLink(reply, 'javascript:alert(0)'), '')
  assert.equal(pickLink(invite + '  ', 'https://example.org/'), '')
})

test('bad invites, repeats, malformed pairs and unrecognized slots cannot form a result', () => {
  for (const bad of [
    '',
    'P1-x',
    '#together/',
    'javascript:alert(1)#together/' + invite,
    'https://',
    invite.replace('P1', 'P9'),
    invite.slice(0, -1),
    invite + 'XX',
    invite.replace(ids[0], ids[1]),
    invite.replace(ids[1], 'constructor'),
    invite.replace(ids[1], '__proto__'),
    reply + ' -0',
    ' '.repeat(2048) + reply,
  ]) {
    assert.equal(readPicks(bad), null)
  }
  for (const invalid of [[1], [1, 1], [-1, 0], [6, 1], [2.5, 1], [2, 3, 4]]) {
    assert.equal(pickCode({ ids, host: invalid }), '')
    assert.equal(pickCode({ ids, host, guest: invalid }), '')
    assert.equal(roundResult({ ids, host, guest: invalid }), null)
  }
  const sparse = ids.slice()
  delete sparse[1]
  assert.equal(pickCode({ ids: sparse, host }), '')
  assert.deepEqual(visibleRound(sparse, [], []), [])
})

test('draft filling and rotations apply only to creators, while blocked incoming sets stay private', () => {
  assert.deepEqual(pickDraft(ids, [], []), ids)
  const partial = pickDraft([ids[4], ids[4], ids[2]], [], [])
  assert.deepEqual(partial.slice(0, 2), [ids[4], ids[2]])
  assert.equal(new Set(partial).size, 6)
  const again = pickDraft([], [], [], partial)
  assert.ok(again.every((id) => !partial.includes(id)))
  const muted = tags(byId[ids[1]])[0]
  const after = pickDraft(ids, [ids[0]], [muted])
  assert.ok(after.every((i) => i !== ids[0] && !tags(byId[i]).includes(muted)))
  assert.deepEqual(visibleRound(ids, [ids[0]], []), [])
  assert.deepEqual(visibleRound(ids, [], [muted]), [])
  assert.deepEqual(
    visibleRound(ids, [], []).map((a) => a.id),
    ids,
  )
  assert.equal(
    pickDraft(
      [],
      all.slice(4).map((a) => a.id),
      [],
    ).length,
    4,
  )
})

test('only two slots are selected and the example chooses the brightest pair without mutation', () => {
  const picks = togglePick(togglePick([], 0), 3)
  assert.deepEqual(picks, [0, 3])
  assert.strictEqual(togglePick(picks, 4), picks)
  assert.strictEqual(togglePick(picks, -1), picks)
  assert.deepEqual(togglePick(picks, 0), [3])
  const works = visibleRound(ids, [], [])
  const example = examplePicks(works)
  assert.deepEqual(
    example.map((i) => works[i].v[2]),
    works
      .map((a) => a.v[2])
      .sort((a, b) => b - a)
      .slice(0, 2),
  )
  assert.deepEqual(
    works.map((a) => a.id),
    ids,
  )
})

test('bilingual recipient view conceals the sender’s selections until reveal, and replies expose joint save actions', () => {
  for (const zh of [true, false]) {
    const render = (code: string, hidden: string[] = []) =>
      renderToStaticMarkup(
        createElement(PickTogether, {
          tools: { zh, open: noop, toggle: noop, saved: [], immerse: noop },
          seed: [],
          fragment: '#together' + (code ? '/' + code : ''),
          hidden,
          muted: [],
          positive: [],
          save: noop,
          visit: noop,
        }),
      )
    const invitation = render(invite)
    assert.equal(invitation, render(pickCode({ ids, host: guest })))
    assert.ok(invitation.includes(zh ? '确认并揭晓' : 'Reveal picks'))
    assert.ok(!invitation.includes(zh ? '存为项目' : 'Save project'))
    const result = render(reply)
    assert.ok(result.includes(zh ? '有一张选得一样' : 'One in common'))
    assert.ok(result.includes(zh ? '存为项目' : 'Save project'))
    assert.ok(result.includes(zh ? '做成画册' : 'Make book'))
    assert.ok(result.includes(path(byId[ids[1]])))
    assert.ok(!result.includes(zh ? '生成回信' : 'Create a reply'))
    assert.ok(!render(reply, [ids[3]]).includes('<img'))
    assert.ok(!render('unknown').includes('<img'))
    const home = render('')
    assert.ok(home.includes(zh ? '试用示例' : 'Try an example'))
    assert.ok(home.includes(zh ? '生成邀请' : 'Create invite'))
  }
})
