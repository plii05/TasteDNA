import samples from '../docs/advisor-cases.json'
import { advise, searchFrame, startFrame } from '../lib/advisorSearch'
import { all } from '../lib/gallery'
import type { VisualResults } from '../lib/visualFusion'
import { visualIntent } from '../lib/visualIntent'

type Step = {
  message: string
  expect?: string[]
  exclude?: string[]
  axis?: number
  sign?: number
  keep?: string
  index?: number
  reject?: boolean
}

const depth = 5
const top = (r: VisualResults) => r.works.slice(0, depth).map((a) => a.id)
function mean(r: VisualResults, axis: number) {
  const head = r.works.slice(0, depth)
  return head.length
    ? Number((head.reduce((s, a) => s + a.v[axis], 0) / head.length).toFixed(6))
    : null
}

function replay({ id, query, steps, zh }: (typeof samples)[number]) {
  const ctx = { zh, hidden: [], muted: [], positive: [], target: [] }
  let frame = startFrame(query)
  let results = searchFrame(frame, ctx)
  const initial = { candidates: results.candidates, top: top(results) }
  const turns = steps.map((step: Step) => {
    const previous = results
    const prior = frame
    const oldSource = prior.source?.example?.id
    const oldAxes = prior.axes.slice()
    const reply = advise(prior, step.message, previous, zh)
    frame = reply.frame
    results = searchFrame(frame, ctx)
    const errors: string[] = []
    const before = top(previous),
      after = top(results)
    const reference = results.source?.example?.id
    if (step.reject) {
      if (
        !reply.issue ||
        frame !== prior ||
        previous.candidates !== results.candidates ||
        previous.works.some((w, i) => w.id !== results.works[i]?.id)
      )
        errors.push('Expected a rejection with no change')
    } else {
      if (reply.issue) errors.push('Unexpected rejection: ' + reply.issue)
      for (const key of step.expect ?? [])
        if (!results.chips.some((c) => c.id === key && !c.negative)) errors.push('Missing ' + key)
      if (
        step.axis !== undefined &&
        Math.sign(frame.axes[step.axis] - oldAxes[step.axis]) !== step.sign
      )
        errors.push('No requested shift on axis ' + step.axis)
      if (step.keep && results.mode !== step.keep) errors.push('Wrong reference focus')
    }
    // Without a numbered request, keep the existing reference or use the
    // previous top result for a first request to preserve layout or palette.
    const expectedRef = step.reject
      ? oldSource
      : step.index !== undefined
        ? previous.works[step.index - 1]?.id
        : (oldSource ?? (step.keep ? before[0] : undefined))
    if (
      reference !== expectedRef ||
      frame.source?.example?.id !== expectedRef ||
      (!step.reject && (step.keep || step.index) && !reference) ||
      (reference && (results.evidence.has(reference) || results.weights.image <= 0))
    )
      errors.push('Incorrect reference or self-match')
    const priorExclusions = previous.chips.filter((c) => c.negative).map((c) => c.id)
    for (const key of new Set([...priorExclusions, ...(step.exclude ?? [])]))
      if (!results.chips.some((c) => c.id === key && c.negative))
        errors.push('Lost exclusion ' + key)
    const pool = visualIntent({ ...ctx, query: frame.query }).items.filter(
      (a) => a.id !== reference,
    )
    if (
      !results.candidates ||
      pool.length !== results.candidates ||
      results.evidence.size !== pool.length ||
      pool.some((a) => !results.evidence.has(a.id)) ||
      results.works.length !== Math.min(24, pool.length) ||
      results.works.some((a, i) => results.evidence.get(a.id)?.place !== i + 1)
    )
      errors.push('Empty, missing or ineligible candidates or inconsistent positions')

    // A correctly applied control can still leave the top five unchanged.
    // Report measured movement independently of the parser and state checks.
    const { axis, sign } = step
    let movement
    if (axis !== undefined && sign !== undefined) {
      const from = mean(previous, axis),
        to = mean(results, axis)
      const direction =
        from === null || to === null
          ? 'unavailable'
          : from === to
            ? 'unchanged'
            : (to - from) * sign > 0
              ? 'requested'
              : 'opposite'
      movement = { axis, sign, from, to, direction }
    }
    return {
      message: step.message,
      expectedRejection: !!step.reject,
      issue: reply.issue ?? null,
      passed: !errors.length,
      errors,
      query: frame.query,
      candidates: results.candidates,
      top: after,
      entered: after.filter((k) => !before.includes(k)),
      left: before.filter((k) => !after.includes(k)),
      reference: reference ?? null,
      focus: reference ? results.mode : null,
      movement,
    }
  })
  return { id, language: zh ? 'zh' : 'en', query, initial, turns }
}

export function advisorReplay() {
  const cases = samples.map(replay)
  const turns = cases.flatMap((c) => c.turns)
  const controls = turns.filter((t) => !t.expectedRejection)
  const rejections = turns.filter((t) => t.expectedRejection)
  const moves = turns.flatMap((t) => (t.movement ? [t.movement] : []))
  const count = (items: typeof turns) => {
    const passed = items.filter((t) => t.passed).length
    return { total: items.length, passed, rate: passed / items.length }
  }
  return {
    format: 'TasteDNA/advisor-replay',
    version: '3.4.0',
    design: {
      gallery: all.length,
      depth,
      method:
        'Fixed bilingual conversations replayed without a profile. Check requested controls, retained filters, references, candidate eligibility and safe rejection.',
      movement:
        'Mean of up to five leading works, rounded to six decimals. Axes 0, 1, 2, 3 and 7 measure saturation, warmth, brightness, complexity and energy. Positive sign requests an increase. Compare each turn with the immediately preceding result.',
      scope:
        'Selected local regression cases. No judgments of visual quality or user satisfaction.',
    },
    summary: {
      dialogues: cases.length,
      turns: count(turns),
      refinements: count(controls),
      rejections: count(rejections),
      direction: {
        total: moves.length,
        requested: moves.filter((m) => m.direction === 'requested').length,
        unchanged: moves.filter((m) => m.direction === 'unchanged').length,
        opposite: moves.filter((m) => m.direction === 'opposite').length,
        unavailable: moves.filter((m) => m.direction === 'unavailable').length,
      },
    },
    cases,
  }
}

if (process.argv[1]?.endsWith('evaluate-advisor.ts'))
  console.log(JSON.stringify(advisorReplay(), null, 2))
