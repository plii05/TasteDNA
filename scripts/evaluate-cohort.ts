// Local, aggregate-only replay. Nothing here is imported by the web application.
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { replayAnswers, replayModels, type ReplayResult } from '../lib/answerReplay'
import type { Vote } from '../lib/engine'
import { rng } from '../lib/evalRanking'
import { byId } from '../lib/gallery'

const maxFiles = 256
const maxBytes = 64 * 1024
const prefix = 10
const seed = 7041
const draws = 5000
const baseline = 'hybrid'

function votesOnly(raw: unknown): Vote[] | null {
  if (
    !raw ||
    typeof raw !== 'object' ||
    !('votes' in raw) ||
    !Array.isArray(raw.votes) ||
    raw.votes.length !== 20
  )
    return null
  const votes: Vote[] = []
  for (const row of raw.votes) {
    if (
      !row ||
      typeof row.a !== 'string' ||
      typeof row.b !== 'string' ||
      row.a === row.b ||
      !Object.hasOwn(byId, row.a) ||
      !Object.hasOwn(byId, row.b) ||
      !['a', 'b', 'both', 'none', 'skip'].includes(row.choice)
    )
      return null
    votes.push({ a: row.a, b: row.b, choice: row.choice })
  }
  return votes
}

// Re-exporting after a change to the profile, filename or A/B orientation cannot
// turn the same test into another participant. Keep the temporal order intact.
function key(votes: Vote[]) {
  return JSON.stringify(
    votes.map(({ a, b, choice }) => [
      a < b ? a : b,
      a < b ? b : a,
      choice === 'a' ? a : choice === 'b' ? b : choice,
    ]),
  )
}

function mean(xs: number[]) {
  return xs.reduce((s, v) => s + v, 0) / xs.length
}

// Pair models before sampling. One draw samples participants, never questions.
export function pairedInterval(deltas: number[]): [number, number] | null {
  if (deltas.length < 2) return null
  const rand = rng(seed)
  const distribution = Array.from({ length: draws }, () => {
    let sum = 0
    for (let j = 0; j < deltas.length; j++) sum += deltas[Math.floor(rand() * deltas.length)]
    return sum / deltas.length
  }).sort((a, b) => a - b)
  return [distribution[Math.floor(draws * 0.025)], distribution[Math.ceil(draws * 0.975) - 1]]
}

export function evaluateCohort(records: unknown[]) {
  if (records.length > maxFiles) throw new Error('Too many input files')
  const counts = {
    files: records.length,
    invalid: 0,
    duplicates: 0,
    noTraining: 0,
    noPairs: 0,
    eligibleParticipants: 0,
  }
  const unique = new Map<string, Vote[]>()
  for (const raw of records) {
    const votes = votesOnly(raw)
    if (!votes) {
      counts.invalid++
      continue
    }
    const id = key(votes)
    if (unique.has(id)) counts.duplicates++
    else unique.set(id, votes)
  }
  const scores: ReplayResult['scores'][] = []
  const excluded = { training_overlap: 0, non_decisive: 0, repeated: 0 }
  // An invariant order makes seeded resampling independent of filenames.
  for (const id of Array.from(unique.keys()).sort()) {
    const replay = replayAnswers(unique.get(id)!, prefix)
    if (replay.status === 'no_training') {
      counts.noTraining++
      continue
    }
    for (const row of replay.excluded) excluded[row.reason]++
    if (replay.status === 'no_pairs') {
      counts.noPairs++
      continue
    }
    scores.push(replay.scores)
  }
  counts.eligibleParticipants = scores.length
  const total = scores.reduce((n, row) => n + row[baseline].total, 0)
  const models = replayModels.map((model) => {
    const hits = scores.reduce((n, row) => n + row[model].hits, 0)
    const accuracy = scores.map((row) => row[model].accuracy!)
    const deltas = accuracy.map((value, i) => value - scores[i][baseline].accuracy!)
    return {
      model,
      participants: scores.length,
      hits,
      total,
      macroAccuracy: scores.length ? mean(accuracy) : null,
      microAccuracy: total ? hits / total : null,
      macroDeltaVsHybrid: deltas.length ? mean(deltas) : null,
      paired95: model === baseline ? null : pairedInterval(deltas),
    }
  })
  return {
    format: 'TasteDNA/cohort',
    version: 1,
    status: scores.length ? 'ok' : 'no_eligible_data',
    protocol: {
      trainingRounds: prefix,
      holdoutRounds: 20 - prefix,
      baseline,
      unit: 'one_record_per_participant',
      bootstrap: { draws, seed, method: 'paired_percentile' },
    },
    counts,
    excluded,
    models,
  }
}

class InputError extends Error {}

export function evaluateDirectory(path: string) {
  const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)))
  const dir = realpathSync(path)
  const fromRoot = relative(root, dir)
  if (!isAbsolute(fromRoot) && fromRoot !== '..' && !fromRoot.startsWith('..' + sep))
    throw new InputError('请使用项目目录之外的独立数据目录。')
  const files = readdirSync(dir, { withFileTypes: true }).filter(
    (e) => e.isFile() && /\.json$/i.test(e.name),
  )
  if (files.length > maxFiles) throw new InputError('最多接收 256 份 JSON，请先核对输入目录。')
  return evaluateCohort(
    files.map((entry) => {
      const file = join(dir, entry.name)
      try {
        if (statSync(file).size > maxBytes) return null
        const raw = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
        return { votes: raw?.votes }
      } catch {
        return null
      }
    }),
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 3)
      throw new InputError('用法为 npm run --silent evaluate:cohort -- <项目外的独立数据目录>')
    const result = evaluateDirectory(process.argv[2])
    console.log(JSON.stringify(result, null, 2))
    if (!result.counts.eligibleParticipants) {
      console.error('暂无可评估的答题记录。请核对 JSON 格式、前 10 题的偏好与后 10 题的有效单选。')
      process.exitCode = 2
    }
  } catch (error) {
    // Never print filenames, parse excerpts, paths or raw values.
    console.error(
      error instanceof InputError ? error.message : '评测失败，请核对输入目录及本机读取权限。',
    )
    process.exitCode = 1
  }
}
