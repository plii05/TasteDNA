'use client'
import { useEffect, useRef, useState } from 'react'
import {
  Crop,
  Grid3X3,
  ImageIcon,
  RotateCcw,
  SunMedium,
  X,
  ArrowRight,
  LockKeyhole,
} from 'lucide-react'
import { photoName } from '../lib/photoShelf'
import { ApiError } from '../lib/api'
import {
  measurementSummary,
  requestCritique,
  focusName,
  formats,
  cropArea,
  cropPhoto,
  type Format,
} from '../lib/advisorLens'
import type { PersonalPhoto } from '../lib/photoTypes'
import type { Goal } from '../lib/advisor'
import { byId } from '../lib/gallery'

export function AdvisorLens({
  photo,
  zh,
  changed,
  apply,
  original,
}: {
  photo: PersonalPhoto
  zh: boolean
  changed: boolean
  apply: (p?: PersonalPhoto) => void
  original: PersonalPhoto
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [mode, setMode] = useState<'photo' | 'thirds' | 'light' | 'crop'>('photo')
  const [format, setFormat] = useState<Format>(original.w === original.h ? '4:5' : '1:1')
  const [position, move] = useState(50)
  const [busy, wait] = useState(false)
  const [failed, error] = useState(false)
  const alive = useRef(false)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const p = mode === 'crop' ? original : photo
  const area = cropArea(p.w, p.h, format, position)
  const match = area.width === p.w && area.height === p.h
  const buttons = [
    ['photo', ImageIcon, t('照片', 'Photo')],
    ['thirds', Grid3X3, t('三分线', 'Thirds')],
    ['light', SunMedium, t('明暗', 'Light')],
    ['crop', Crop, t('试裁', 'Crop')],
  ] as const
  const id = p.id.startsWith('local-sample-') ? p.id.slice(13) : ''
  const title = id ? photoName(p, zh) : t('当前照片', 'Current photo')
  async function preview() {
    wait(true)
    error(false)
    try {
      const result = await cropPhoto(p, format, position)
      if (alive.current) {
        setMode('photo')
        apply(result)
      }
    } catch {
      if (alive.current) error(true)
    } finally {
      if (alive.current) wait(false)
    }
  }
  const ratio = p.w / p.h
  return (
    <div className="av-lens">
      <div className="av-stage">
        <div
          className="av-image"
          style={{
            width: Math.min(100, (ratio / 1.5) * 100) + '%',
            height: Math.min(100, (1.5 / ratio) * 100) + '%',
          }}
        >
          <img src={p.src} alt={title} draggable={false} />
          {mode === 'thirds' && (
            <div className="av-grid" aria-hidden>
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} />
              ))}
            </div>
          )}
          {mode === 'light' && (
            <div className="av-grid av-lights">
              {p.visual.layout.map((l, i) => {
                const value = Math.round(l * 100)
                return (
                  <span
                    key={i}
                    style={{
                      background:
                        l < 0
                          ? 'rgba(7,19,30,' + Math.min(0.83, 0.31 - l) + ')'
                          : 'rgba(252,247,233,' + Math.min(0.88, 0.52 + l) + ')',
                      color: l < 0 ? '#fff' : '#111',
                    }}
                  >
                    {value > 0 ? '+' : ''}
                    {value}
                  </span>
                )
              })}
            </div>
          )}
          {mode === 'crop' && (
            <div
              className="av-grid av-mask"
              style={{
                left: (100 * area.x) / p.w + '%',
                top: (100 * area.y) / p.h + '%',
                width: (100 * area.width) / p.w + '%',
                height: (100 * area.height) / p.h + '%',
              }}
              aria-hidden
            >
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} />
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="av-row av-caption">
        <span>
          {title}
          {id && byId[id] ? ' · ' + byId[id].credit : ''}
          {changed && mode !== 'crop' ? t(' · 裁剪试作', ' · Crop study') : ''}
        </span>
        <div className="av-modes">
          {buttons.map(([key, Icon, name]) => (
            <button
              type="button"
              key={key}
              disabled={busy}
              aria-pressed={mode === key}
              onClick={() => {
                setMode(key)
                error(false)
              }}
            >
              <Icon />
              {name}
            </button>
          ))}
        </div>
      </div>
      {mode === 'light' && (
        <p className="av-sub">
          {t(
            '每格与整张照片的平均亮度相比。+10 表示亮了全灰阶的 10%。',
            'Each tile is relative to the image average. +10 means 10% of the full gray range brighter.',
          )}
        </p>
      )}
      {mode === 'thirds' && (
        <p className="av-sub">
          {t(
            '看看最吸引你的一处落在哪个交点附近，再用「试裁」找第二种构图。',
            'Find the intersection closest to your focal point, then try another framing with Crop.',
          )}
        </p>
      )}
      {mode === 'crop' && (
        <div className="av-crop">
          <div className="av-row">
            <div className="av-modes">
              {formats.map((f) => (
                <button
                  disabled={busy}
                  key={f}
                  aria-pressed={f === format}
                  onClick={() => {
                    setFormat(f)
                    move(50)
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
            <button className="textBtn" disabled={busy} onClick={() => setMode('photo')}>
              <X />
              {t('取消', 'Cancel')}
            </button>
          </div>
          <label>
            {area.width < p.w ? t('左右移动', 'Pan horizontally') : t('上下移动', 'Pan vertically')}
            <input
              type="range"
              min="0"
              max="100"
              value={position}
              disabled={busy || match}
              onChange={(e) => move(+e.target.value)}
            />
          </label>
          <div className="av-row">
            <p className="av-sub">
              {match
                ? t('这就是原图的比例。', 'Same ratio as the original.')
                : t('从原图试裁，随时可以还原。', 'Try another crop. The original stays intact.')}
            </p>
            <button className="primary" disabled={busy || match} onClick={preview}>
              {busy ? t('分析中…', 'Analyzing…') : t('点评裁剪版', 'Review crop')}
              <ArrowRight />
            </button>
          </div>
          {failed && (
            <p role="alert">
              {t(
                '没有生成试裁图，请换个比例再试。',
                'Could not crop this photo. Try another format.',
              )}
            </p>
          )}
        </div>
      )}
      {changed && mode !== 'crop' && (
        <button className="textBtn av-undo" onClick={() => apply()}>
          <RotateCcw />
          {t('还原到原片', 'Restore original')}
        </button>
      )}
    </div>
  )
}

export function AdvisorCloud({
  photo,
  values,
  goal,
  owner,
  zh,
  login,
}: {
  photo: PersonalPhoto
  values: number[]
  goal: Goal
  owner?: string
  zh: boolean
  login: () => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [question, ask] = useState('')
  const [consent, allow] = useState(false)
  const [answer, reply] = useState('')
  const [issue, fail] = useState<number>()
  const [busy, work] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [],
  )
  async function submit() {
    if (!owner || active.current || !consent) return
    const controller = new AbortController()
    active.current = controller
    work(true)
    fail(undefined)
    reply('')
    allow(false)
    try {
      const response = await requestCritique(
        photo,
        values,
        goal,
        zh,
        owner,
        question,
        controller.signal,
        consent,
      )
      if (active.current === controller) reply(response)
    } catch (e) {
      if (active.current === controller) fail(e instanceof ApiError ? e.status : 500)
    } finally {
      if (active.current === controller) {
        work(false)
        active.current = null
      }
    }
  }
  return (
    <details className="av-cloud">
      <summary>{t('用 OpenAI 进一步点评', 'Get a second opinion from OpenAI')}</summary>
      {!owner ? (
        <button className="outline" onClick={login}>
          {t('登录后使用', 'Sign in to use')}
        </button>
      ) : (
        <>
          <p className="av-sub">
            <LockKeyhole />
            {t(
              '仅在你确认发送后，自托管服务器才会向 OpenAI 提交当前照片的缩略图（长边最多 960 像素）、点评方向、问题、语言和下列五项数值。个人笔记与相册不会随请求发出。可能产生 API 费用。',
              'Only on confirmation will your server send OpenAI a preview up to 960 px, focus, question, language and the five measurements below. Your notes and albums stay local. API charges may apply.',
            )}
          </p>
          <p>
            {focusName(goal, zh)} · {measurementSummary(values, zh)}
          </p>
          <textarea
            disabled={busy}
            aria-label={t('给模型的问题', 'Your question')}
            maxLength={240}
            value={question}
            onChange={(e) => {
              ask(e.target.value)
              allow(false)
            }}
            placeholder={t(
              '例如，如何让主体从背景中更突出？（可选）',
              'How could the subject stand out more? (optional)',
            )}
          />
          <label>
            <input
              type="checkbox"
              disabled={busy}
              checked={consent}
              onChange={(e) => allow(e.target.checked)}
            />
            {t(
              '我同意发送本次照片预览与上述内容。',
              'I agree to send this preview and the information above.',
            )}
          </label>
          <button className="primary" onClick={submit} disabled={busy || !consent}>
            {busy
              ? t('正在等待模型…', 'Waiting for response…')
              : t('发送给 OpenAI', 'Send to OpenAI')}
          </button>
          {busy && (
            <button
              className="textBtn"
              onClick={() => {
                active.current?.abort()
                active.current = null
                work(false)
              }}
            >
              {t('停止等待', 'Stop waiting')}
            </button>
          )}
          {issue && (
            <p role="alert">
              {issue === 429
                ? t('请求频繁，请稍后再试。', 'Too many requests. Please try again later.')
                : issue === 401 || issue === 403
                  ? t('账号已变化，请重新登录。', 'Your account changed. Sign in again.')
                  : t(
                      '本次没有取到云端点评，仍可查看本机分析。',
                      'Cloud review unavailable. Your on-device critique is still here.',
                    )}
            </p>
          )}
          {answer && (
            <p className="av-answer" role="status">
              {answer}
            </p>
          )}
        </>
      )}
    </details>
  )
}
