'use client'
import { useState } from 'react'
import { Images, SlidersHorizontal } from 'lucide-react'
import type { Art } from '../lib/engine'
import { axes, path, stylePrototypes, workTitle } from '../lib/gallery'
import { metricNames } from '../lib/tasteReport'
import { closestStyles, distinguishingTrait, personaEvidence, traitContrast } from '../lib/persona'
import './persona.css'

type Props = {
  zh: boolean
  target: number[]
  positive: Art[]
  open: (a: Art, list: Art[]) => void
  poster: () => void
  tune: () => void
}

const spokes = Array.from({ length: 8 }, (_, i) => i)
const pt = (n: number) => Math.round(100 * n)
function point(i: number, value: number) {
  const angle = (Math.PI / 4) * i
  return {
    x: 160 + 104 * value * Math.sin(angle),
    y: 160 - 104 * value * Math.cos(angle),
  }
}
const outline = (coordinates: number[]) =>
  coordinates
    .map((v, i) => {
      const { x, y } = point(i, v)
      return x.toFixed(2) + ',' + y.toFixed(2)
    })
    .join(' ')

export default function Persona({ zh, target, positive, open, poster, tune }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [selection, choose] = useState(0)
  const [focus, inspect] = useState<number | null>(null)
  const styles = closestStyles(target, zh)
  const current = styles[selection]
  const axis = focus ?? distinguishingTrait(target, styles[0].v, styles[selection || 1].v)
  const { count, examples } = personaEvidence(positive, axis)
  const labels = axes(zh)
  const names = metricNames(zh)
  const me = t('你的偏好', 'Your taste')
  const value = pt(target[axis])
  const reference = pt(current.v[axis])
  const neutral = target.every((x) => pt(Math.abs(x - 0.5)) < 5)
  const close = Math.sqrt(styles[1].error / 8) - Math.sqrt(styles[0].error / 8) < 0.02
  const note =
    count < 5
      ? t(
          '目前选图较少，结果会随你的选择更新。',
          'This first impression can change as you pick more works.',
        )
      : neutral
        ? t(
            '八项偏好都接近中间值，可以多看几种风格。',
            'All eight preferences are close to the middle. Try a few styles.',
          )
        : close
          ? t(
              '前两种风格很接近，切换看看它们的区别。',
              'The first two styles are close. Switch between them to compare.',
            )
          : t(
              '切换风格，看看哪些细节最像你的选图。',
              'Switch styles to see which details fit your picks.',
            )
  return (
    <section className="persona" aria-label={t('审美人格对照', 'Taste archetypes')}>
      <div className="persona-heading">
        <h2>{t('审美人格对照', 'Taste archetypes')}</h2>
        <p>
          {t(
            '从 ' + stylePrototypes.length + ' 种视觉风格中，按八项偏好选出最接近的三种。',
            'These three styles are the closest of ' +
              stylePrototypes.length +
              ' across eight visual traits.',
          )}{' '}
          {note}
        </p>
      </div>
      <div className="persona-compare">
        <div className="persona-choices">
          <div
            role="group"
            aria-label={t('切换对照风格', 'Compare a style')}
            className="persona-buttons"
          >
            {styles.map((s, i) => (
              <button
                type="button"
                key={s.name}
                aria-pressed={selection === i}
                onClick={() => choose(i)}
              >
                {s.title}
              </button>
            ))}
          </div>
          <p className="persona-scene" aria-live="polite">
            {current.subtitle}
          </p>
        </div>
        <div className="persona-diagram">
          <div
            className="persona-radar"
            role="group"
            aria-label={t('选一项查看作品', 'Choose a trait to see your picks')}
          >
            <svg aria-hidden="true" viewBox="0 0 320 320">
              {[0.25, 0.5, 0.75, 1].map((r) => (
                <polygon className="persona-ring" points={outline(spokes.map(() => r))} key={r} />
              ))}
              {spokes.map((i) => {
                const { x, y } = point(i, 1)
                return (
                  <line
                    key={i}
                    x1={160}
                    y1={160}
                    x2={x}
                    y2={y}
                    className={axis === i ? 'persona-current' : 'persona-ring'}
                  />
                )
              })}
              <polygon className="persona-template" points={outline(current.v)} />
              <polygon className="persona-profile" points={outline(target)} />
              {target.map((v, i) => {
                const { x, y } = point(i, v)
                return (
                  <circle key={i} cx={x} cy={y} r={i === axis ? 5 : 2.5} className="persona-dot" />
                )
              })}
              <circle
                cx={point(axis, current.v[axis]).x}
                cy={point(axis, current.v[axis]).y}
                r={6.5}
                className="persona-reference"
              />
            </svg>
            {labels.map(([low, high], i) => (
              <button
                key={i}
                type="button"
                aria-pressed={axis === i}
                onClick={() => inspect(i)}
                aria-label={
                  high +
                  ' · ' +
                  low +
                  ' – ' +
                  high +
                  ' · ' +
                  me +
                  ' ' +
                  pt(target[i]) +
                  ' · ' +
                  current.title +
                  ' ' +
                  pt(current.v[i])
                }
              >
                <span>{high}</span>
              </button>
            ))}
          </div>
          <div className="persona-key">
            <span>{me}</span>
            <span>{current.title}</span>
          </div>
          <p>
            {t(
              '越靠外越偏向该词，点选词语查看选图。',
              'Values rise toward each label. Pick a label to see examples.',
            )}
          </p>
        </div>
        <div className="persona-trait">
          <div aria-live="polite" aria-atomic="true">
            <div className="persona-line">
              <h3>{names[axis]}</h3>
              <span>
                {labels[axis][0]} 0 · {labels[axis][1]} 100
              </span>
            </div>
            <div className="persona-key">
              <span>
                {me} <b>{value}</b>
              </span>
              <span>
                {current.title} <b>{reference}</b>
              </span>
            </div>
            <p>
              {traitContrast(axis, value, reference, current.title, zh)}
              {examples.length === 2 &&
                ' ' +
                  t(
                    '下方是你选的 ' + count + ' 件作品中，这一项差别最大的两件。',
                    'Of your ' +
                      count +
                      ' visible picks, these two are furthest apart on this trait.',
                  )}
            </p>
          </div>
          {!!count && (
            <div className="persona-examples">
              {examples.map((a) => (
                <button
                  type="button"
                  key={a.id}
                  onClick={() => open(a, examples)}
                  aria-label={workTitle(a, zh) + ' · ' + names[axis] + ' ' + pt(a.v[axis])}
                >
                  <img loading="lazy" src={path(a)} alt="" />
                  <span>
                    <span>{workTitle(a, zh)}</span>
                    <b>{pt(a.v[axis])}</b>
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="persona-actions">
            <button className="primary" onClick={poster} type="button">
              <Images />
              {t('制作主风格海报', 'Main style poster')}
            </button>
            <button className="textBtn" onClick={tune} type="button">
              <SlidersHorizontal />
              {t('微调推荐', 'Fine-tune picks')}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
