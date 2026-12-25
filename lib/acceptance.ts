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
    !consent ||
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
export function summarize(records: unknown[]) {
  const unique = new Map<string, ReturnType<typeof trial>>()
  for (const record of records) {
    const r = record as ReturnType<typeof trial>
    const safe = trial(r.id, r.tasks, r.returning, true)
    if (JSON.stringify(safe) !== JSON.stringify(record))
      throw Error('Unexpected export format or version')
    const prior = unique.get(r.id)
    if (prior && JSON.stringify(prior) !== JSON.stringify(safe))
      throw Error('Conflicting exports with the same trial ID')
    unique.set(r.id, safe)
  }
  const rows = [...unique.values()]
  return {
    version: release.version,
    samples: rows.length,
    duplicates: records.length - rows.length,
    reportedReturn: rows.filter((r) => r.returning).length,
    tasks: tasks.map(([task], i) => {
      const entries = rows.map((r) => r.tasks[i])
      return {
        task,
        completed: entries.filter((a) => a.duration !== 'incomplete').length,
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
