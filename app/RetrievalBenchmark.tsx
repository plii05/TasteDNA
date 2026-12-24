'use client'
import { useState } from 'react'
import { Check, ChevronDown, Download, EyeOff, Search } from 'lucide-react'
import replay from '../docs/advisor-replay.json'
import report from '../docs/retrieval-eval.json'
import { byId, path, tags, workTitle } from '../lib/gallery'
import './rankEvaluation.css'
import './retrievalBenchmark.css'

const { summary, cases, design } = report
const versions = ['baseline', 'current'] as const
const locales = ['zh', 'en'] as const
type Language = (typeof locales)[number]
export default function RetrievalBenchmark({
  zh,
  download,
  visit,
  hidden = [],
  muted = [],
}: {
  zh: boolean
  download: (data: unknown, name: string) => void
  visit?: (query: string) => void
  hidden?: string[]
  muted?: string[]
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const { dialogues, refinements, rejections, direction } = replay.summary
  const [expanded, expand] = useState(false)
  const [selected, choose] = useState('')
  const trial =
    replay.cases.find((c) => c.id === selected) ??
    replay.cases.find((c) => c.language === (zh ? 'zh' : 'en'))!
  const [key, select] = useState(cases[0].key)
  const [chosen, pick] = useState<Language>()
  const lang = chosen ?? (zh ? 'zh' : 'en')
  const sample = cases.find((row) => row.key === key)!
  const targets = sample.targets.map((w) => w.id)
  const run = sample[lang]
  const hiddenLabel = t('本机已隐藏', 'Hidden here')
  const concealed = (id: string) =>
    hidden.includes(id) || tags(byId[id]).some((k) => muted.includes(k))
  const labels = { all: t('全部', 'All'), zh: '中文', en: 'English' }
  function thumb(id: string, mark: boolean) {
    const hide = concealed(id)
    const hit = mark && targets.includes(id)
    const title =
      (hide ? hiddenLabel : workTitle(byId[id], zh)) + (hit ? t(' · 命中', ' · Hit') : '')
    return (
      <span className="rt33-thumb" key={id} title={title}>
        {hide ? (
          <EyeOff role="img" aria-label={title} />
        ) : (
          <img src={path(byId[id])} alt={title} loading="lazy" />
        )}
        {hit && <Check className="rt33-hit" aria-hidden />}
      </span>
    )
  }
  const count = (hits: number, total: number) => hits + ' / ' + total
  return (
    <section className="rv30 rt33" aria-labelledby="rt33-title">
      <section className="sa-eval">
        <button
          type="button"
          aria-expanded={expanded}
          className="sa-eval-open"
          onClick={() => expand(!expanded)}
        >
          <strong>{t('v3.4 · 多轮对话评测', 'v3.4 · Conversation checks')}</strong>
          <span>
            {t('通过 ', 'Passed ')}
            {replay.summary.turns.passed} / {replay.summary.turns.total}
            <ChevronDown size={17} />
          </span>
        </button>
        {expanded && (
          <>
            <p>
              {t(
                dialogues +
                  ' 组中英文固定对话，关闭个人偏好。检查 ' +
                  refinements.total +
                  ' 次调整的条件保留、参考图和结果范围，以及 ' +
                  rejections.total +
                  ' 次无效请求能否保留原结果。',
                dialogues +
                  ' fixed conversations without personalization. Checks cover filters, references and eligible results in ' +
                  refinements.total +
                  ' refinements, plus ' +
                  rejections.total +
                  ' requests that should leave results untouched.',
              )}
            </p>
            <p>
              {t(
                direction.total +
                  ' 次有明确调整方向，前五张作品的平均特征值有 ' +
                  direction.requested +
                  ' 次按要求变化，' +
                  direction.unchanged +
                  ' 次持平，' +
                  direction.opposite +
                  ' 次反向。数值按 0–100 显示，仅反映画面特征。',
                'Across ' +
                  direction.total +
                  ' requests, the top five moved as requested ' +
                  direction.requested +
                  ' times. Unchanged ' +
                  direction.unchanged +
                  ' · Opposite ' +
                  direction.opposite +
                  '. The 0–100 scale describes visual features only.',
              )}
            </p>
            <div className="rt33-pick">
              <select
                aria-label={t('对话样例', 'Conversation sample')}
                value={trial.id}
                onChange={(e) => choose(e.target.value)}
              >
                {replay.cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.query}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="rv30-button"
                onClick={() => download(replay, 'advisor-replay')}
              >
                <Download />
                {t('导出对话评测', 'Export checks')} · JSON
              </button>
            </div>
            <div className="sa-eval-track">
              <div>
                <strong>{t('起点', 'Start')}</strong>
                <div className="rt33-results">
                  {trial.initial.top.map((id) => thumb(id, false))}
                </div>
                {trial.initial.candidates}
                {t(' 张候选', ' candidates')}
              </div>
              {trial.turns.map((item, i) => {
                const move = item.movement
                const axes = zh
                  ? ['饱和度', '暖度', '亮度', '复杂度', '', '', '', '动感']
                  : ['Saturation', 'Warmth', 'Brightness', 'Complexity', '', '', '', 'Energy']
                return (
                  <div key={i}>
                    <strong>{item.message}</strong>
                    <div className="rt33-results">{item.top.map((id) => thumb(id, false))}</div>
                    {item.expectedRejection
                      ? t('未应用，保留上轮', 'Rejected, results unchanged')
                      : move && move.from !== null && move.to !== null
                        ? axes[move.axis] +
                          ' ' +
                          Number((move.from * 100).toFixed(1)) +
                          ' → ' +
                          Number((move.to * 100).toFixed(1))
                        : item.candidates + t(' 张候选', ' candidates')}
                  </div>
                )
              })}
            </div>
            {visit && (
              <button type="button" className="rv30-button" onClick={() => visit(trial.query)}>
                <Search />
                {t('从这组对话的起点试试', 'Try the initial search')}
              </button>
            )}
          </>
        )}
      </section>
      <div className="rv30-head">
        <div>
          <span className="ev-benchmark-tag">
            {t('离线评测 · 仅文字检索', 'Offline check · text only')}
          </span>
          <h2 id="rt33-title">
            {t('前五张里，能找到目标作品吗？', 'Did the target make the top five?')}
          </h2>
        </div>
        <button className="rv30-button" onClick={() => download(report, 'retrieval-evaluation')}>
          <Download aria-hidden />
          {t('导出检索结果', 'Download results')} · JSON
        </button>
      </div>
      <p>
        {t(
          `从 ${design.gallery} 张作品中，按标题和作者预先挑出 ${design.pairs} 组样例。每组用中英文各搜一次，前五张里出现任一指定作品就算命中。`,
          `We chose ${design.pairs} examples from ${design.gallery} works using titles and credits. Each has one Chinese and one English query. Finding any listed target in the first five counts as a hit.`,
        )}
      </p>
      <div className="rt33-stats">
        <table aria-label={t('前五命中的检索次数', 'Queries with a hit in the first five')}>
          <thead>
            <tr>
              <th scope="col">{t('前五命中', 'Hit at 5')}</th>
              <th scope="col">v3.2</th>
              <th scope="col">v3.3</th>
            </tr>
          </thead>
          <tbody>
            {(['all', ...locales] as const).map((k) => (
              <tr key={k}>
                <th scope="row">{labels[k]}</th>
                {versions.map((v) => (
                  <td key={v}>{count(summary[k][v].hit5, summary[k].queries)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div>
          <strong>{t('首张命中', 'Hit at 1')}</strong>
          <div className="rt33-totals">
            {versions.map((v) => (
              <span key={v}>
                {v === 'baseline' ? 'v3.2' : 'v3.3'}{' '}
                <b>{count(summary.all[v].hit1, summary.all.queries)}</b>
              </span>
            ))}
          </div>
          <p className="rv30-note">
            {t(
              '中英文共用目标，检索可利用标题。两版都搜索完整图库，未使用个人偏好、参考图或反馈。未列入目标的作品也可能符合要求。',
              'Both translations share targets. Search can use titles. Each version uses the full gallery without a profile, reference or feedback. Other works may fit too.',
            )}
          </p>
        </div>
      </div>
      <div className="rt33-pick">
        <strong>{t('逐条查看', 'Inspect a query')}</strong>
        <div role="group" aria-label={t('检索语言', 'Query language')}>
          {locales.map((l) => (
            <button key={l} aria-pressed={lang === l} onClick={() => pick(l)}>
              {labels[l]}
            </button>
          ))}
        </div>
        <label>
          <span lang={lang} aria-hidden>
            {run.query}
          </span>
          <select
            aria-label={t('选择检索样例', 'Choose a query')}
            value={key}
            onChange={(e) => select(e.target.value)}
            lang={lang}
          >
            {cases.map((c) => (
              <option key={c.key} value={c.key}>
                {c[lang].query}
              </option>
            ))}
          </select>
          <ChevronDown size={16} aria-hidden />
        </label>
      </div>
      <div aria-live="polite">
        <div className="rt33-targets">
          <strong>{t('预选目标', 'Targets')}</strong>
          {targets.map((id) => (
            <div key={id}>
              {thumb(id, false)}
              {concealed(id) ? hiddenLabel : workTitle(byId[id], zh)}
            </div>
          ))}
        </div>
        {sample.key === 'monet' && (
          <p className="rv30-note">
            {t(
              '这组样例有条件冲突。目标是横画，封面筛选要求竖图。未找到目标仍按未命中计算。',
              'This example has a conflict. The target is horizontal, while the cover filter requires a vertical image. The absence still counts as a miss.',
            )}
          </p>
        )}
        <div className="rt33-runs">
          {versions.map((v) => {
            const result = run[v]
            const chips = result.chips.map((c) => (c.negative ? '− ' : '') + c.label).join(' · ')
            return (
              <div key={v}>
                <div className="rt33-rank">
                  <strong>{v === 'current' ? 'v3.3' : 'v3.2'}</strong>
                  <span>
                    {result.first === null
                      ? t('前 24 张未命中', 'No hit in top 24')
                      : t(
                          '首个目标排第 ' + result.first + ' 位',
                          'First hit at rank ' + result.first,
                        )}
                  </span>
                </div>
                <div className="rt33-results">
                  {result.order.slice(0, 5).map((id) => thumb(id, true))}
                  {!result.order.length && <span>{t('未返回作品', 'No results')}</span>}
                </div>
                <p className="rv30-note">
                  {t('识别条件', 'Parsed')} · <span lang={lang}>{chips || t('无', 'None')}</span>
                </p>
                {result.unknown.length > 0 && (
                  <p className="rv30-note">
                    {t('未识别', 'Unrecognized')} ·{' '}
                    <span lang={lang}>{result.unknown.join(' · ')}</span>
                  </p>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="rv30-actions">
        {visit && (
          <button className="rv30-button" onClick={() => visit(run.query)}>
            <Search aria-hidden />
            {t('用这句话找图', 'Try this query')}
          </button>
        )}
        <p className="rv30-note">
          {t(
            '勾选图标表示命中。复搜会遵循本机隐藏设置。',
            'Check marks show hits. Your own search respects local filters.',
          )}
        </p>
      </div>
      <details>
        <summary>{t('怎样判断命中与解析', 'Scoring details')}</summary>
        <p>
          {t(
            '按两版共同的前 24 张记录首个目标的名次。只有识别到条件且没有剩余词时，才计入「无剩余词」。已经识别的词也可能被误解。负号表示排除。',
            'Ranks refer to the first listed target among up to 24 results from each version. We count a query as fully tokenized only when there is at least one recognized condition and no leftover words. The interpretation can still be wrong. A minus sign means exclusion.',
          )}
        </p>
        <table>
          <thead>
            <tr>
              <th scope="col">{t('全部检索', 'All queries')}</th>
              <th scope="col">v3.2</th>
              <th scope="col">v3.3</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ['hit24', t('前 24 张命中', 'Hit at 24')],
                ['complete', t('无剩余词', 'Fully tokenized')],
              ] as const
            ).map(([k, name]) => (
              <tr key={k}>
                <th scope="row">{name}</th>
                {versions.map((v) => (
                  <td key={v}>{count(summary.all[v][k], summary.all.queries)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          {t(
            '有一组封面样例指定的横画与竖图筛选冲突，仍保留在统计中。人工样例只覆盖部分题材。命中指定作品不保证符合每个形容词，结果不能推断真实满意度、以图搜图或个性化排序效果。',
            'One cover example retains a horizontal target despite the vertical filter. The examples only cover selected subjects. A hit may miss a style detail. This check cannot establish satisfaction, image matching or personalization quality.',
          )}
        </p>
      </details>
    </section>
  )
}
