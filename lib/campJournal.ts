import { byId } from './gallery'
import type { Art } from './engine'
import { dateKey, validDay } from './calendar'
import { buildCamp, fixCamp, answerIndex, type Lesson, type Goal } from './campPlan'

export const campKey = 'tastedna.camp.v1'
export const goals: Goal[] = ['balance', 'familiar', 'explore']
export type Reply = {
  pick?: string
  answer?: string
  date?: string
  note?: string
  practice?: boolean
  reviewed?: boolean
}
export type Round = { goal: Goal; seed: number; plan: Lesson[]; answers: Reply[]; focus: number }
export type Journal = { version: 1; runs: Round[] }
export const emptyJournal = (): Journal => ({ version: 1, runs: [] })
export const maxRuns = 12
export const noteLimit = 140
export const allIds = (d: Lesson) => [...d.pick, ...d.quiz]
export const isCorrect = (d: Lesson, r: Reply) => !!r.answer && r.answer === d.quiz[answerIndex(d)]
export const countDone = (r: Round) => r.answers.filter((p) => p.answer).length
export const firstOpen = (r: Round, after = -1) => {
  for (let i = 1; i <= 7; i++) {
    const at = (after + i) % 7
    if (!r.answers[at].answer) return at
  }
  return 7
}
export function summarize(r: Round) {
  const picks: Art[] = [],
    others: Art[] = [],
    misses: number[] = []
  const dates = new Set<string>()
  let correct = 0
  r.answers.forEach((p, i) => {
    if (!p.answer || !p.date || !p.pick) return
    dates.add(p.date)
    const d = r.plan[i]
    picks.push(byId[p.pick])
    others.push(byId[d.pick[p.pick === d.pick[0] ? 1 : 0]])
    if (isCorrect(d, p)) correct++
    else misses.push(i)
  })
  return {
    picks,
    others,
    days: dates.size,
    dates: [...dates].sort(),
    correct,
    misses,
    done: picks.length,
  }
}
export function newRound(
  items: Art[],
  likes: string[],
  seen: string[],
  goal: Goal,
  seed: number,
): Round | undefined {
  const plan = buildCamp(items, likes, seen, goal, seed)
  if (plan.length !== 7) return
  return { plan, goal, seed, answers: plan.map(() => ({})), focus: 0 }
}
export function changeAnswer(r: Round, day: number, patch: Reply): Round {
  const old = r.answers[day]
  if (!old) return r
  if (old.answer && ('pick' in patch || 'answer' in patch || 'date' in patch)) return r
  const answers = r.answers.slice()
  answers[day] = { ...answers[day], ...patch }
  return { ...r, answers, focus: day }
}
export function submit(r: Round, day: number, id: string, now: number): Round {
  const lesson = r.plan[day],
    p = r.answers[day]
  if (!lesson || p.answer) return r
  if (!p.pick) return lesson.pick.includes(id) ? changeAnswer(r, day, { pick: id }) : r
  if (!lesson.quiz.includes(id) || !Number.isFinite(now)) return r
  const date = dateKey(now)
  return validDay(date) ? changeAnswer(r, day, { answer: id, date }) : r
}
export function missingDays(r: Round, items: Art[]) {
  const available = new Set(items.map((a) => a.id))
  return r.plan.flatMap((d, i) => (allIds(d).some((id) => !available.has(id)) ? [i] : []))
}
export function repair(r: Round, items: Art[], likes: string[], seen: string[]): Round | undefined {
  const affected = missingDays(r, items)
  if (!affected.length) return r
  const plan = fixCamp(r.plan, items, likes, seen, r.goal, r.seed)
  if (plan.length !== 7) return
  return {
    ...r,
    plan,
    answers: r.answers.map((a, i) => (affected.includes(i) ? {} : a)),
    focus: affected[0],
  }
}
// Replace only untouched days. Keep every choice, first answer and note the
// user has already made, even if the preference data has changed since then.
export function retune(
  r: Round,
  items: Art[],
  likes: string[],
  seen: string[],
  goal: Goal,
  one?: number,
): Round | undefined {
  const fixed = new Set(
    r.plan.flatMap((d, i) =>
      r.answers[i].pick || (one !== undefined && one !== i) ? allIds(d) : [],
    ),
  )
  const avoid = one === undefined ? [] : allIds(r.plan[one])
  const choices = items.filter((a) => !fixed.has(a.id) && !avoid.includes(a.id))
  const seed = (r.seed + 1) % 1000000
  const fresh = buildCamp(choices, likes, seen, goal, seed)
  if (fresh.length !== 7) return
  const plan = r.plan.map((d, i) =>
    r.answers[i].pick || (one !== undefined && one !== i) ? d : fresh[i],
  )
  return { ...r, plan, seed, goal }
}

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid camp record')
}
function obj(x: unknown, keys: string[]): Record<string, unknown> {
  check(
    x &&
      typeof x === 'object' &&
      !Array.isArray(x) &&
      Object.keys(x).every((k) => keys.includes(k)),
  )
  return x as Record<string, unknown>
}
function pair(x: unknown): [string, string] {
  check(
    Array.isArray(x) &&
      x.length === 2 &&
      x.every((id) => typeof id === 'string' && Object.hasOwn(byId, id)) &&
      x[0] !== x[1],
  )
  return [x[0], x[1]]
}
function readRound(x: unknown): Round {
  const { goal, plan, seed, focus, answers } = obj(x, ['goal', 'plan', 'seed', 'focus', 'answers'])
  check(typeof goal === 'string' && goals.includes(goal as Goal))
  check(typeof seed === 'number' && Number.isInteger(seed) && seed >= 0 && seed < 1000000)
  check(typeof focus === 'number' && Number.isInteger(focus) && focus >= 0 && focus <= 7)
  check(Array.isArray(plan) && plan.length === 7 && Array.isArray(answers) && answers.length === 7)
  const lessons: Lesson[] = plan.map((value, i) => {
    const { axis, high, pick, quiz } = obj(value, ['axis', 'high', 'pick', 'quiz'])
    check(
      typeof axis === 'number' &&
        axis === [1, 2, 0, 3, 4, 1, 2][i] &&
        typeof high === 'boolean' &&
        high === [true, false, true, true, true, false, true][i],
    )
    const d: Lesson = { pick: pair(pick), quiz: pair(quiz), axis, high }
    const scores = d.quiz.map((id) => Math.round(byId[id].v[axis] * 100))
    check(
      new Set(allIds(d)).size === 4 && answerIndex(d) >= 0 && Math.abs(scores[0] - scores[1]) >= 24,
    )
    return d
  })
  const records: Reply[] = answers.map((value, i) => {
    const { pick, answer, date, note, practice, reviewed } = obj(value, [
      'pick',
      'answer',
      'date',
      'note',
      'practice',
      'reviewed',
    ])
    const d = lessons[i],
      result: Reply = {}
    if (pick !== undefined) {
      check(typeof pick === 'string' && d.pick.includes(pick))
      result.pick = pick
    }
    if (answer !== undefined) {
      check(result.pick && typeof answer === 'string' && d.quiz.includes(answer) && validDay(date))
      result.answer = answer
      result.date = date
    } else
      check(
        date === undefined &&
          note === undefined &&
          practice === undefined &&
          reviewed === undefined,
      )
    if (note !== undefined) {
      check(
        typeof note === 'string' &&
          note.length <= noteLimit &&
          !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(note),
      )
      result.note = note
    }
    if (practice !== undefined) {
      check(typeof practice === 'boolean')
      result.practice = practice
    }
    if (reviewed !== undefined) {
      check(typeof reviewed === 'boolean' && !isCorrect(d, result))
      result.reviewed = reviewed
    }
    return result
  })
  const round = { goal: goal as Goal, seed, plan: lessons, answers: records, focus }
  check(focus !== 7 || countDone(round) === 7)
  return round
}
export function readJournal(s: string): Journal {
  check(s.length <= 350000)
  const { version, runs } = obj(JSON.parse(s), ['version', 'runs'])
  check(version === 1 && Array.isArray(runs) && runs.length <= maxRuns)
  const records = runs.map(readRound)
  check(records.slice(1).every((r) => countDone(r) === 7))
  return { version: 1, runs: records }
}
