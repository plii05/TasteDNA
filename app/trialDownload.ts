import { trial, type Answer } from '../lib/acceptance'

// Shared only for this page's lifetime, including the two entry points.
let pageId = ''
export function downloadJSON(name: string, data: unknown) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export function exportTrial(answers: Answer[], returning: boolean, consent: boolean) {
  if (!pageId)
    pageId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('')
  const result = trial(pageId, answers, returning, consent)
  downloadJSON('TasteDNA-trial-' + result.version + '-' + pageId.slice(0, 8) + '.json', result)
}
