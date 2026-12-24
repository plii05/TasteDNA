import { readFileSync, writeFileSync } from 'node:fs'
import { rankV3 } from '../lib/rankV3'
import { benchmarkV3, scenarios } from '../lib/evalV3'

const output = 'docs/rank-v3.json'
const report = benchmarkV3(rankV3)
const raw = JSON.stringify(report) + '\n'
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== raw)
    throw Error('Stale ranking report. Run node --import tsx scripts/evaluate-v3.ts')
  console.log('Ranking v3 simulation reproduced exactly')
} else {
  writeFileSync(output, raw)
  console.log('Saved simulated rankings to ' + output)
}
for (const name of scenarios) {
  const { classic, fusion, ndcgChange, counts } = report.scenarios[name]
  console.log(name, JSON.stringify({ classic, fusion, ndcgChange, counts }))
}
