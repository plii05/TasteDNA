'use client'

import { useId, useState } from 'react'
import { Check, ChevronDown, RotateCcw, Settings2, X } from 'lucide-react'
import { axes, byId, desc, path, workTitle } from '../lib/gallery'
import type { Art } from '../lib/engine'
import { readTune, setAxis, tuneDifference, tunePresets, tuned, type Tune } from '../lib/tuning'
import './tuning.css'

type Props = {
  zh: boolean
  value: Tune
  onChange: (t: Tune) => void
  target: number[]
  base: Art[]
  items: Art[]
  picks: Art[]
  initialOpen?: boolean
}

export default function Tuning({
  zh,
  value,
  onChange,
  target,
  base,
  items,
  picks,
  initialOpen,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const active = tuned(value)
  const [open, expand] = useState(!!initialOpen || active)
  const [before, compare] = useState(false)
  const body = useId()
  const labels = axes(zh)
  const anchor = value.anchor ? byId[value.anchor] : undefined
  const changes = value.axes.filter((x) => x !== null).length
  const { n, fresh, moved } = tuneDifference(base, items)
  const preview = (active && before ? base : items).slice(0, n)
  const myPicks = Array.from(new Map(picks.map((a) => [a.id, a])).values()).slice(0, 6)
  const matchingPreset = tunePresets.find((p) => p.axes.every((x, i) => x === value.axes[i]))
  const status =
    n === 0
      ? t('当前没有候选作品', 'No works in this selection')
      : fresh
        ? t(`前 ${n} 张中换入 ${fresh} 张`, `${fresh} new in the top ${n}`)
        : moved
          ? t(`前 ${n} 张有 ${moved} 张换了位置`, `${moved} moved in the top ${n}`)
          : t(`前 ${n} 张顺序不变`, `Top ${n} unchanged`)
  function apply(next: Tune) {
    compare(false)
    onChange(next)
  }
  function reference(art: Art, slot: number) {
    const selected = anchor?.id === art.id
    return (
      <button
        type="button"
        key={slot}
        className="tune-image"
        aria-label={
          (selected ? t('移除参照', 'Remove reference') : t('多看类似作品', 'More like this')) +
          ' · ' +
          desc(art, zh)
        }
        aria-pressed={selected}
        title={workTitle(art, zh)}
        onClick={() => apply({ ...value, anchor: selected ? '' : art.id })}
      >
        <img src={path(art)} alt="" />
        {selected && <Check aria-hidden />}
      </button>
    )
  }
  return (
    <section className="tune" aria-label={t('微调推荐', 'Fine-tune picks')}>
      <div className="tune-head">
        <button
          type="button"
          className="tune-toggle"
          aria-expanded={open}
          aria-controls={body}
          onClick={() => expand(!open)}
        >
          <Settings2 aria-hidden />
          <strong>{t('微调推荐', 'Fine-tune picks')}</strong>
          {!open && (
            <span>
              {active
                ? status
                : t(
                    '调整八项偏好，或挑一张图找相似作品',
                    'Adjust eight traits or pick a visual reference',
                  )}
            </span>
          )}
          <ChevronDown aria-hidden />
        </button>
        {active && (
          <button type="button" className="textBtn" onClick={() => apply(readTune(null))}>
            <RotateCcw aria-hidden />
            {t('恢复原排序', 'Reset order')}
          </button>
        )}
      </div>
      <div id={body} hidden={!open}>
        {open && (
          <div className="tune-body">
            <div className="tune-controls">
              <div className="tune-presets" role="group" aria-label={t('试一种氛围', 'Try a mood')}>
                {tunePresets.map((p) => (
                  <button
                    key={p.en}
                    type="button"
                    aria-pressed={matchingPreset === p}
                    onClick={() =>
                      apply({
                        ...value,
                        axes: matchingPreset === p ? readTune(null).axes : [...p.axes],
                      })
                    }
                  >
                    {zh ? p.zh : p.en}
                  </button>
                ))}
              </div>
              <div className="tune-axes">
                {labels.map(([low, high], i) => {
                  const origin = Math.round(target[i] * 100)
                  const x = value.axes[i] ?? origin
                  const changed = value.axes[i] !== null
                  const name = low + ' · ' + high
                  const text = x === 50 ? t('居中', 'Middle') : x > 50 ? high : low
                  return (
                    <div key={i} className="tune-axis" data-changed={changed}>
                      <div>
                        <span>{low}</span>
                        {changed && (
                          <button
                            type="button"
                            aria-label={t('还原', 'Reset') + ' ' + name}
                            onClick={() => apply(setAxis(value, target, i, null))}
                          >
                            {x}
                            <X aria-hidden />
                          </button>
                        )}
                        <span>{high}</span>
                      </div>
                      <div className="tune-track">
                        <span aria-hidden style={{ left: origin + '%' }} />
                        <input
                          type="range"
                          value={x}
                          min="0"
                          max="100"
                          aria-label={name}
                          aria-valuetext={`${text} · ${x}/100 · ${t('原值', 'Original')} ${origin}`}
                          onChange={(e) =>
                            apply(setAxis(value, target, i, e.currentTarget.valueAsNumber))
                          }
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
              <p>
                {t(
                  '短线标出原值。微调只改变推荐顺序，不会修改你的审美画像。',
                  'Ticks mark your starting values. Tuning changes the order only. Your profile stays intact.',
                )}
              </p>
            </div>
            <div className="tune-preview">
              <div className="tune-caption">
                <strong aria-live="polite">
                  {active || !n ? status : t('当前推荐', 'Current picks')}
                </strong>
                {active && n > 0 && (
                  <div
                    className="tune-compare"
                    role="group"
                    aria-label={t('查看前后变化', 'Compare picks')}
                  >
                    <button type="button" aria-pressed={before} onClick={() => compare(true)}>
                      {t('原排序', 'Before')}
                    </button>
                    <button type="button" aria-pressed={!before} onClick={() => compare(false)}>
                      {t('微调后', 'After')}
                    </button>
                  </div>
                )}
              </div>
              {preview.length > 0 && (
                <div
                  className="tune-strip"
                  role="group"
                  aria-label={
                    active && before ? t('原排序', 'Before') : t('当前推荐', 'Current picks')
                  }
                >
                  {preview.map(reference)}
                </div>
              )}
              {myPicks.length > 0 && (
                <div className="tune-picks">
                  <span>{t('你喜欢的', 'Your picks')}</span>
                  <div className="tune-strip" role="group" aria-label={t('你喜欢的', 'Your picks')}>
                    {myPicks.map(reference)}
                  </div>
                </div>
              )}
              {anchor && (
                <button
                  type="button"
                  className="tune-anchor"
                  aria-live="polite"
                  onClick={() => apply({ ...value, anchor: '' })}
                  aria-label={t('移除参照', 'Remove reference') + ' · ' + desc(anchor, zh)}
                >
                  <img src={path(anchor)} alt="" />
                  <span>
                    {t('参照', 'Reference')} · {workTitle(anchor, zh)}
                  </span>
                  <X aria-hidden />
                </button>
              )}
              {(anchor || n > 0 || myPicks.length > 0) && (
                <p>
                  {anchor
                    ? t(
                        '优先推荐意象相近的作品。如果参照图在推荐列表里，它会移到末尾。',
                        'Similar subjects get a boost. The reference itself comes last if included.',
                      )
                    : t(
                        '点一张图，让意象相近的作品排得更靠前。',
                        'Pick a reference above to favor similar subjects.',
                      )}
                </p>
              )}
              {changes > 0 && (
                <p>
                  {t(
                    '某项偏好调整得越多，对排序的影响就越大。',
                    'Larger changes carry more weight in the ranking.',
                  )}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
