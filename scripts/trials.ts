import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { summarize, maxTrialBytes } from '../lib/acceptance'
const folder = process.argv[2]
if (!folder) throw Error('Specify a private folder of consenting participants’ JSON exports')
const files = readdirSync(folder, { withFileTypes: true }).filter(
  (f) => f.isFile() && f.name.toLowerCase().endsWith('.json'),
)
if (!files.length) throw Error('No JSON exports found')
console.log(
  JSON.stringify(
    summarize(
      files.map((f) => {
        const path = join(folder, f.name)
        if (statSync(path).size > maxTrialBytes) throw Error('Invalid export size')
        try {
          return JSON.parse(readFileSync(path, 'utf8'))
        } catch {
          throw Error('Invalid JSON export')
        }
      }),
    ),
    null,
    2,
  ),
)
