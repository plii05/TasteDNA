'use client'
import { useState } from 'react'
import { api, serverOptions } from '../lib/api'
import release from '../lib/release.json'
import { tasks, times, trial } from '../lib/acceptance'
let visitId = ''
export default function ReleaseDesk({ zh }: { zh: boolean }) {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, notify] = useState('')
  const t = (cn: string, en: string) => (zh ? cn : en)
  async function check() {
    if (!serverOptions().available) {
      setStatus(
        location.protocol === 'file:'
          ? t('单文件离线版', 'Standalone offline')
          : t('静态或托管版，无自托管 API', 'No self-hosted API in this build'),
      )
      return
    }
    setBusy(true)
    setStatus(t('检查中…', 'Checking…'))
    try {
      const [v, h] = await Promise.all([
        api<typeof release>('/version'),
        api<{ status: string; version: string; images: number }>('/health'),
      ])
      setStatus(
        v.version === release.version &&
          v.api === release.api &&
          v.schema === release.schema &&
          h.status === 'ok' &&
          h.version === v.version &&
          h.images === 608
          ? t('服务就绪 · 608 张作品', 'Ready · 608 works')
          : t('版本或图库不一致，请检查部署。', 'Check version or gallery mismatch.'),
      )
    } catch {
      setStatus(
        t('连接失败，请检查网络和服务状态。', 'Could not connect. Check network and service.'),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="release50">
      <summary>
        {t('版本与体验反馈', 'Version & feedback')} · {release.version}
      </summary>
      <button type="button" disabled={busy} onClick={check}>
        {t('检查服务', 'Check service')}
      </button>{' '}
      <span role="status">{status}</span>
      <h3>{t('五项体验自评', 'Five-task self-review')}</h3>
      <p>
        {t(
          '体验后按 1（很差）到 5（很好）评分，并估计用时。关闭全部工具会重置表单。',
          'Rate each task from 1 (poor) to 5 (great) and estimate duration. Closing All tools resets this form.',
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          try {
            if (!visitId)
              visitId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
                b.toString(16).padStart(2, '0'),
              ).join('')
            const result = trial(
              visitId,
              tasks.map(([key]) => ({
                rating: Number(data.get(key)),
                duration: String(data.get(key + 'time')),
              })),
              data.has('returning'),
              data.has('consent'),
            )
            const url = URL.createObjectURL(
              new Blob([JSON.stringify(result)], { type: 'application/json' }),
            )
            const link = document.createElement('a')
            link.href = url
            link.download = 'TasteDNA-trial-' + visitId.slice(0, 8) + '.json'
            link.click()
            setTimeout(() => URL.revokeObjectURL(url), 30000)
            notify(t('已请求下载，请检查下载目录。未上传。', 'Check downloads. Nothing was sent.'))
          } catch {
            notify(t('未能导出，请检查各项。', 'Could not export. Check your answers.'))
          }
        }}
      >
        {tasks.map(([key, cn, en]) => (
          <fieldset key={key}>
            <legend>{t(cn, en)}</legend>
            <select required name={key} aria-label={t('评分', 'Rating')} defaultValue="">
              <option value="">{t('评分', 'Rating')}</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <select required name={key + 'time'} aria-label={t('用时', 'Duration')} defaultValue="">
              <option value="">{t('用时', 'Duration')}</option>
              {times.map((s, i) => (
                <option key={s} value={s}>
                  {
                    (zh
                      ? ['少于 2 分钟', '2–5 分钟', '超过 5 分钟', '未完成']
                      : ['Under 2 min', '2–5 min', 'Over 5 min', 'Incomplete'])[i]
                  }
                </option>
              ))}
            </select>
          </fieldset>
        ))}
        <label>
          <input type="checkbox" name="returning" />
          {t('过去七天我在其他日期用过本应用', 'I used this app on another day in the past week')}
        </label>
        <label>
          <input type="checkbox" required name="consent" />
          {t(
            '同意导出上述回答、版本和本页随机编号。文件仅保存在本地，分享由我决定。',
            'Export answers, version and a random page ID locally. I decide whether to share.',
          )}
        </label>
        <button type="submit">{t('导出反馈 JSON', 'Export feedback JSON')}</button>{' '}
        <span role="status">{message}</span>
      </form>
    </details>
  )
}
