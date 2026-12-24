import test from 'node:test'
import assert from 'node:assert/strict'
import type { Entry } from '../lib/archive'
import { recentPreference } from '../lib/recent'

const day = 86_400_000
const now = new Date(2026, 11, 21, 12).getTime()

function row(at: number | null, value: number): Entry {
  return {
    at,
    kind: at === null ? 'previous' : 'test',
    target: Array(8).fill(value),
    ids: ['f3992'],
    cats: ['fashion'],
    effective: 20,
  }
}

test('recent preference needs at least two dated local days and ignores future snapshots', () => {
  assert.equal(recentPreference([], now), null)
  const invalid = [row(null, 1), row(NaN, 1), row(now + 1, 1), row(now + day, 1)]
  assert.equal(recentPreference([...invalid, row(now, 0), row(now - 1, 1)], now), null)
  const result = recentPreference([...invalid, row(now, 0), row(now - day, 0)], now)
  assert.deepEqual(result, { target: Array(8).fill(0), count: 2 })
})

test('local midnight separates days, with the latest save per day regardless of input order', () => {
  const midnight = new Date(2026, 0, 1).getTime()
  const input = [row(midnight + 1, 0), row(midnight - 1, 0), row(midnight, 1), row(midnight - 2, 1)]
  const original = structuredClone(input)
  assert.deepEqual(recentPreference(input, now), { target: Array(8).fill(0), count: 2 })
  assert.deepEqual(input, original)
})

test('each 90 days halves the relative weight on all eight axes, even long after the last save', () => {
  const latest = row(now, 1)
  latest.target[1] = 0
  const prior = row(now - 90 * day, 0)
  prior.target[1] = 1
  const input = [prior, latest, row(now - 180 * day, 0)]
  const expected = { target: [4, 2, 4, 4, 4, 4, 4, 4].map((n) => n / 7), count: 3 }
  assert.deepEqual(recentPreference(input, now), expected)
  assert.deepEqual(recentPreference(input, now + day * 150_000), expected)
})
