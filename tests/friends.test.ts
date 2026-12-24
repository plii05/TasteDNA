import test from 'node:test'
import assert from 'node:assert/strict'
import { all } from '../lib/gallery'
import { compareTastes, jointSelection, readTasteCode, tasteCode } from '../lib/friends'

const sample = [0, 1, 0, 0.1, 0.3, 0.4, 0.5, 0.6]
const own = [0.58, 0.38, 0.68, 0.82, 0.5, 0.4, 0.16, 0.78]

test('TD1 codes round-trip with bounded error and preserve neutral and endpoint values', () => {
  const code = tasteCode(sample)
  assert.equal(code, 'TD1-2Z25-BEHM-U6')
  assert.deepEqual(readTasteCode('  ' + code.toLowerCase().replaceAll('-', '') + '\n'), sample)
  for (const { v } of all) {
    const value = readTasteCode(tasteCode(v))!
    assert.equal(tasteCode(value), tasteCode(v))
    assert.ok(value.every((x, i) => Math.abs(x - v[i]) <= 1 / 60 + 1e-10))
  }
  for (const v of [
    [],
    [...own, 1],
    Array(8),
    [NaN, ...own.slice(1)],
    Array(8).fill(-0.1),
    Array(8).fill(1.1),
  ])
    assert.throws(() => tasteCode(v))
})

test('TD1 rejects wrong version, malformed body, any single substitution and distinct swapped digits', () => {
  const code = tasteCode(sample)
  for (const invalid of [
    '',
    code + '!',
    code.slice(1),
    code.slice(0, -1),
    code.replace('1', '2'),
    code.replace('-', ''),
    code.replace('Z', 'Ｚ'),
    code.replace('2', '0'),
    'a'.repeat(3000),
  ])
    assert.equal(readTasteCode(invalid), null)
  for (let i = 4; i < code.length; i++) {
    if (code[i] === '-') continue
    for (const sym of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
      if (sym !== code[i]) assert.equal(readTasteCode(code.slice(0, i) + sym + code.slice(i + 1)), null)
    }
    for (let j = i + 1; j < 13; j++) {
      if (code[j] === code[i] || code[j] === '-') continue
      const chars = [...code]
      ;[chars[i], chars[j]] = [chars[j], chars[i]]
      assert.equal(readTasteCode(chars.join('')), null)
    }
  }
})

test('comparison is symmetric, keeps neutral traits out of shared claims, and detects the biggest contrast', () => {
  const one = compareTastes(own, readTasteCode(tasteCode(sample))!)
  const other = compareTastes(sample, readTasteCode(tasteCode(own))!)
  assert.equal(one.score, other.score)
  assert.equal(compareTastes(own, own).score, 100)
  assert.equal(compareTastes(Array(8).fill(0), Array(8).fill(1)).score, 0)
  assert.equal(compareTastes(Array(8).fill(0.5), own).shared.length, 0)
  assert.equal(one.contrast.i, 3)
  assert.deepEqual(
    one.shared.map((x) => x.i),
    [5, 7],
  )
})

test('joint picks exclude hidden images, balance both sides, and return up to six distinct works', () => {
  const a = Array(8).fill(1),
    b = Array(8).fill(0)
  const mock = [a, b, Array(8).fill(0.5)].map((v, i) => ({ ...all[i], v }))
  assert.equal(jointSelection(mock, a, b, [])[0].id, mock[2].id)
  const hidden = all.slice(4).map((x) => x.id)
  const small = jointSelection(all, a, b, hidden)
  assert.equal(small.length, 4)
  assert.ok(small.every((x) => !hidden.includes(x.id)))
  const best = jointSelection(all, own, sample, [])
  assert.deepEqual(jointSelection(all, sample, own, []), best)
  assert.equal(new Set(best.map((x) => x.id)).size, 6)
})

test('invite can survive a pause and reload via the local URL fragment only', async () => {
  const { matchFragment, matchRoute, tasteCode } = await import('../lib/friends')
  const code = tasteCode([0, 0.2, 0.3, 0.4, 0.6, 0.7, 0.8, 1])
  for (const page of ['friends', 'home', 'test']) {
    const segment = matchFragment(page, code)
    assert.deepEqual(matchRoute('#' + segment), { page, code })
    assert.equal(matchRoute('#' + segment + 'abc'), null)
  }
  assert.equal(matchRoute('#test?taste=bad'), null)
  assert.equal(matchFragment('dna', code), 'dna')
})
