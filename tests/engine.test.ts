import assert from 'node:assert/strict'
import test from 'node:test'
import { nextPair, profile, recommend, match, type Cat, type Art, type Vote } from '../lib/engine'

const neutral = Array(8).fill(0.5)
const cats: Cat[] = ['photo', 'fashion', 'architecture', 'space']
function image(id: string, cat: Cat, v: number[]): Art {
  return { id, cat, url: '', credit: '', palette: [], v, w: 1, h: 1 }
}
const images = cats.flatMap((cat, i) =>
  Array.from({ length: 16 }, (_, j) =>
    image(
      cat + j,
      cat,
      neutral.map((_, k) => ((17 * i + (j + 1) * (k + 3)) % 23) / 22),
    ),
  ),
)
const a = image('red', 'photo', [1, ...neutral.slice(1)])
const b = image('gray', 'photo', [0, ...neutral.slice(1)])
const c = image('pink', 'photo', [0.95, ...neutral.slice(1)])

function session(items: Art[], categories: Cat[], choice: Vote['choice'], seed = 5) {
  const votes: Vote[] = []
  for (let i = 0; i < 20; i++) {
    const [first, second] = nextPair(items, votes, categories, seed)
    assert.notEqual(first.id, second.id)
    assert.equal(first.cat, second.cat)
    if (categories.length) assert.ok(categories.includes(first.cat))
    votes.push({ a: first.id, b: second.id, choice })
  }
  return votes
}

test('20 skips preserve a neutral profile, no repeat images in a large pool, even domain coverage', () => {
  const votes = session(images, [], 'skip')
  const shown = votes.flatMap((x) => [x.a, x.b])
  assert.equal(new Set(shown).size, 40)
  for (const cat of cats) assert.equal(shown.filter((id) => id.startsWith(cat)).length, 10)
  assert.deepEqual(profile(images, votes, [], []), neutral)
})

test('one-domain sessions rotate 16 images for 20 rounds without a repeated pair', () => {
  const votes = session(images, ['fashion'], 'a')
  const pairs = votes.map((x) => [x.a, x.b].sort().join(','))
  assert.equal(new Set(pairs).size, 20)
  assert.equal(new Set(votes.slice(0, 8).flatMap((v) => [v.a, v.b])).size, 16)
  const target = profile(images, votes, [], [])
  assert.ok(target.every((x) => x >= 0 && x <= 1))
})

test('seeded undo and replay are deterministic, preferences adapt later questions', () => {
  const votes = session(images, ['space', 'photo'], 'b')
  const other = session(images, ['space', 'photo'], 'a')
  assert.deepEqual(
    votes.slice(0, 6).map((x) => x.a),
    other.slice(0, 6).map((x) => x.a),
  )
  assert.notDeepEqual(
    votes.slice(6).map((x) => x.a),
    other.slice(6).map((x) => x.a),
  )
  for (const i of [0, 5, 12, 19]) {
    const drawn = nextPair(images, votes.slice(0, i), ['space', 'photo'], 5)
    assert.deepEqual(
      drawn.map((x) => x.id),
      [votes[i].a, votes[i].b],
    )
  }
  assert.notDeepEqual(session(images, ['space', 'photo'], 'b', 80), votes)
})

test('an isolated feature moves in the preferred direction and swapping sides preserves that vote', () => {
  const target = profile([a, b], [{ a: a.id, b: b.id, choice: 'a' }], [], [])
  assert.ok(target[0] > 0.5)
  assert.deepEqual(target.slice(1), neutral.slice(1))
  assert.deepEqual(target, profile([a, b], [{ a: b.id, b: a.id, choice: 'b' }], [], []))
  assert.ok(match(a, target) > match(b, target))
})

test('both, neither, likes and dismissals provide absolute signals and ignore unknown ids', () => {
  const score = (choice: Vote['choice']) => profile([a, c], [{ a: a.id, b: c.id, choice }], [], [])[0]
  assert.ok(score('both') > score('skip'))
  assert.ok(score('none') < score('skip'))
  assert.ok(profile([a], [], [a.id], [])[0] > 0.5)
  assert.ok(profile([a], [], [], [a.id])[0] < 0.5)
  assert.deepEqual(profile([a], [], [a.id, a.id, 'unknown'], []), profile([a], [], [a.id], []))
  assert.deepEqual(profile([a], [{ a: 'removed', b: a.id, choice: 'b' }], [], []), neutral)
})

test('MMR preserves the top match, diversifies the next picks, respects exclusions and does not mutate', () => {
  const pool = [c, b, a]
  assert.deepEqual(recommend(pool, a.v, [], 0), [a, c, b])
  assert.deepEqual(recommend(pool, a.v, [], 1), [a, b, c])
  assert.deepEqual(recommend(pool, a.v, [a.id], 1), [c, b])
  assert.deepEqual(recommend(pool, a.v, [a.id, b.id, c.id], 1), [])
  assert.deepEqual(pool, [c, b, a])
  assert.equal(match(a, a.v), 100)
  assert.equal(match(image('zero', 'space', Array(8).fill(0)), Array(8).fill(1)), 0)
})

test('synthetic ideal-point preferences generalize to unseen pair choices in this fixture', () => {
  // Mechanical check under the model's own distance assumption. No human labels.
  let state = 27
  const sample = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const train = Array.from({ length: 60 }, (_, i) => image('train' + i, 'photo', neutral.map(sample)))
  const holdout = Array.from({ length: 100 }, (_, i) => image('held' + i, 'photo', neutral.map(sample)))
  const pick = (left: Art, right: Art, ideal: number[]) => {
    const error = (x: Art) => x.v.reduce((sum, v, i) => sum + (v - ideal[i]) ** 2, 0)
    return error(left) < error(right) ? 'a' : 'b'
  }
  let learned = 0,
    baseline = 0
  for (let person = 0; person < 12; person++) {
    const ideal = neutral.map(sample)
    const votes: Vote[] = []
    for (let round = 0; round < 20; round++) {
      const [left, right] = nextPair(train, votes, [], person)
      votes.push({ a: left.id, b: right.id, choice: pick(left, right, ideal) })
    }
    const estimated = profile(train, votes, [], [])
    for (let i = 0; i < holdout.length; i += 2) {
      const predict = (t: number[]) => pick(holdout[i], holdout[i + 1], t)
      learned += Number(predict(estimated) === predict(ideal))
      baseline += Number(predict(neutral) === predict(ideal))
    }
  }
  assert.ok(learned > baseline)
})
