import release from './release.json'
export const tasks = [
  ['profile', '查看画像，判断它是否符合你的偏好', 'Check how well your profile fits'],
  ['recommend', '从推荐中找到想收藏的作品', 'Find a recommendation worth saving'],
  ['search', '按主题搜索，找到目标作品', 'Find a work by theme'],
  ['design', '创建一张灵感板，评价创作效率', 'Make a moodboard and rate efficiency'],
  ['navigate', '从全部工具找到社区挑战', 'Find Community challenges in All tools'],
] as const
export const times = ['under2', '2to5', 'over5', 'incomplete'] as const
export type Answer = { rating: number; duration: string }
export function trial(id: string, answers: Answer[], returning: boolean, consent: boolean) {
  if (
    consent !== true ||
    typeof id !== 'string' ||
    !Array.isArray(answers) ||
    !/^[a-f0-9]{32}$/.test(id) ||
    answers.length !== tasks.length ||
    typeof returning !== 'boolean'
  )
    throw Error('Incomplete trial')
  return {
    version: release.version,
    id,
    returning,
    tasks: tasks.map(([task], i) => {
      const { rating, duration } = answers[i]
      if (
        !Number.isInteger(rating) ||
        rating < 1 ||
        rating > 5 ||
        !times.some((t) => t === duration)
      )
        throw Error('Incomplete answer')
      return { task, rating, duration }
    }),
  }
}

// All five tasks, scales and time bands were identical in these builds.
// Review this list before changing the questionnaire, even for a patch release.
const compatible = new Set([
  '5.0.0-rc.1',
  '5.0.0-rc.2',
  '5.0.0-rc.3',
  '5.0.0-rc.4',
  release.version,
])
export const maxTrialBytes = 4096
type RecordRow = ReturnType<typeof trial>

function exact(value: unknown, keys: string[]) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  )
}

function validate(value: unknown): RecordRow {
  const r = value as RecordRow
  if (
    !exact(r, ['version', 'id', 'returning', 'tasks']) ||
    !compatible.has(r.version) ||
    !Array.isArray(r.tasks) ||
    r.tasks.length !== tasks.length ||
    !tasks.every(
      ([key], i) => exact(r.tasks[i], ['task', 'rating', 'duration']) && r.tasks[i].task === key,
    )
  )
    throw Error('Unexpected export format or version')
  // Canonical field order for comparisons, with the ORIGINAL source version.
  return { ...trial(r.id, r.tasks, r.returning, true), version: r.version }
}

function metrics(rows: RecordRow[], inputs: number) {
  const percent = (count: number) =>
    rows.length ? Number(((100 * count) / rows.length).toFixed(2)) : null
  return {
    samples: rows.length,
    duplicates: inputs - rows.length,
    reportedReturn: rows.filter((r) => r.returning).length,
    tasks: tasks.map(([task], i) => {
      const entries = rows.map((r) => r.tasks[i])
      const completed = entries.filter((a) => a.duration !== 'incomplete')
      const satisfied = completed.filter((a) => a.rating >= 4).length
      return {
        task,
        completed: completed.length,
        completionPercent: percent(completed.length),
        satisfied,
        satisfactionPercent: percent(satisfied),
        averageRating: rows.length
          ? Number((entries.reduce((sum, a) => sum + a.rating, 0) / rows.length).toFixed(2))
          : null,
        duration: Object.fromEntries(
          times.map((t) => [t, entries.filter((a) => a.duration === t).length]),
        ),
      }
    }),
  }
}

export class TrialConflict extends Error {}
export function summarize(records: unknown[]) {
  const groups = new Map<string, { rows: Map<string, RecordRow>; inputs: number }>()
  const seen = new Set<string>(),
    reused = new Set<string>()
  for (const record of records) {
    const r = validate(record)
    const group = groups.get(r.version) ?? { rows: new Map<string, RecordRow>(), inputs: 0 }
    const prior = group.rows.get(r.id)
    if (prior && JSON.stringify(prior) !== JSON.stringify(r))
      throw new TrialConflict('Conflicting exports with the same version and trial ID')
    if (!prior && seen.has(r.id)) reused.add(r.id)
    seen.add(r.id)
    group.rows.set(r.id, r)
    group.inputs++
    groups.set(r.version, group)
  }
  const versions = [...groups.keys()].sort()
  const all: RecordRow[] = []
  const byVersion = Object.fromEntries(
    versions.map((version) => {
      const group = groups.get(version)!
      const rows = [...group.rows.values()]
      for (const row of rows) all.push(row)
      return [version, metrics(rows, group.inputs)]
    }),
  )
  return {
    version: versions.length > 1 ? 'mixed' : (versions[0] ?? release.version),
    analyzerVersion: release.version,
    ...metrics(all, records.length),
    crossVersionIds: reused.size,
    byVersion,
  }
}
