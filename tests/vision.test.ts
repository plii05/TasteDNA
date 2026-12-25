import assert from 'node:assert/strict'
import test from 'node:test'
import { makeVisionSubmission, validateVision } from '../lib/vision'

const jpg = 'data:image/jpeg;base64,AAAA'
test('vision submission is strictly opt-in and contains only the approved fields', () => {
  assert.throws(() => makeVisionSubmission([jpg], 'design', true, '', null, false, false, 'openai'))
  assert.throws(() =>
    makeVisionSubmission(['https://example.com'], 'design', true, '', null, true, false, 'openai'),
  )
  assert.throws(() =>
    makeVisionSubmission(Array(5).fill(jpg), 'design', true, '', null, true, false, 'openai'),
  )
  assert.throws(() => makeVisionSubmission([jpg], 'design', true, '', [0.5], true, false, 'openai'))
  const result = makeVisionSubmission([jpg], 'design', true, ' test ', null, true, false, 'openai')
  assert.deepEqual(result, {
    images: [jpg],
    provider: 'openai',
    language: 'zh',
    goal: 'design',
    question: 'test',
    preference: null,
    consent: true,
    cache: false,
  })
  const prefs = makeVisionSubmission(
    [jpg],
    'photo',
    false,
    '',
    Array(8).fill(0.54321),
    true,
    true,
    'anthropic',
  )
  assert.deepEqual(prefs.preference, Array(8).fill(0.543))
})

const row = {
  number: 1,
  composition: 'Balance',
  color: 'Warm',
  lighting: 'Soft',
  material: 'Unclear',
  mood: 'Calm',
  style: 'Minimal',
  tags: ['warm'],
  strengths: 'Clear',
  suggestions: 'Crop',
  preference: '',
}
const report = {
  schema: 'vision-1',
  provider: 'openai',
  model: 'test',
  cached: false,
  report: { images: [row], comparison: '' },
  usage: { input_tokens: 2, output_tokens: 3, estimated_usd: null },
  daily: {
    calls: 1,
    failed: 0,
    cache_hits: 0,
    input_tokens: 2,
    output_tokens: 3,
    estimated_usd: 0,
    unknown_cost_calls: 1,
  },
}
test('vision report validation rejects stale providers, incomplete rows, mismatched counts and invalid usage', () => {
  assert.equal(validateVision(report, 1, 'openai', false).report.images[0].color, 'Warm')
  assert.throws(() => validateVision(report, 1, 'anthropic', false))
  assert.throws(() => validateVision(report, 2, 'openai', false))
  assert.throws(() => validateVision(report, 1, 'openai', true))
  assert.throws(() =>
    validateVision({ ...report, usage: { ...report.usage, input_tokens: -3 } }, 1, 'openai', false),
  )
  assert.throws(() =>
    validateVision(
      { ...report, report: { images: [{ ...row, tags: [] }], comparison: '' } },
      1,
      'openai',
      false,
    ),
  )
})
