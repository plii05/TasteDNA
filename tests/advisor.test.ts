import test from 'node:test'
import assert from 'node:assert/strict'
import { advise, type AdvisorInput, type Goal } from '../lib/advisor'
import { samplePhotos } from '../lib/photoShelf'
import { all, byId } from '../lib/gallery'
import { visualAxes, signals } from '../lib/insightSignals'
import { snapshot } from '../lib/styleArchive'
import { answerIndex } from '../lib/campPlan'
import { changeAnswer, emptyJournal, newRound, submit } from '../lib/campJournal'
import { measure, side } from '../lib/reference'

const photos = samplePhotos((ids) => ids)
const input: AdvisorInput = {
  photo: photos[0],
  goal: 'balance',
  zh: true,
  items: all,
  likes: [],
  history: [],
  journal: emptyJournal(),
  styles: [],
  variant: 0,
}
const goals: Goal[] = ['balance', 'frame', 'light', 'color']
test('Advisor describes real gallery percentiles and connects each focus to a matching lesson', () => {
  for (const goal of goals)
    for (const photo of photos) {
      const args = { ...input, goal, photo }
      const a = advise(args)
      assert.equal(a.title.length <= 14, true)
      assert.equal(a.task.steps.length, 3)
      assert.equal([1, 2, 0, 3, 4, 1, 2][a.task.day], a.axis)
      assert.deepEqual(a.values, visualAxes([photo.visual]))
      assert.equal(a.baseline, undefined)
      assert.deepEqual(a.personal, [])
      assert.ok(a.why.includes(String(a.values[a.axis])))
      if (goal === 'color') assert.ok(a.axis <= 1)
      if (goal === 'light') assert.equal(a.axis, 2)
      if (goal === 'frame') assert.ok(a.axis >= 3)
    }
})
test('Advice remains local, language-independent in calculations, and stable as works rotate', () => {
  const a = advise(input)
  assert.deepEqual(a, advise(input))
  const b = advise({ ...input, zh: false })
  assert.doesNotMatch(JSON.stringify(b), /[一-龥]/)
  assert.deepEqual(
    a.references.map((x) => x.id),
    b.references.map((x) => x.id),
  )
  const { references, ...rest } = advise({ ...input, variant: 1 })
  assert.notDeepEqual(references, a.references)
  assert.deepEqual({ ...rest, references: a.references }, a)
  assert.equal(new Set(references.map((x) => x.id)).size, 3)
})
test('No selected, hidden, duplicate or blocked sample can fill a missing reference slot', () => {
  const sample = byId[input.photo.id.slice('local-sample-'.length)]
  const items = [sample, all[2], all[2], all[1]]
  const a = advise({
    ...input,
    items,
    excludeId: all[2].id,
    likes: [all[4].id],
    target: Array(8).fill(0.9),
  })
  assert.deepEqual(
    a.references.map((x) => x.id),
    [all[1].id],
  )
  assert.equal(a.baseline, undefined)
  assert.deepEqual(a.personal, [])
  assert.deepEqual(advise({ ...input, items: [] }).references, [])
})
test('Historical context honors consent boundaries and distinguishes retry from first attempts', () => {
  let run = newRound(all, [], [], 'balance', 0)!
  const d = run.plan[6]
  run = submit(submit(run, 6, d.pick[0], 1), 6, d.quiz[1 - answerIndex(d)], 1)
  run = changeAnswer(run, 6, { note: 'PRIVATE' })
  const ctx: AdvisorInput = {
    ...input,
    goal: 'light',
    likes: [all[2].id],
    target: Array(8).fill(0.31),
    history: [
      {
        ids: [all[2].id],
        target: Array(8).fill(0.11),
        kind: 'manual',
        cats: [],
        effective: 1,
        at: 2,
      },
    ],
    styles: [snapshot(signals([photos[1]]), 'all', 'PRIVATE', 1, 'style-1')],
    journal: { version: 1, runs: [run] },
    photo: { ...input.photo, label: 'PRIVATE', src: 'PRIVATE', album: 'PRIVATE' },
  }
  const a = advise(ctx)
  assert.equal(a.personal.length, 4)
  assert.equal(a.task.day, 6)
  assert.match(a.personal.join(' '), /初答/)
  assert.doesNotMatch(JSON.stringify(a), /PRIVATE/)
  assert.deepEqual(a.baseline, [31, 31, 31, 31, 31])
  assert.match(
    advise({
      ...ctx,
      journal: { version: 1, runs: [changeAnswer(run, 6, { reviewed: true })] },
    }).personal.join(' '),
    /复练/,
  )
  assert.equal(advise({ ...ctx, items: [] }).personal.length, 1)
})
test('A uniform grayscale image does not imply a warm cast or local light source', () => {
  const visual = measure(new Uint8Array(side * side * 4).fill(255))
  const photo = { ...input.photo, visual }
  assert.equal(advise({ ...input, goal: 'color', photo }).axis, 0)
  assert.match(advise({ ...input, goal: 'light', photo }).strength, /各处受光接近/)
})

test('The overview and specialist views differ even on the same axis', () => {
  const a = advise(input)
  const goal = a.axis === 2 ? 'light' : a.axis < 2 ? 'color' : 'frame'
  const b = advise({ ...input, goal })
  assert.notEqual(a.title, b.title)
  assert.notEqual(a.strength, b.strength)
  assert.deepEqual(a.values, b.values)
  assert.deepEqual(advise({ ...input, target: Array(8).fill(0.5) }).personal, [])
})

test('A single known pick becomes a preferred reference and contributes only measured ranks', () => {
  const a = advise({ ...input, likes: [all[2].id] })
  assert.ok(a.references.some(({ id }) => id === all[2].id))
  assert.equal(a.personal.length, 1)
  assert.equal(a.baseline?.length, 5)
  const b = advise({
    ...input,
    likes: [all[2].id, all[2].id],
    goal: 'color',
    target: Array(8).fill(NaN),
  })
  assert.deepEqual(b.baseline, a.baseline)
})
