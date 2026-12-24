// The managed preview sends Vite-style flags. Normalize those for the Next CLI.
// An explicit --port already prevents Next from choosing a different port.
const args = process.argv.slice(2)
  .filter((arg) => arg !== '--strictPort')
  .map((arg) => (arg === '--host' ? '--hostname' : arg))
process.argv.splice(2, Infinity, 'dev', '--webpack', ...args)
await import('next/dist/bin/next')
