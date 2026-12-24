import { readFileSync, writeFileSync } from 'node:fs'
import { retrievalBenchmark } from '../lib/retrievalEval'

const report = retrievalBenchmark()
const raw = JSON.stringify(report, null, 2) + '\n'
const file = 'docs/retrieval-eval.json'
if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== raw)
    throw Error('Stale text retrieval check. Run npm run evaluate:retrieval')
  console.log('Text retrieval checks reproduced exactly')
} else {
  writeFileSync(file, raw)
  console.log('Saved ' + file)
}
console.log(JSON.stringify(report.summary))
