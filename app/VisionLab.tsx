'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Download, ImagePlus, LockKeyhole, ScanEye, X } from 'lucide-react'
import { importPhoto } from '../lib/photoVault'
import type { PersonalPhoto } from '../lib/photoTypes'
import { estimateStyle } from '../lib/advisorModel'
import { axisNames } from '../lib/photoInsights'
import { ApiError } from '../lib/api'
import {
  localVision,
  providerName,
  requestVision,
  visionFields,
  visionLimit,
  type VisionGoal,
  type VisionProvider,
  type VisionReport,
} from '../lib/vision'
import './vision.css'

type Props = {
  zh: boolean
  current?: PersonalPhoto
  target?: number[]
  provider?: VisionProvider
  owner?: string
  login: () => void
}

export default function VisionLab({ zh, current, target, provider, owner, login }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [photos, setPhotos] = useState<PersonalPhoto[]>(current ? [current] : [])
  const [goal, setGoal] = useState<VisionGoal>('overview')
  const [question, setQuestion] = useState('')
  const [personal, setPersonal] = useState(false)
  const [cache, setCache] = useState(false)
  const [consent, setConsent] = useState(false)
  const [report, setReport] = useState<VisionReport>()
  const [issue, setIssue] = useState('')
  const [busy, setBusy] = useState<'upload' | 'model'>()
  const upload = useRef<HTMLInputElement>(null)
  const active = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [],
  )
  const name = provider ? providerName(provider) : ''
  const goals = {
    overview: t('综合分析', 'Overview'),
    photo: t('摄影点评', 'Photography'),
    design: t('设计作品', 'Design'),
    reference: t('参考图研究', 'Reference study'),
  }
  const labels = zh
    ? ['构图', '色彩', '光影', '材质与纹理', '情绪', '视觉风格']
    : ['Composition', 'Color', 'Lighting', 'Material & texture', 'Mood', 'Visual style']

  function reset() {
    setConsent(false)
    setReport(undefined)
    setIssue('')
  }

  async function add(files: File[]) {
    if (!files.length || active.current) return
    if (files.length > visionLimit - photos.length) {
      setIssue(t('一组最多 4 张，请减少选图。', 'A set can contain up to four images.'))
      return
    }
    reset()
    const controller = new AbortController()
    active.current = controller
    setBusy('upload')
    try {
      const next = [...photos]
      for (const file of files) {
        const photo = await importPhoto(file, controller.signal)
        if (!next.some((p) => p.src === photo.src)) next.push(photo)
      }
      if (active.current === controller) {
        setPhotos(next)
        if (next.length === photos.length)
          setIssue(t('已跳过重复图片。', 'Duplicate images skipped.'))
      }
    } catch {
      if (active.current === controller)
        setIssue(
          t(
            '未加入这批图片，请检查 JPG、PNG、WebP 格式、15 MB 大小和尺寸。',
            'No images added. Check JPG, PNG or WebP format, 15 MB limit and dimensions.',
          ),
        )
    } finally {
      if (active.current === controller) {
        active.current = null
        setBusy(undefined)
      }
    }
  }

  async function analyze() {
    if (!owner || !provider || !consent || !photos.length || active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy('model')
    reset()
    try {
      const result = await requestVision(
        photos,
        goal,
        zh,
        question,
        personal && target ? target : null,
        consent,
        cache,
        owner,
        provider,
        controller.signal,
      )
      if (active.current === controller) setReport(result)
    } catch (error) {
      if (active.current === controller) {
        const code = error instanceof ApiError ? error.status : 0
        const message =
          code === 429
            ? t('调用额度已达上限，请稍后再试。', 'Call limit reached; try again later.')
            : code === 409
              ? t(
                  '模型服务商已更改，请刷新页面并重新确认。',
                  'Provider changed; refresh and confirm again.',
                )
              : code === 401 || code === 403
                ? t('登录或授权已失效，请核对账号。', 'Check your sign-in and authorization.')
                : t(
                    '模型未返回有效报告或服务暂不可用。',
                    'The provider is unavailable or returned an invalid report.',
                  )
        setIssue(message + t(' 本机比较仍可使用。', ' Local comparison is still available.'))
      }
    } finally {
      if (active.current === controller) {
        active.current = null
        setBusy(undefined)
      }
    }
  }

  function cancel() {
    active.current?.abort()
    active.current = null
    setBusy(undefined)
    setIssue(
      t(
        busy === 'upload' ? '已取消读取图片。' : '已停止等待。已发送的模型请求仍可能计费。',
        busy === 'upload'
          ? 'Image import cancelled.'
          : 'Stopped waiting. A submitted provider call may still be billed.',
      ),
    )
  }

  function download() {
    if (!report) return
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'TasteDNA-vision-report.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <details className="av-section vision-lab">
      <summary>
        <ScanEye />
        <div>
          <h2>{t('多模态视觉分析', 'Multimodal vision lab')}</h2>
          <p>
            {t(
              '对照 1–4 张图片，查看本机画面特征和可选 AI 点评。',
              'Compare 1–4 images, with local visual measurements and optional AI critique.',
            )}
          </p>
        </div>
        <ChevronDown className="vision-chevron" aria-hidden="true" />
      </summary>
      <div className="vision-toolbar">
        <input
          ref={upload}
          type="file"
          hidden
          multiple
          accept="image/jpeg,image/png,image/webp"
          aria-label={t('添加对照图片', 'Add comparison images')}
          onChange={(e) => {
            void add(Array.from(e.currentTarget.files ?? []))
            e.currentTarget.value = ''
          }}
        />
        <button
          className="outline"
          disabled={!!busy || photos.length >= visionLimit}
          onClick={() => upload.current?.click()}
        >
          <ImagePlus /> {t('添加照片或设计作品', 'Add photos or designs')} · {photos.length}/
          {visionLimit}
        </button>
        {current && !photos.some((p) => p.src === current.src) && photos.length < visionLimit && (
          <button
            className="textBtn"
            disabled={!!busy}
            onClick={() => {
              reset()
              setPhotos([...photos, current])
            }}
          >
            {t('加入当前点评图', 'Add current image')}
          </button>
        )}
        <button
          className="textBtn"
          disabled={!!busy || !photos.length}
          onClick={() => {
            reset()
            setPhotos([])
          }}
        >
          {t('清空', 'Clear')}
        </button>
      </div>
      {!photos.length ? (
        <p className="vision-muted">
          {t('请选择图片开始本机比较。', 'Choose images to start a local comparison.')}
        </p>
      ) : (
        <div className="vision-images" aria-label={t('本机图像比较', 'Local image comparison')}>
          {photos.map((p, i) => {
            const local = localVision(p)
            const style = estimateStyle(p.visual, zh)
            return (
              <article className="vision-photo" key={p.id + i}>
                <div className="vision-preview">
                  <img src={p.src} alt={t('图片 ', 'Image ') + (i + 1)} />
                  <button
                    className="round"
                    disabled={!!busy}
                    aria-label={t('移除图片 ', 'Remove image ') + (i + 1)}
                    onClick={() => {
                      reset()
                      setPhotos(photos.filter((_, j) => j !== i))
                    }}
                  >
                    <X />
                  </button>
                </div>
                <h3>
                  {t('图片 ', 'Image ')}
                  {i + 1}
                </h3>
                <div className="vision-palette" aria-label={t('本机配色', 'Local palette')}>
                  {local.palette.map((c, j) => (
                    <span key={j} title={c.hex} style={{ background: c.hex, flex: c.weight }} />
                  ))}
                </div>
                <dl className="vision-measures">
                  {axisNames(zh).map((axis, j) => (
                    <div key={axis}>
                      <dt>{axis}</dt>
                      <dd>
                        {local.axes[j]}
                        <span>
                          <i style={{ width: local.axes[j] + '%' }} />
                        </span>
                      </dd>
                    </div>
                  ))}
                </dl>
                <p>
                  <strong>{style.title}</strong> · {style.detail}
                </p>
              </article>
            )
          })}
        </div>
      )}
      <p className="vision-muted">
        {t(
          '上方是馆藏相对百分位、实测配色与本机风格估计，不代表作品质量，也不识别物体或真实材质。',
          'Above: collection-relative percentiles, measured colors and local style estimates, not quality scores or object/material recognition.',
        )}
      </p>
      <section className="vision-remote">
        <h3>{t('AI 结构化点评', 'AI structured critique')}</h3>
        {!provider ? (
          <p>
            {t(
              '本版本继续提供本机比较。自托管服务启用多模态模型后可使用云端点评；静态及离线版不会尝试访问外部模型。',
              'Local comparison remains available. Enable a vision model on the self-hosted server for AI critique. Static and offline builds never contact a model.',
            )}
          </p>
        ) : !owner ? (
          <button className="outline" onClick={login}>
            {t('登录后使用 ', 'Sign in to use ')}
            {name}
          </button>
        ) : (
          <fieldset disabled={!!busy || !photos.length}>
            <legend>{name}</legend>
            <label>
              {t('分析用途', 'Purpose')}
              <select
                value={goal}
                onChange={(e) => {
                  reset()
                  setGoal(e.target.value as VisionGoal)
                }}
              >
                {Object.entries(goals).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('具体问题（可选）', 'Specific question (optional)')}
              <textarea
                value={question}
                maxLength={240}
                onChange={(e) => {
                  reset()
                  setQuestion(e.target.value)
                }}
                placeholder={t(
                  '例如：如何统一这几张作品的色彩和构图？',
                  'How might I unify the colors and composition across these images?',
                )}
              />
            </label>
            {target && (
              <label className="vision-check">
                <input
                  type="checkbox"
                  checked={personal}
                  onChange={(e) => {
                    reset()
                    setPersonal(e.target.checked)
                  }}
                />
                {t(
                  '附上我的八维审美偏好（仅数值），获得个性化建议。',
                  'Include my eight preference values for personalized suggestions.',
                )}
              </label>
            )}
            <label className="vision-check">
              <input
                type="checkbox"
                checked={cache}
                onChange={(e) => {
                  reset()
                  setCache(e.target.checked)
                }}
              />
              {t(
                '允许服务端将本次报告缓存 5 分钟（内存、同一账号，不保存照片）。',
                'Allow a five-minute, same-account, in-memory report cache; no image storage.',
              )}
            </label>
            <p className="vision-muted">
              <LockKeyhole /> {t('同意后，服务器会向 ', 'With consent, your server sends ')}
              {name}
              {t(
                ' 发送所选照片的 JPEG 预览（最长边 960）、用途、问题、语言及可选偏好数值。可能产生 API 费用；服务商可能保留数据。本站不保存影像或问题，只记录用量计数。',
                ' JPEG previews (up to 960 px), purpose, question, language and optional preference values. Charges may apply; provider retention policies apply. The site stores usage counts, not images or questions.',
              )}
            </p>
            <label className="vision-check">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              {t(
                '我有权提交这些图片，并同意本次发送。',
                'I have permission to submit these images and agree to this upload.',
              )}
            </label>
            <button
              className="primary"
              disabled={!consent || !!busy}
              onClick={() => void analyze()}
            >
              {t('发送并生成报告', 'Send and generate report')}
            </button>
          </fieldset>
        )}
        {busy && (
          <div role="status" className="vision-toolbar">
            <span>
              {busy === 'upload'
                ? t('正在读取图片…', 'Reading images…')
                : t('等待多模态模型…', 'Waiting for vision model…')}
            </span>
            <button className="textBtn" onClick={cancel}>
              {t('取消', 'Cancel')}
            </button>
          </div>
        )}
        {issue && (
          <p role="alert" className="av-alert">
            {issue}
          </p>
        )}
        {report && (
          <div className="vision-report" aria-live="polite">
            <div className="vision-toolbar">
              <h3>
                {t('模型报告', 'Model report')} · {providerName(report.provider)} / {report.model}
              </h3>
              <button className="outline" onClick={download}>
                <Download /> {t('导出 JSON', 'Export JSON')}
              </button>
            </div>
            <p className="vision-muted">
              {report.cached
                ? t('缓存命中；本次未调用模型。', 'Cache hit; no provider call made.')
                : t(
                    'AI 生成的观察与建议，可能有误，请结合原图判断。',
                    'AI-generated observations may be inaccurate; verify against the images.',
                  )}
            </p>
            <div className="vision-images">
              {report.report.images.map((row) => (
                <article className="vision-photo" key={row.number}>
                  <h3>
                    {t('图片 ', 'Image ')}
                    {row.number}
                  </h3>
                  <dl className="vision-fields">
                    {visionFields.map((field, i) => (
                      <div key={field}>
                        <dt>{labels[i]}</dt>
                        <dd>{row[field]}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="vision-tags">
                    {row.tags.map((tag, i) => (
                      <span key={i}>{tag}</span>
                    ))}
                  </div>
                  <p>
                    <strong>{t('优势', 'Strengths')}</strong> {row.strengths}
                  </p>
                  <p>
                    <strong>{t('修改建议', 'Suggestions')}</strong> {row.suggestions}
                  </p>
                  {row.preference && (
                    <p>
                      <strong>{t('偏好对照', 'Preference comparison')}</strong> {row.preference}
                    </p>
                  )}
                </article>
              ))}
            </div>
            {report.report.comparison && (
              <div>
                <h3>{t('多图对照', 'Cross-image comparison')}</h3>
                <p>{report.report.comparison}</p>
              </div>
            )}
            <div className="vision-usage">
              <h3>{t('调用与估算费用', 'Usage & estimated cost')}</h3>
              <p>
                {t('本次输入 / 输出 token：', 'This request input / output tokens: ')}
                {report.usage.input_tokens ?? '—'} / {report.usage.output_tokens ?? '—'}
                {' · '}
                {report.usage.estimated_usd === null
                  ? t('尚无费用估算', 'Cost unknown')
                  : '$' + report.usage.estimated_usd.toFixed(6)}
              </p>
              <p>
                {t('今日 UTC · 同账号、同模型：', 'Today UTC · same account and model: ')}
                {report.daily.calls} {t('次调用', 'calls')} · {report.daily.failed}{' '}
                {t('失败', 'failed')} · {report.daily.cache_hits} {t('缓存命中', 'cache hits')} ·{' '}
                {t('已估算部分', 'estimated portion')} ${report.daily.estimated_usd.toFixed(6)} ·{' '}
                {report.daily.unknown_cost_calls} {t('次费用未知', 'calls with unknown costs')}
              </p>
              <p className="vision-muted">
                {t(
                  '费用按管理员配置的标准费率估算，非账单；失败请求也可能收费。',
                  'Costs use configured standard rates, not actual billing; failures may incur charges.',
                )}
              </p>
            </div>
          </div>
        )}
      </section>
    </details>
  )
}
