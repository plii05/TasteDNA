'use client'
import { useState, useEffect } from 'react'
import { BookOpen, FileText, Fingerprint, History, Images, Shuffle } from 'lucide-react'
import { match, type Art, type Vote } from '../lib/engine'
import { category, desc, path, style, workTitle } from '../lib/gallery'
import { type Entry } from '../lib/archive'
import { points } from '../lib/evidence'
import { boardColors } from '../lib/poster'
import { profilePDF } from '../lib/profileExport'
import { comparisonPairs, selectionReport, traitCopy, sceneForTrait } from '../lib/tasteReport'
import { trendSummary } from '../lib/tasteTrend'
import { sceneFor } from '../lib/scenes'
import { Palette, ShelfButton, type Tools } from './ui'
import './tasteReport.css'

type Props = {
  tools: Tools
  target: number[]
  positive: Art[]
  votes: Vote[]
  history: Entry[]
  hidden: string[]
  muted: string[]
  back: () => void
  scene: (slug: string) => void
  share: () => void
  timeline: () => void
}

function ReportReceipt({ blob, zh }: { blob: Blob; zh: boolean }) {
  const [url, ready] = useState('')
  useEffect(() => {
    const link = URL.createObjectURL(blob)
    ready(link)
    return () => URL.revokeObjectURL(link)
  }, [blob])
  if (!url) return null
  return (
    <div className="tr-receipt" role="status">
      <span>{zh ? '报告已生成，共 3 页' : 'Report ready · 3 pages'}</span>
      <a href={url} target="_blank" rel="noopener noreferrer">
        {zh ? '预览 PDF' : 'Preview PDF'}
      </a>
      <a href={url} download="TasteDNA-Taste Report.pdf">
        {zh ? '保存 PDF' : 'Save PDF'}
      </a>
    </div>
  )
}

export default function TasteReport({
  tools,
  target,
  positive,
  votes,
  hidden,
  muted,
  history,
  back,
  scene,
  share,
  timeline,
}: Props) {
  const z = tools.zh
  const t = (cn: string, en: string) => (z ? cn : en)
  const [chosen, choose] = useState<number | null>(null)
  const [index, rotate] = useState(0)
  const [saving, set] = useState<'ready' | 'busy' | 'failed'>('ready')
  const [receipt, remember] = useState<{ stamp: string; blob: Blob } | null>(null)
  const report = selectionReport(positive)
  if (!report) return null
  const { works, domains, rows } = report
  const [name, cn] = style(target)
  const colors = boardColors(works)
  const shots = works.slice().sort((a, b) => match(b, target) - match(a, target))
  const title = traitCopy(rows[0], z)
  const row = rows.find((x) => x.i === chosen) ?? rows[0]
  const copy = traitCopy(row, z)
  const pairs = comparisonPairs(
    row.i,
    target,
    [...hidden, ...works.map((x) => x.id), ...votes.flatMap((v) => [v.a, v.b])],
    muted,
  )
  const pair = pairs.length ? pairs[index % pairs.length] : undefined
  const context = sceneFor(sceneForTrait[row.i])
  const count = votes.filter((v) => v.choice !== 'skip').length
  const recent = trendSummary(history, z)
  const sample = works.length < 5
  const examples = (row.aligned.length ? row.aligned : shots).slice(0, 3)
  const stamp = JSON.stringify([row.i, z, works.map((a) => a.id), target, votes, recent])
  const prepare = async () => {
    remember(null)
    set('busy')
    try {
      const blob = await profilePDF(shots, works, target, votes, z, {
        report,
        focus: row.i,
        recent,
      })
      remember({ blob, stamp })
      set('ready')
    } catch {
      set('failed')
    }
  }
  return (
    <main className="wrap tr-report">
      <div className="tr-toolbar">
        <button className="textBtn" onClick={back}>
          <Fingerprint />
          {t('我的 DNA', 'My DNA')}
        </button>
        <div className="actions">
          <button className="outline" disabled={saving === 'busy'} onClick={prepare}>
            <FileText />
            {saving === 'busy' ? t('生成中…', 'Preparing…') : t('生成报告 PDF', 'Prepare PDF')}
          </button>
          <button className="primary" onClick={share}>
            <Images />
            {t('制作分享卡', 'Make a share card')}
          </button>
        </div>
      </div>
      {receipt?.stamp === stamp && <ReportReceipt blob={receipt.blob} zh={z} />}
      {saving === 'failed' && (
        <p role="alert">
          {t(
            '无法生成报告，检查图片是否已加载后重试。',
            'Could not prepare the PDF. Check the images and retry.',
          )}
        </p>
      )}
      <section className="tr-lead">
        <div>
          <div className="tr-overline">
            <i />
            {t('我的审美报告', 'My taste report')}
          </div>
          <h1 lang="en">{name}</h1>
          <h2>
            {z ? cn + ' · ' : ''}
            {rows[0].side === null
              ? t('八项特征接近参照', 'Near the reference on all eight traits')
              : title.title}
          </h2>
          <p>
            {rows[0].side === null
              ? t(
                  '你喜欢的 ' + works.length + ' 张作品在八项特征上都接近同领域参照。',
                  'All eight traits are close to the reference for your mix of categories. ',
                )
              : z
                ? '在你喜欢的 ' +
                  works.length +
                  ' 张作品中，「' +
                  title.metric +
                  '」与同领域参照的差异最大。'
                : 'Of the eight traits in your ' +
                  works.length +
                  ' selected ' +
                  (works.length === 1 ? 'work' : 'works') +
                  ', ' +
                  title.metric.toLowerCase() +
                  ' differs most from the reference. '}
            {rows[0].side !== null && title.more}
          </p>
          <div className="tr-scope">
            {domains.length} {t('个领域', domains.length === 1 ? 'category' : 'categories')}{' '}
            <span>·</span>{' '}
            {count
              ? t(count + ' 组有效选择', count + (count === 1 ? ' rated pair' : ' rated pairs'))
              : t('仅依据已收藏和入板的作品', 'Based on saved works only')}
          </div>
          {sample && (
            <p className="tr-small">
              {t(
                '选图不足 5 张，下面的差异只代表这几张作品。',
                'Fewer than five picks. The differences below describe just these works.',
              )}
            </p>
          )}
          <Palette colors={colors} zh={z} />
        </div>
        <figure>
          <button className="tr-art" onClick={() => tools.open(shots[0], shots)}>
            <img src={path(shots[0])} alt={desc(shots[0], z)} />
          </button>
          <figcaption>
            <span>
              {workTitle(shots[0], z)} · {shots[0].credit}
            </span>
            <span>{t('最接近画像', 'Closest to your profile')}</span>
          </figcaption>
        </figure>
      </section>
      <section className="tr-analysis">
        <div>
          <h2>{t('哪一项最不同？', 'What stands out?')}</h2>
          <p>
            {t(
              '按你的选图比例混合各领域的图库均值，作为参照。点选任一行，查看对应作品和创作建议。',
              'The reference weights each gallery category by your share of picks. Select a row to see the works and a creative exercise.',
            )}
          </p>
          <div className="tr-legend">
            <span>
              <i />
              {t('选图均值', 'Your picks')}
            </span>
            <span>
              <i />
              {t('同领域参照', 'Reference')}
            </span>
            <span>{t('分差', 'Gap')}</span>
          </div>
          <div
            className="tr-traits"
            role="group"
            aria-label={t('八项对照', 'Compare eight traits')}
          >
            {rows.map((r) => {
              const { labels } = traitCopy(r, z)
              return (
                <button
                  key={r.i}
                  aria-pressed={r.i === row.i}
                  aria-label={
                    labels.join(' / ') +
                    t('，选图 ', ' · Picks ') +
                    r.selected +
                    t('，参照 ', ' · Reference ') +
                    r.reference
                  }
                  onClick={() => {
                    choose(r.i)
                    rotate(0)
                  }}
                >
                  <span>{labels[0]}</span>
                  <span className="tr-line">
                    <i
                      style={{
                        left: Math.min(r.selected, r.reference) + '%',
                        width: Math.abs(r.delta) + '%',
                      }}
                    />
                    <b style={{ left: r.reference + '%' }} />
                    <em style={{ left: r.selected + '%' }} />
                  </span>
                  <span>{labels[1]}</span>
                  <strong>
                    {r.delta > 0 ? '+' : ''}
                    {r.delta}
                  </strong>
                </button>
              )
            })}
          </div>
          <details>
            <summary>{t('这些分数怎么算？', 'How to read the scores')}</summary>
            <p>
              {t(
                '每项从 0 到 100，越高越靠近右侧。分差为选图均值减去参照值，两者先取整。相差不足 3 点时不区分方向。',
                'Scores run from 0 to 100, higher toward the right. We subtract the rounded reference from the rounded selection mean. A gap below 3 is treated as close.',
              )}
            </p>
            <p>
              {t(
                '这里统计最近一次完成测试中选中的作品、收藏和计入偏好的灵感板，去重并排除隐藏作品。“我的 DNA”还会参考你放弃了哪些作品，所以两处的数值可能不同。',
                'This view counts distinct visible picks from your latest completed test, saves and preference boards. My DNA also accounts for rejected images, so the scores may differ.',
              )}
            </p>
            <p>{domains.map((d) => category(d.cat, z) + ' × ' + d.n).join('  ·  ')}</p>
          </details>
        </div>
        <div className="tr-focus" aria-live="polite">
          <div className="tr-overline">
            <i />
            {copy.metric}
          </div>
          <h2>{copy.title}</h2>
          <div className="tr-numbers">
            <span>
              {t('选图', 'Picks')} <b>{row.selected}</b>
            </span>
            <span>
              {t('参照', 'Reference')} <b>{row.reference}</b>
            </span>
          </div>
          <div className="tr-examples">
            {examples.map((a) => (
              <button
                key={a.id}
                onClick={() => tools.open(a, row.aligned.length ? row.aligned : shots)}
              >
                <img src={path(a)} alt={desc(a, z)} />
              </button>
            ))}
          </div>
          <p className="tr-caption">
            {row.side === null
              ? t('这组作品接近同领域均值。', 'These picks sit near the reference.')
              : t(
                  works.length +
                    ' 张里有 ' +
                    row.aligned.length +
                    ' 张也比各自领域的均值更偏「' +
                    copy.word +
                    '」。',
                  row.aligned.length +
                    ' of ' +
                    works.length +
                    ' picks lean further toward “' +
                    copy.word +
                    '” than their own category average.',
                )}
          </p>
          <p>{copy.tip}</p>
          <button className="tr-link" onClick={() => scene(context.slug)}>
            <BookOpen />
            {t('试试', 'Try ')}
            {t(context.zh, context.en)}
          </button>
        </div>
      </section>
      {pair && (
        <section className="tr-compare">
          <div>
            <h2>{t('换一个角度看', 'A fresh comparison')}</h2>
            <p>
              {t(
                '同样是' +
                  category(pair.left.cat, z) +
                  '，从「' +
                  copy.labels.join('」到「') +
                  '」相差 ' +
                  (points(pair.right.v[row.i]) - points(pair.left.v[row.i])) +
                  ' 点。两张图尽量保留其他特征。点开大图比较，喜欢的可以先放进灵感夹。',
                'Two works in ' +
                  category(pair.left.cat, false).toLowerCase() +
                  ' differ by ' +
                  (points(pair.right.v[row.i]) - points(pair.left.v[row.i])) +
                  ' points on ' +
                  copy.metric.toLowerCase() +
                  '. Other traits are matched as closely as possible. Open either to compare or keep it on your shortlist.',
              )}
            </p>
            {pairs.length > 1 && (
              <button className="outline" onClick={() => rotate((index + 1) % pairs.length)}>
                <Shuffle />
                {t('换一组对照', 'Try another pair')}
              </button>
            )}
          </div>
          <div className="tr-pair">
            {[pair.left, pair.right].map((a, i) => (
              <figure key={a.id}>
                <button className="tr-art" onClick={() => tools.open(a, [pair.left, pair.right])}>
                  <img src={path(a)} alt={desc(a, z)} loading="lazy" />
                </button>
                <figcaption>
                  <span>
                    {copy.labels[i]} · {points(a.v[row.i])}
                  </span>
                  {tools.pick && tools.shortlist && (
                    <ShelfButton art={a} zh={z} ids={tools.shortlist} pick={tools.pick} compact />
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      <section className="tr-last">
        <div>
          <h2>{t('回看变化', 'Looking back')}</h2>
          <p>{recent}</p>
        </div>
        <button className="outline" onClick={timeline}>
          <History />
          {t('审美轨迹', 'Taste history')}
        </button>
      </section>
    </main>
  )
}
