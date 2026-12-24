// Run from project root: node --import tsx scripts/advisor-model.ts [--check]
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import index from '../lib/reference-index.json'
import { all, proto, vectors } from '../lib/gallery'
import { stylePairs, styleSignal, visionFeatures } from '../lib/advisorModel'

const records = all.map(({ id, credit }) => {
  const visual = index[id as keyof typeof index]
  const x = visionFeatures(visual)
  const y = stylePairs.map(([a, b]) =>
    vectors[id].reduce((sum, val, j) => sum + val * (proto[a][j] - proto[b][j]), 0),
  )
  return { credit, visual, x, y }
})
type Row = (typeof records)[number]
const dot = (x: number[], y: number[]) => x.reduce((sum, n, j) => sum + n * y[j], 0)
function standardize(data: number[][]) {
  const count = data.length
  const center = data[0].map((_, j) => data.reduce((s, x) => s + x[j], 0) / count)
  const spread = center.map(
    (mu, j) => Math.sqrt(data.reduce((s, x) => s + (x[j] - mu) ** 2, 0) / count) || 1,
  )
  return { center, spread, z: data.map((x) => x.map((n, i) => (n - center[i]) / spread[i])) }
}
function train(data: Row[]) {
  const { center, spread, z } = standardize(data.map((r) => r.x))
  const y = standardize(data.map((r) => r.y))
  const cols = center.map((_, i) => z.map((row) => row[i]))
  const gram = cols.map((a, i) => cols.map((b, j) => dot(a, b) + (i === j ? 32 : 0)))
  // Ridge with a fixed positive penalty. Cholesky factorization of X'X + 32I.
  const l = gram.map((row) => row.map(() => 0))
  for (let i = 0; i < l.length; i++)
    for (let j = 0; j <= i; j++) {
      const residual = gram[i][j] - dot(l[i], l[j])
      l[i][j] = i === j ? Math.sqrt(residual) : residual / l[j][j]
    }
  const rows = stylePairs.map((_, k) => {
    const target = y.z.map((row) => row[k])
    const coef = cols.map(() => 0)
    for (let j = 0; j < l.length; j++) coef[j] = (dot(cols[j], target) - dot(l[j], coef)) / l[j][j]
    for (let j = l.length - 1; j >= 0; j--) {
      for (let i = j + 1; i < l.length; i++) coef[j] -= l[i][j] * coef[i]
      coef[j] /= l[j][j]
    }
    return coef
  })
  const round = (n: number) => Number(n.toFixed(9))
  const fit = {
    size: data.length,
    center: center.map(round),
    spread: spread.map(round),
    rows: rows.map((x) => x.map(round)),
  }
  const majority = y.center.map((mu, j) =>
    data.filter((r) => r.y[j] > mu).length > data.length / 2 ? 0 : 1,
  )
  return { fit, mean: y.center, majority }
}

// Keep all entries credited to the same artist or credit string together.
// Ties use catalogue order, then fold number. Fit all normalizers inside each fold.
const grouped = new Map<string, Row[]>()
for (const row of records) {
  if (!grouped.has(row.credit)) grouped.set(row.credit, [])
  grouped.get(row.credit)!.push(row)
}
const folds: Row[][][] = Array.from({ length: 5 }, () => [])
const sizes = folds.map(() => 0)
for (const group of Array.from(grouped.values()).sort((a, b) => b.length - a.length)) {
  const smallest = sizes.indexOf(Math.min(...sizes))
  folds[smallest].push(group)
  sizes[smallest] += group.length
}
const results = stylePairs.map(() => ({ n: 0, agreement: 0, base: 0 }))
for (const fold of folds) {
  const { fit, mean, majority } = train(folds.filter((g) => g !== fold).flat(2))
  for (const row of fold.flat()) {
    const estimate = styleSignal(row.visual, fit)
    if (!estimate) continue
    const { axis, side } = estimate
    const truth = row.y[axis] > mean[axis] ? 0 : 1
    const result = results[axis]
    result.n++
    if (truth === side) result.agreement++
    if (truth === majority[axis]) result.base++
  }
}
console.log({ works: records.length, credits: grouped.size, sizes })
console.table(results.map((r, i) => ({ axis: stylePairs[i].join('/'), ...r })))
const total = results.reduce((a, b) => ({
  n: a.n + b.n,
  agreement: a.agreement + b.agreement,
  base: a.base + b.base,
}))
console.log('All retained estimates', total)
const file = 'lib/advisorWeights.json'
const payload = JSON.stringify(train(records).fit) + '\n'
if (process.argv.includes('--check')) assert.equal(readFileSync(file, 'utf8'), payload)
else writeFileSync(file, payload)
