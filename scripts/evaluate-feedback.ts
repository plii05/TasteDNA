import { readFileSync, writeFileSync } from 'node:fs'
import { cases, feedbackBenchmark } from '../lib/feedbackEval'
const output = 'docs/feedback-eval.json'
const report = feedbackBenchmark()
const raw = JSON.stringify(report, null, 2) + '\n'
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== raw)
    throw Error('Stale feedback simulation. Run npm run evaluate:feedback')
  console.log('Feedback simulation reproduced exactly')
} else {
  writeFileSync(output, raw)
  console.log('Wrote simulation to ' + output)
}
for (const name of cases) console.log(name, JSON.stringify(report.scenarios[name]))
