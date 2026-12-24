import { readFileSync, writeFileSync } from 'node:fs'
import { cases } from '../lib/feedbackEval'
import { horizonBenchmark } from '../lib/horizonEval'

const path = 'docs/horizon-eval.json'
const report = horizonBenchmark()
const raw = JSON.stringify(report, null, 2) + '\n'
if (process.argv.includes('--check')) {
  if (readFileSync(path, 'utf8') !== raw)
    throw Error('Stale exploration simulation. Run npm run evaluate:horizon')
  console.log('Exploration simulation reproduced exactly')
} else {
  writeFileSync(path, raw)
  console.log('Wrote simulation to ' + path)
}
for (const name of cases) console.log(name, JSON.stringify(report.scenarios[name]))
