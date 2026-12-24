'use client'
import { useState, type CSSProperties } from 'react'
import { BookOpen, Blend, RefreshCw, ImagePlus, Search, Fingerprint, Undo2 } from 'lucide-react'
import type { Art } from '../lib/engine'
import type { AppState } from '../lib/archive'
import type { Tools } from './ui'
import { axes, category, desc, details, path, workTitle } from '../lib/gallery'
import { metricNames } from '../lib/tasteReport'
import { points } from '../lib/evidence'
import { lensSources, lensReport, lensPair, tryLensSwap, lensBook } from '../lib/styleLens'
import './styleLens.css'

type Props = {
  tools: Tools
  state: AppState
  positive: Art[]
  target: number[]
  focus: Art[]
  pair: (art: Art) => void
  book: (ids: string[], title: string) => void
  find: () => void
  start: () => void
}
const headings = [
  ['色彩更柔和', '色彩更浓郁', 'More muted colors', 'Richer colors'],
  ['色调更冷', '色调更暖', 'Cooler tones', 'Warmer tones'],
  ['画面更暗', '画面更明亮', 'Darker images', 'Brighter images'],
  ['留白更多', '细节更繁复', 'More open space', 'More intricate detail'],
  ['构图更自由', '构图更对称', 'Freer compositions', 'More symmetry'],
  ['风格更复古', '风格更现代', 'A more vintage feel', 'A more modern feel'],
  ['材质更偏自然', '材质更偏工业', 'More organic textures', 'More industrial textures'],
  ['氛围更宁静', '画面更有活力', 'A quieter mood', 'More energy'],
]
const signed = (v: number) => (v === 0 ? '0' : v > 0 ? '+' + v : '−' + Math.abs(v))

export default function StyleLens(props: Props) {
  const { tools, positive, focus, state, find, start } = props
  const z = tools.zh,
    t = (a: string, b: string) => (z ? a : b)
  const { picks, selection, pool, examples } = lensSources(
    positive,
    focus,
    state.hidden,
    state.muted ?? [],
  )
  const [pref, choose] = useState(false)
  const [rotation, rotate] = useState(0)
  const sample = examples.length
    ? examples[
        (Math.max(
          0,
          examples.findIndex((x) => x.entry.slug === 'noir'),
        ) +
          rotation) %
          examples.length
      ]
    : undefined
  const personal = !!picks.length && (pref || !selection.length)
  const works = sample?.works ?? (personal ? picks : selection)
  const total = (n: number) => t(n + ' 件', n + (n === 1 ? ' work' : ' works'))
  return (
    <section className="lens" aria-label={t('选图诊断', 'Selection analysis')}>
      <div className="lens-sources">
        {sample ? (
          <div className="lens-source">
            <strong>{t('示例 · ' + sample.entry.zh, 'Example · ' + sample.entry.en)}</strong>
            {examples.length > 1 && (
              <button className="textBtn" onClick={() => rotate(rotation + 1)}>
                <RefreshCw />
                {t('换示例', 'Another example')}
              </button>
            )}
          </div>
        ) : !selection.length || !picks.length ? (
          <div className="lens-source">
            {!!works.length && (
              <strong>
                {personal ? t('我的偏好', 'My picks') : t('本次选图', 'Selection')} ·{' '}
                {total(works.length)}
              </strong>
            )}
          </div>
        ) : (
          <div className="lens-source">
            {!!selection.length && (
              <button className="lens-kind" aria-pressed={!personal} onClick={() => choose(false)}>
                {t('本次选图', 'Selection')} · {total(selection.length)}
              </button>
            )}
            {!!picks.length && (
              <button className="lens-kind" aria-pressed={personal} onClick={() => choose(true)}>
                {t('我的偏好', 'My picks')} · {total(picks.length)}
              </button>
            )}
          </div>
        )}
        <div className="lens-source">
          <button className="textBtn" onClick={find}>
            <Search />
            {t('去找图', 'Find images')}
          </button>
          {!picks.length && (
            <button className="textBtn" onClick={start}>
              <Fingerprint />
              {t('开始审美测试', 'Take the test')}
            </button>
          )}
        </div>
      </div>
      {works.length ? (
        <Study
          {...props}
          key={JSON.stringify([personal, works.map((a) => a.id), state.hidden, state.muted])}
          works={works}
          pool={pool}
          picks={picks}
          source={sample ? 'example' : personal ? 'profile' : 'focus'}
        />
      ) : (
        <p>
          {t(
            '可见作品不足，请先选图或完成测试。',
            'No set is available. Select a work or take the test.',
          )}
        </p>
      )}
    </section>
  )
}

type StudyProps = Props & {
  works: Art[]
  pool: Art[]
  picks: Art[]
  source: 'example' | 'profile' | 'focus'
}
function Study({ tools, works, pool, picks, source, book, pair }: StudyProps) {
  const z = tools.zh,
    t = (a: string, b: string) => (z ? a : b)
  const [selected, changeAxis] = useState<number | null>(null)
  const [chosen, choose] = useState('')
  const [alternate, cycle] = useState(0)
  const [swapped, apply] = useState(false)
  const original = lensReport(works, pool)!
  const axis = selected ?? original.lead
  const { reference, options } = lensPair(original, pool, axis, chosen, picks)
  const other = options.length ? options[alternate % options.length] : undefined
  const preview = swapped && !!other
  const active = preview ? tryLensSwap(works, reference, other) : works
  const report = preview ? lensReport(active, pool)! : original
  const subject = preview && other ? other : reference
  const names = metricNames(z),
    ends = axes(z)
  const row = report.metrics[axis]
  const { mean, baseline, delta } = row
  const title =
    works.length < 3
      ? t(
          works.length === 1 ? '单件观察' : '两件作品对照',
          works.length === 1 ? 'One work in focus' : 'Two works in focus',
        )
      : Math.abs(delta) < 3
        ? t('接近同领域平均', 'Close to the reference')
        : headings[axis][(z ? 0 : 2) + (delta > 0 ? 1 : 0)]
  const ids = lensBook(active, subject)
  const metric = names[axis]
  const before = original.metrics[axis].mean
  const impact = report.exact[axis] - original.exact[axis]
  const direction = impact > 0 ? t('增加', 'rises by') : t('减少', 'falls by')
  const effect = (Math.abs(impact) * 100).toFixed(2)
  const span = other ? Math.abs(points(other.v[axis]) - points(reference.v[axis])) : 0
  function reset() {
    apply(false)
    cycle(0)
  }
  function print(a: Art, second: boolean) {
    const current = second === preview
    const label = second
      ? preview
        ? t('已试换', 'Trial pick')
        : t('同领域对照', 'Alternative')
      : preview
        ? t('原作', 'Original')
        : t('样本作品', 'From the set')
    const score = points(a.v[axis])
    const author = (z && details[a.id]?.author) || a.credit
    return (
      <div className="lens-print" data-inset={current}>
        <div className="lens-meta">
          <strong>{label}</strong>
          <span>
            {metric} {score}
          </span>
        </div>
        <button
          className="lens-frame"
          style={{ '--photo': a.palette[0] } as CSSProperties}
          onClick={() => tools.open(a, other ? [reference, other] : [reference])}
        >
          <img src={path(a)} alt={desc(a, z)} />
        </button>
        <div className="lens-colors" aria-hidden="true">
          {a.palette.map((ink, i) => (
            <i key={i} style={{ backgroundColor: ink }} />
          ))}
        </div>
        <b title={workTitle(a, z)}>{workTitle(a, z)}</b>
        <small title={author}>{author}</small>
      </div>
    )
  }
  return (
    <>
      <div className="lens-view">
        <div className="lens-data">
          <div className="lens-lead" aria-live="polite">
            <span>
              {metric}　{ends[axis].join(' / ')}
            </span>
            <h2>{title}</h2>
            <p>
              {preview
                ? before === mean
                  ? t(
                      '试换后，' +
                        metric +
                        '均值' +
                        direction +
                        ' ' +
                        effect +
                        ' 点，取整后仍为 ' +
                        mean +
                        '。同领域参照为 ' +
                        baseline +
                        '。',
                      metric +
                        ' ' +
                        direction +
                        ' ' +
                        effect +
                        ' points, still rounding to ' +
                        mean +
                        '. The reference is ' +
                        baseline +
                        '.',
                    )
                  : t(
                      '试换后，' +
                        metric +
                        '均值由 ' +
                        before +
                        ' 变为 ' +
                        mean +
                        '，同领域参照为 ' +
                        baseline +
                        '。',
                      metric +
                        ' moves from ' +
                        before +
                        ' to ' +
                        mean +
                        ' in the trial. The reference is ' +
                        baseline +
                        '.',
                    )
                : t(
                    '选图的' + metric + '均值为 ' + mean + '，同领域参照为 ' + baseline + '。',
                    'The selection averages ' +
                      mean +
                      ' for ' +
                      metric.toLowerCase() +
                      '. The reference is ' +
                      baseline +
                      '.',
                  )}
            </p>
            {works.length < 3 && (
              <p>
                {t(
                  '样本少于三件，仅展示差异。',
                  'Fewer than three works. Compare the pieces individually.',
                )}
              </p>
            )}
          </div>
          <div className="lens-keys">
            <span>
              <i />
              {preview ? t('试换后', 'Trial') : t('原选图', 'Selection')}
            </span>
            <span>
              <i />
              {t('同领域参照', 'Reference')}
            </span>
            <span>{t('相差点数', 'Gap')}</span>
          </div>
          <div
            className="lens-scales"
            role="group"
            aria-label={t('选择观察指标', 'Choose a trait')}
          >
            {report.metrics.map((r) => (
              <button
                key={r.i}
                aria-pressed={axis === r.i}
                aria-label={
                  names[r.i] +
                  t('，均值 ', ' mean ') +
                  r.mean +
                  t('，参照 ', ' reference ') +
                  r.baseline +
                  t('，相差 ', ' gap ') +
                  signed(r.delta)
                }
                onClick={() => {
                  if (axis !== r.i) {
                    changeAxis(r.i)
                    reset()
                  }
                }}
              >
                <span>{names[r.i]}</span>
                <i className="lens-line" aria-hidden="true">
                  <i
                    style={{
                      left: Math.min(r.mean, r.baseline) + '%',
                      width: Math.abs(r.delta) + '%',
                    }}
                  />
                  <i style={{ left: r.baseline + '%' }} />
                  <i style={{ left: r.mean + '%' }} />
                </i>
                <b>{signed(r.delta)}</b>
              </button>
            ))}
          </div>
          <details className="lens-method">
            <summary>{t('这些值怎么算？', 'How to read the chart')}</summary>
            <p>
              {source === 'example'
                ? t(
                    '当前是编辑精选示例。选图或完成测试后，可以查看你自己的作品。',
                    'This is a sample set. Pick works or take the test to see your own results.',
                  )
                : source === 'profile'
                  ? t(
                      '选图来自最近完成的测试、收藏和计入偏好的灵感板。',
                      'This includes your latest completed test, saved works and boards that count toward your taste.',
                    )
                  : t('只分析本次选图。', 'This study covers only your current selection.')}
            </p>
            <p>
              {t(
                '同一件作品只算一次。先求每个领域可见作品的平均值，再按选图中各领域的件数加权。指数为 0 到 100，越大越靠近右侧特征。相差点数等于显示的均值减去参照值。',
                'Each work counts once. The reference averages visible works in each field, weighted by how many you selected in that field. Scores run from 0 to 100 toward the right-hand trait. Gap is the displayed mean minus the displayed reference.',
              )}
            </p>
            <p>
              {t(
                '与参照相差不到 3 点时标为接近。对照图来自同一领域的未选作品，当前指标至少相差 15 点，其他特征尽量相近。',
                'A gap below three points is labeled close. Alternatives come from the same field, outside your picks. They differ by at least 15 points here while staying similar on other traits where possible.',
              )}
            </p>
          </details>
        </div>
        <div className="lens-experiment">
          <div className="lens-pair">
            {print(reference, false)}
            {other ? (
              print(other, true)
            ) : (
              <div className="lens-no-match">
                {t(
                  '同领域没有合适的对照。可以换一个指标或选另一件样本。',
                  'No suitable match in this field. Try another trait or source work.',
                )}
              </div>
            )}
          </div>
          <div className="lens-try">
            <div>
              {other && (
                <button className="primary" onClick={() => apply(!preview)}>
                  {preview ? <Undo2 /> : <ImagePlus />}
                  {preview ? t('撤销试换', 'Undo swap') : t('试换这件', 'Try the swap')}
                </button>
              )}
              {options.length > 1 && (
                <button
                  className="textBtn"
                  onClick={() => {
                    apply(false)
                    cycle(alternate + 1)
                  }}
                >
                  <RefreshCw />
                  {t('换对照', 'New contrast')}
                </button>
              )}
            </div>
            <p>
              {other
                ? t(
                    '两件作品的' + metric + '相差 ' + span + ' 点。试换不改动收藏或推荐。',
                    metric +
                      ' differs by ' +
                      span +
                      ' points. Trials leave saves and recommendations unchanged.',
                  )
                : category(reference.cat, z)}
            </p>
          </div>
        </div>
      </div>
      <div className="lens-tail">
        <div>
          <h3>{t('选一件来对照', 'Choose a work to compare')}</h3>
          <span>
            {works.length}
            {t(' 件原选图', works.length === 1 ? ' original pick' : ' original picks')}
          </span>
        </div>
        <div className="lens-strip">
          {works.map((a) => (
            <button
              key={a.id}
              aria-pressed={reference.id === a.id}
              onClick={() => {
                choose(a.id)
                reset()
              }}
              title={workTitle(a, z)}
            >
              <img src={path(a)} alt={desc(a, z)} loading="lazy" />
            </button>
          ))}
        </div>
        <div className="lens-actions">
          <button className="outline" onClick={() => pair(subject)}>
            <Blend />
            {preview ? t('用试换图搭配', 'Pair trial work') : t('用原图搭配', 'Pair original')}
          </button>
          <button
            className="outline"
            onClick={() =>
              book(ids, t(metric + ' · ' + ends[axis].join('与'), ends[axis].join(' & ')))
            }
          >
            <BookOpen />
            {preview
              ? t('试换后做画册', 'Trial book')
              : t('用原选图做画册', 'Original book')} · {ids.length}
          </button>
          {ids.length < active.length && (
            <p>
              {t(
                '选入包含当前作品的连续 ' + ids.length + ' 件。',
                'Uses ' + ids.length + ' consecutive works including this one.',
              )}
            </p>
          )}
        </div>
      </div>
    </>
  )
}
