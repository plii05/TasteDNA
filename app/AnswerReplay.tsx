'use client'

import { useMemo, useState } from 'react'
import { Check, Download, X } from 'lucide-react'
import type { Vote } from '../lib/engine'
import { byId, desc, path } from '../lib/gallery'
import {
  replayAnswers,
  replayModels,
  replayPrefixes,
  type ReplayModel,
  type ReplayPrefix,
  type ReplayResult,
} from '../lib/answerReplay'
import './answerReplay.css'

type Props = { zh: boolean; votes: Vote[]; hidden?: string[] }

const names = {
  single: ['单一偏好均值', 'Single mean'],
  pair: ['成对学习', 'Pairwise'],
  hybrid: ['当前混合', 'Current hybrid'],
  multi: ['多兴趣', 'Multi-interest'],
}

function download(report: ReplayResult) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
  )
  a.download = 'TasteDNA-replay-' + report.prefix + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export default function AnswerReplay({ zh, votes, hidden = [] }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const model = (key: ReplayModel) => names[key][zh ? 0 : 1]
  const [prefix, setPrefix] = useState<ReplayPrefix>(10)
  const [focus, setFocus] = useState(0)
  const [filter, setFilter] = useState<ReplayModel | ''>('')
  const report = useMemo(
    () => (votes.length === 20 ? replayAnswers(votes, prefix) : null),
    [votes, prefix],
  )
  if (!report) return null
  const { status, scores, rows, poolSize, positiveCount, excluded } = report
  const visible = filter ? rows.filter((row) => !row.predictions[filter].hit) : rows
  const active = visible.find((row) => row.round === focus) ?? visible[0]
  const withheld = 20 - prefix
  const undecided = excluded.filter((row) => row.reason === 'non_decisive').length
  const repeated = excluded.length - undecided
  return (
    <section className="ar-replay">
      <div className="ar-top">
        <h2>{t('答题回放', 'Test replay')}</h2>
        <div className="ar-switch" role="group" aria-label={t('建模题数', 'Training rounds')}>
          {replayPrefixes.map((n) => (
            <button
              key={n}
              aria-pressed={n === prefix}
              onClick={() => {
                setPrefix(n)
                setFilter('')
                setFocus(0)
              }}
            >
              {t('前 ' + n + ' 题', 'First ' + n)}
            </button>
          ))}
        </div>
      </div>
      <p className="ar-intro">
        {t(
          '只用最近一次完整测试的前 ' +
            prefix +
            ' 题学习偏好。看看四种方法能否猜中你在后 ' +
            withheld +
            ' 题里的选择。',
          'Using only the first ' +
            prefix +
            ' answers of your last full test, how often would each method predict your picks in the final ' +
            withheld +
            ' rounds?',
        )}
      </p>
      {status !== 'ok' ? (
        <p className="ar-empty" role="status">
          {status === 'no_training'
            ? t(
                '前 ' + prefix + ' 题里没有喜欢的照片，无法建立偏好。试试其他题数。',
                'The first ' + prefix + ' rounds contain no positive picks. Try a different split.',
              )
            : t(
                '后 ' + withheld + ' 题里没有可验证的单选。试试其他题数。',
                'No eligible single picks in the final ' +
                  withheld +
                  ' rounds. Try a different split.',
              )}
        </p>
      ) : (
        <div className="ar-body">
          <div className="ar-scores">
            <div className="ar-head">
              <h3>{t('预测准确率', 'Prediction accuracy')}</h3>
              <span>
                {t(
                  '有效单选 ' + rows.length + ' / ' + withheld,
                  rows.length + ' of ' + withheld + ' rounds scored',
                )}
              </span>
            </div>
            <table
              aria-label={t(
                '全部有效单选的准确率和当前图对名次',
                'Accuracy across all eligible pairs and ranks for the selected pair',
              )}
            >
              <thead>
                <tr>
                  <th scope="col">{t('方法', 'Method')}</th>
                  <th scope="col">{t('命中', 'Hits')}</th>
                  <th scope="col">{t('准确率', 'Accuracy')}</th>
                  <th scope="col">{t('A 名次', 'Rank A')}</th>
                  <th scope="col">{t('B 名次', 'Rank B')}</th>
                </tr>
              </thead>
              <tbody>
                {replayModels.map((key) => {
                  const { hits, total, accuracy } = scores[key]
                  const prediction = active?.predictions[key]
                  const pct = Math.round((accuracy ?? 0) * 100) + '%'
                  return (
                    <tr key={key}>
                      <th scope="row">{model(key)}</th>
                      <td>
                        {hits}/{total}
                      </td>
                      <td>
                        <span className="ar-rate">
                          {pct}
                          <span aria-hidden>
                            <i style={{ width: pct }} />
                          </span>
                        </span>
                      </td>
                      {(['a', 'b'] as const).map((side) => (
                        <td key={side}>
                          <span className="ar-rank" data-choice={prediction?.pick === side}>
                            {prediction?.pick === side &&
                              (prediction.hit ? (
                                <Check role="img" aria-label={t('预测命中', 'Correct prediction')} />
                              ) : (
                                <X role="img" aria-label={t('预测失误', 'Incorrect prediction')} />
                              ))}
                            {prediction?.[side] ?? '—'}
                          </span>
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="ar-note">
              {t(
                '每题预测名次靠前的图。A、B 显示当前题两张图在 ' +
                  poolSize +
                  ' 张未见作品中的名次。筛选失误只改变回放题目。',
                'The higher-ranked photo wins each prediction. A and B show positions among ' +
                  poolSize +
                  ' unseen photos for this round. Filters only affect the replay.',
              )}
            </p>
          </div>
          <div className="ar-review">
            <div className="ar-head">
              <h3 aria-live="polite">
                {active
                  ? t('第 ' + active.round + ' 题', 'Round ' + active.round)
                  : t('回放', 'Replay')}
              </h3>
              <span className="select">
                <select
                  aria-label={t('筛选失误题目', 'Filter missed predictions')}
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value as ReplayModel | '')
                    setFocus(0)
                  }}
                >
                  <option value="">{t('全部有效题', 'All eligible rounds')}</option>
                  {replayModels.map((key) => (
                    <option key={key} value={key}>
                      {model(key) +
                        t(' · 失误', ' · misses') +
                        ' (' +
                        (rows.length - scores[key].hits) +
                        ')'}
                    </option>
                  ))}
                </select>
              </span>
            </div>
            {active ? (
              <>
                <div className="ar-images">
                  {(['a', 'b'] as const).map((side) => {
                    const art = byId[active[side]],
                      picked = active.choice === side
                    return (
                      <figure key={side} data-picked={picked}>
                        {hidden.includes(art.id) ? (
                          <span>{t('已隐藏', 'Hidden')}</span>
                        ) : (
                          <img src={path(art)} alt={desc(art, zh)} loading="lazy" />
                        )}
                        <figcaption>
                          {side.toUpperCase()}
                          {picked && (
                            <>
                              <Check aria-hidden />
                              {t('你的选择', 'Your pick')}
                            </>
                          )}
                        </figcaption>
                      </figure>
                    )
                  })}
                </div>
                <div className="ar-rounds" role="group" aria-label={t('查看题目', 'Choose round')}>
                  {visible.map((row) => (
                    <button
                      key={row.round}
                      aria-label={t('查看第 ' + row.round + ' 题', 'View round ' + row.round)}
                      aria-pressed={row === active}
                      onClick={() => setFocus(row.round)}
                    >
                      {row.round}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="ar-empty" role="status">
                {t('这组单选里该方法全部命中。', 'This method got all these single picks right.')}
              </p>
            )}
          </div>
        </div>
      )}
      <div className="ar-foot">
        <p className="ar-note">
          {t(
            '建模时选中 ' +
              positiveCount +
              ' 张不同作品。后续排除 ' +
              undecided +
              ' 题非单选、' +
              repeated +
              ' 题重复曝光。按原题序和最新答案回放，不使用收藏或当前画像。题目会随作答调整，切分也会改变验证题。样本很小，结果仅代表这次测试。',
            'Training included ' +
              positiveCount +
              ' distinct picks. We excluded ' +
              undecided +
              ' non-single choices and ' +
              repeated +
              ' repeated exposures. Replay uses your latest answers in test order, excluding saves and your current profile. Questions adapt to your answers and the sample changes with each split. These small samples describe this test only.',
          )}
        </p>
        <button className="outline" onClick={() => download(report)}>
          <Download />
          {t('导出答题与排名', 'Export answers & ranks')} · JSON
        </button>
      </div>
    </section>
  )
}
