import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { summarize } from '../lib/acceptance'
const folder = process.argv[2]
if (!folder) throw Error('Specify a private folder of consenting participants’ JSON exports')
const files = readdirSync(folder, { withFileTypes: true }).filter(
  (f) => f.isFile() && f.name.endsWith('.json'),
)
if (!files.length) throw Error('No JSON exports found')
console.log(
  JSON.stringify(
    summarize(
      files.map((f) => {
        const path = join(folder, f.name)
        if (statSync(path).size > 4096) throw Error('Invalid export size')
        try {
          const record = JSON.parse(readFileSync(path, 'utf8'))
          if (typeof record?.id !== 'string') throw Error()
          return record
        } catch {
          throw Error('Invalid JSON export')
        }
      }),
    ),
    null,
    2,
  ),
)
