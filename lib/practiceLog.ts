import type { Attempt } from './practice'

export type LogStatus = 'local' | 'conflict' | 'blocked'
export const practiceKey = 'tastedna.practice.v1'
export const logLimit = 200

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error('invalid')
}

function record(value: unknown, keys: string[]) {
  check(value && typeof value === 'object' && !Array.isArray(value))
  check(Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k)))
  return value as Record<string, unknown>
}

function integer(value: unknown, min: number, max: number) {
  check(typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max)
  return value
}

function vector(value: unknown) {
  check(Array.isArray(value) && value.length === 5)
  return Array.from(value, (x) => integer(x, 0, 100))
}

// Rebuild a closed schema even on writes. Only measurements can reach the backup.
function validate(input: unknown): Attempt[] {
  check(Array.isArray(input) && input.length <= logLimit)
  const seen = new Set<string>()
  const result = Array.from(input, (value) => {
    const row = record(value, ['day', 'level', 'at', 'before', 'after'])
    const day = integer(row.day, 0, 6)
    const level = integer(row.level, 1, 3)
    const at = integer(row.at, 0, Date.UTC(2200, 0, 1) - 1)
    const before = vector(row.before)
    const after = vector(row.after)
    const key = [day, ...before, ...after].join(',')
    if (seen.has(key)) throw new Error('duplicate')
    seen.add(key)
    return { day, level, at, before, after }
  })
  return result.sort((a, b) => b.at - a.at)
}

export function readPractice(raw: string): Attempt[] {
  check(typeof raw === 'string' && raw.length <= 128 * 1024)
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('invalid')
  }
  const data = record(parsed, ['version', 'attempts'])
  check(data.version === 1)
  return validate(data.attempts)
}

export function serializePractice(rows: Attempt[]): string {
  return JSON.stringify({ version: 1, attempts: validate(rows) })
}

export function appendPractice(rows: Attempt[], a: Attempt): Attempt[] {
  if (rows.length >= logLimit) throw new Error('full')
  return validate([a, ...rows])
}
