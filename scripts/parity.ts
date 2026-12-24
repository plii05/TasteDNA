// Reuse the production browser algorithms, including the backup serializer.
import { newBook } from '../lib/book'
import { all, byId, byVector, categories, personalized, proto, vectors } from '../lib/gallery'
import { nextPair, type Cat } from '../lib/engine'
import { portrait, snapshot, type AppState } from '../lib/archive'
import { exportBackup } from '../lib/transfer'

const pool = [...all].sort((a, b) => Math.sin(+a.id.slice(1) * 13) - Math.sin(+b.id.slice(1) * 13))
const cases = [
  ...Object.entries(proto).map(([concept, vector]) => ({
    concepts: [concept],
    image_id: null,
    expected: byVector(pool, vector).map((a) => a.id),
  })),
  ...all.map((art) => ({
    concepts: [],
    image_id: art.id,
    expected: byVector(
      pool.filter((a) => a !== art),
      vectors[art.id],
    ).map((a) => a.id),
  })),
]
const scenarios: { seed: number; cats: Cat[] }[] = [
  { seed: 1234, cats: [] },
  { seed: 903, cats: ['fashion'] },
  { seed: 7761, cats: ['photo', 'architecture'] },
  { seed: 1104, cats: ['art', 'design', 'nature', 'life'] },
  { seed: 1108, cats: categories },
]
const profiles = scenarios.map(({ seed, cats }, index) => {
  const done: NonNullable<AppState['done']> = { seed, cats, votes: [] }
  for (let i = 0; i < 20; i++) {
    const [a, b] = nextPair(all, done.votes, done.cats, seed)
    const choices = ['a', 'b', 'none', 'both', 'skip'] as const
    done.votes.push({ a: a.id, b: b.id, choice: choices[(i + index) % choices.length] })
  }
  const state: AppState = {
    zh: true,
    night: false,
    done,
    draft: { ...done, votes: done.votes.slice(0, 4) },
    hidden: [all[2].id],
    boards: [
      { id: 'main', name: '', ids: [all[0].id] },
      {
        id: 'a-1',
        name: '街景 / 蓝调',
        ids: [all[1].id],
        ...(index === 1
          ? {
              note: '冬天的光 🌤',
              tags: ['逆光', '街头'],
              template: 'free' as const,
              layout: [[0, 20, 360, 6200, 8000, 0]],
            }
          : {}),
      },
    ],
    history: [],
  }
  if (index === 2) {
    state.boards[1].projectOnly = true
    state.shortlist = [all[4].id]
    state.boards[1].book = newBook('街景', state.boards[1].ids)
  }
  if (index === 3) {
    const selection = cats.map((cat) => all.find((item) => item.cat === cat)!.id)
    const board = state.boards[1]
    board.name = '艺术与日常'
    board.ids = selection
    board.book = newBook(board.name, selection)
    board.recipe = {
      axes: [22, 58, 87, 21, 63, 63, 29, 26],
      cat: 'design',
      diversity: 35,
      ids: selection,
      pinned: [selection[1]],
    }
    state.shortlist = selection
  }
  state.history = [snapshot(state, 'test', 1780000000000)!]
  const { target, ids } = portrait(state)
  const blocked = [...state.hidden, ...ids, ...done.votes.flatMap((v) => [v.a, v.b])]
  const feeds = [0, 0.35, 1].map((diversity) => ({
    diversity,
    expected: personalized(
      all,
      target,
      ids.map((id) => byId[id]),
      blocked,
      diversity,
    ).map((a) => a.id),
  }))
  return { data: JSON.parse(exportBackup(state, 1)).data, target, ids, blocked, feeds }
})
console.log(JSON.stringify({ cases, profiles }))
