'use client'
import { useEffect, useRef, useState } from 'react'
import { Download, Share2, Copy, Check, Waves, Flower2 } from 'lucide-react'
import {
  caption,
  drawPrint,
  renderCard,
  type Motif,
  type Stock,
  type PrintData,
} from '../lib/stylePrint'
import { Dialog } from './ui'

export function MotifSwitch({
  zh,
  value,
  change,
}: {
  zh: boolean
  value: Motif
  change: (m: Motif) => void
}) {
  return (
    <div role="group" className="sk-switch" aria-label={zh ? '身份卡图案' : 'Print design'}>
      <button aria-pressed={value === 'tide'} onClick={() => change('tide')}>
        <Waves />
        {zh ? '山海' : 'Tides'}
      </button>
      <button aria-pressed={value === 'bloom'} onClick={() => change('bloom')}>
        <Flower2 />
        {zh ? '花序' : 'Bloom'}
      </button>
    </div>
  )
}
export function Print({ p, m }: { p: PrintData; m: Motif }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [fail, error] = useState(false)
  useEffect(() => {
    try {
      const c = ref.current?.getContext('2d')
      if (!c) throw Error()
      drawPrint(c, p, m)
      error(false)
    } catch {
      error(true)
    }
  }, [p, m])
  return (
    <>
      <canvas
        width={1440}
        height={960}
        role="img"
        ref={ref}
        hidden={fail}
        aria-label={
          (p.zh ? '用这组选图的色板绘制的' : 'A print in this selection’s colors, ') +
          (m === 'tide' ? (p.zh ? '山海版画' : 'mountains and sea') : p.zh ? '花卉版画' : 'flowers')
        }
      />
      {fail && (
        <div className="sk-placeholder">
          {p.colors.map((color) => (
            <span key={color} style={{ background: color }} />
          ))}
        </div>
      )}
    </>
  )
}
export function CopyText({ text, zh, label }: { text: string; zh: boolean; label: string }) {
  const [state, update] = useState<'ready' | 'copied' | 'manual'>('ready')
  useEffect(() => {
    if (state !== 'copied') return
    const timer = setTimeout(() => update('ready'), 2100)
    return () => clearTimeout(timer)
  }, [state])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      update('copied')
    } catch {
      update('manual')
    }
  }
  return (
    <>
      <button className="textBtn" onClick={copy} aria-live="polite">
        {state === 'copied' ? <Check /> : <Copy />}
        {state === 'copied' ? (zh ? '已复制' : 'Copied') : label}
      </button>
      {state === 'manual' && (
        <label className="sk-manual">
          {zh ? '请选中下方文字复制' : 'Select text below to copy'}
          <textarea readOnly value={text} onFocus={(e) => e.target.select()} />
        </label>
      )}
    </>
  )
}
export default function IdentityCard({
  p,
  m,
  change,
  close,
}: {
  p: PrintData
  m: Motif
  change: (m: Motif) => void
  close: () => void
}) {
  const { zh } = p
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [stock, set] = useState<Stock>('ivory')
  const [output, ready] = useState<{ url: string; file: File; share: boolean }>()
  const [failed, fail] = useState(false)
  const [message, tell] = useState('')
  const [attempt, tryAgain] = useState(0)
  useEffect(() => {
    let ended = false,
      url = ''
    ready(undefined)
    fail(false)
    tell('')
    async function make() {
      await Promise.all([
        document.fonts.load('500 52px "Cormorant Garamond"'),
        document.fonts.load('italic 500 52px "Cormorant Garamond"'),
        document.fonts.load('500 40px "DM Sans Variable"'),
      ]).catch(() => {})
      if (ended) return
      const art = document.createElement('canvas')
      art.width = 1440
      art.height = 960
      drawPrint(art.getContext('2d')!, p, m)
      const canvas = document.createElement('canvas')
      canvas.width = 1080
      canvas.height = 1440
      renderCard(canvas.getContext('2d')!, p, art, stock)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (ended) return
      if (!blob) throw Error()
      const file = new File(
        [blob],
        'TasteDNA-Style' + (p.guest ? '-Sample' : '') + '-' + m + '-' + stock + '.png',
        { type: 'image/png' },
      )
      let share = false
      try {
        share = !!navigator.share && !!navigator.canShare?.({ files: [file] })
      } catch {}
      url = URL.createObjectURL(blob)
      ready({ url, file, share })
    }
    make().catch(() => {
      if (!ended) fail(true)
    })
    return () => {
      ended = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [p, m, stock, attempt])
  const send = async () => {
    if (!output?.share) return
    try {
      await navigator.share({ files: [output.file] })
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        tell(t('无法调起分享，请保存 PNG 后分享。', 'Save the PNG to share it from your device.'))
    }
  }
  const title = t('风格身份卡', 'Style card')
  return (
    <Dialog name="sk-modal" close={close} title={title}>
      <div className="sk-paper">
        <div className="sk-preview">
          {output ? (
            <img src={output.url} alt={title + ' · ' + p.name + ' · ' + p.words.join(' / ')} />
          ) : failed ? (
            <button className="outline" onClick={() => tryAgain(attempt + 1)}>
              {t('生成失败，重试', 'Try again')}
            </button>
          ) : (
            <span role="status">{t('正在绘制…', 'Drawing…')}</span>
          )}
        </div>
      </div>
      <div className="sk-export">
        <h2>{title}</h2>
        <p>
          {t(
            '卡片只展示风格、配色和图案，不含原图、相册名或个人信息。',
            'Only your style, colors and artwork appear. No photos, album names or personal details.',
          )}
        </p>
        <MotifSwitch zh={zh} value={m} change={change} />
        <div role="group" className="sk-switch" aria-label={t('纸色', 'Paper')}>
          <button aria-pressed={stock === 'ivory'} onClick={() => set('ivory')}>
            <i style={{ background: '#f9f6ed' }} />
            {t('米白', 'Ivory')}
          </button>
          <button aria-pressed={stock === 'ink'} onClick={() => set('ink')}>
            <i style={{ background: '#171918' }} />
            {t('墨黑', 'Ink')}
          </button>
        </div>
        <div className="sk-buttons">
          {output ? (
            <a className="primary" href={output.url} download={output.file.name}>
              <Download />
              {t('保存身份卡 PNG', 'Save as PNG')}
            </a>
          ) : (
            <button className="primary" disabled>
              <Download />
              {t('保存身份卡 PNG', 'Save as PNG')}
            </button>
          )}
          {output?.share && (
            <button className="outline" onClick={send}>
              <Share2 />
              {t('分享', 'Share')}
            </button>
          )}
          <CopyText text={caption(p)} zh={zh} label={t('复制分享文案', 'Copy caption')} />
        </div>
        <p aria-live="polite">
          {message ||
            t(
              '1080 × 1440 像素 · 可长按预览图保存',
              '1080 × 1440 px · Touch and hold the preview to save',
            )}
        </p>
      </div>
    </Dialog>
  )
}
