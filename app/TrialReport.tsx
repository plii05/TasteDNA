'use client'
import { useState } from 'react'
import { maxTrialBytes, summarize, TrialConflict } from '../lib/acceptance'
import { downloadJSON } from './trialDownload'

export default function TrialReport({ zh }: { zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [report, show] = useState<ReturnType<typeof summarize> | null>(null)
  const [version, select] = useState('')
  const [error, warn] = useState('')
  const [busy, working] = useState(false)
  async function read(files: File[]) {
    if (!files.length) return
    working(true)
    show(null)
    warn('')
    select('')
    try {
      const records: unknown[] = []
      for (const file of files) {
        if (file.size > maxTrialBytes || !file.name.toLowerCase().endsWith('.json')) throw Error()
        records.push(JSON.parse(await file.text()))
      }
      const result = summarize(records)
      show(result)
      select(Object.keys(result.byVersion).at(-1) ?? '')
    } catch (e) {
      warn(
        e instanceof TrialConflict
          ? t(
              '同版本、同编号的回答有冲突。请确认只保留最终一份，再重新选择。',
              'Conflicting answers for the same version and ID. Keep only the confirmed final copy and retry.',
            )
          : t(
              '未生成报告。请仅选择兼容版本的原始反馈 JSON，每份不超过 4 KB，勿混入汇总文件。',
              'No report generated. Use original compatible feedback JSON files up to 4 KB each. Exclude reports.',
            ),
      )
    } finally {
      working(false)
    }
  }
  const view = version ? report?.byVersion[version] : report
  const labels = zh
    ? ['画像', '推荐', '搜索', '创作', '导航']
    : ['DNA', 'Picks', 'Search', 'Board', 'Tools']
  return (
    <details className="trial-report">
      <summary>{t('跨版本反馈统计', 'Compare trial feedback')}</summary>
      <p>
        {t(
          '仅选择已获同意的反馈 JSON，可多选。每次重新统计，只在本机处理。',
          'Choose consenting participants’ JSON files together. Each selection starts a fresh, local report.',
        )}
      </p>
      <label>
        {t('选择反馈文件', 'Select feedback files')}
        <input
          type="file"
          multiple
          accept=".json,application/json"
          disabled={busy}
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? [])
            e.currentTarget.value = ''
            void read(files)
          }}
        />
      </label>
      <div role="status">{busy ? t('正在统计…', 'Processing…') : error}</div>
      {report && view && (
        <>
          <label>
            {t('统计范围', 'Scope')}
            <select value={version} onChange={(e) => select(e.target.value)}>
              {Object.entries(report.byVersion).map(([v, data]) => (
                <option key={v} value={v}>
                  {v} ({data.samples})
                </option>
              ))}
              <option value="">
                {t('全部版本', 'All versions')} ({report.samples})
              </option>
            </select>
          </label>
          <p aria-live="polite">
            {t('有效反馈', 'Samples')} {view.samples} · {t('重复', 'Duplicates')} {view.duplicates}{' '}
            · {t('自报回访', 'Self-reported returns')} {view.reportedReturn}
          </p>
          {report.crossVersionIds > 0 && (
            <p role="alert">
              {t(
                '跨版本重复编号已分开计数，请核实',
                'IDs reused across versions, counted separately. Review required',
              )}{' '}
              ({report.crossVersionIds})
            </p>
          )}
          <table>
            <thead>
              <tr>
                <th scope="col">{t('任务', 'Task')}</th>
                <th scope="col">{t('均分', 'Mean')}</th>
                <th scope="col">{t('完成率', 'Done')}</th>
                <th scope="col">{t('满意率', 'Happy')}</th>
              </tr>
            </thead>
            <tbody>
              {view.tasks.map((item, i) => (
                <tr key={item.task}>
                  <th scope="row">{labels[i]}</th>
                  <td>{item.averageRating?.toFixed(2)}</td>
                  <td>{item.completionPercent}%</td>
                  <td>{item.satisfactionPercent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {t(
              '分母为所选范围去重后的反馈份数。完成且评分至少 4 分计为满意。自报回访无法衡量第七天留存。',
              'Rates use all deduplicated responses in scope. Satisfaction requires completion and a rating of 4 or 5. Self-reports do not measure day 7 retention.',
            )}
          </p>
          <button
            type="button"
            onClick={() => {
              try {
                downloadJSON('TasteDNA-summary.json', report)
              } catch {
                warn(t('请检查下载权限。', 'Check download permissions.'))
              }
            }}
          >
            {t('导出各版及总览 JSON', 'Export all versions and totals')}
          </button>
          <button
            type="button"
            onClick={() => {
              show(null)
              warn('')
            }}
          >
            {t('清空统计', 'Clear report')}
          </button>
        </>
      )}
    </details>
  )
}
