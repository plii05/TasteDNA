'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Link2, Share2 } from 'lucide-react'
import type { Book } from '../lib/book'
import { pageCount, pageTitle } from '../lib/bookPages'
import { editionKey, editionUrl, printableCopy } from '../lib/bookShare'
import { byId, path } from '../lib/gallery'
import { readerPhoto } from '../lib/reader'
import { Dialog } from './ui'
import './bookShare.css'

type ShareProps = { book: Book; zh: boolean; index: number; sample?: string; close: () => void }

export function ShareSheet({ book, zh, index, sample, close }: ShareProps) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [fromHere, setPage] = useState(index > 0)
  const [text, include] = useState(true)
  const [result, setResult] = useState<{ content: Book; key: string }>()
  const [status, setStatus] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const offline = !['https:', 'http:'].includes(location.protocol)
  const copy = useMemo(() => printableCopy(book, index, text), [book, index, text])
  const selected = fromHere ? copy.index : 0
  const photo = readerPhoto(copy.book, selected) ?? copy.book.cover.ids[0]
  const title = copy.book.cover.title.trim() || t('灵感画册', 'Photo book')
  const href =
    !offline && result?.content === copy.book && result.key
      ? editionUrl(location.href, result.key, selected, zh)
      : ''
  const error = result?.content === copy.book && !result.key
  const canShare = !!href && typeof navigator.share === 'function'
  useEffect(() => {
    let current = true
    if (!offline) {
      const promise = sample ? Promise.resolve(sample) : editionKey(copy.book)
      void promise
        .catch(() => '')
        .then((key) => {
          if (current) setResult({ content: copy.book, key })
        })
    }
    return () => {
      current = false
    }
  }, [copy, sample, offline])

  async function share(native: boolean) {
    if (!href) return
    try {
      if (native) await navigator.share({ title, url: href })
      else await navigator.clipboard.writeText(href)
      if (input.current?.value === href) setStatus(native ? 'sent' : 'copied')
    } catch (err) {
      if ((err as Error).name === 'AbortError' || input.current?.value !== href) return
      input.current.focus()
      input.current.select()
      setStatus('manual')
    }
  }
  return (
    <Dialog name="bs-panel" title={t('分享画册', 'Share book')} close={close}>
      <h2>{t('分享画册', 'Share book')}</h2>
      <div className="bs-summary">
        <img src={path(byId[photo])} alt="" />
        <div>
          <strong>{title}</strong>
          <p>
            {t('只读', 'Read-only')} · {pageCount(copy.book)} {t('页', 'pages')}
          </p>
          <p>
            {t('从第 ', 'Open on page ')}
            {selected + 1}
            {t(' 页', '')} · {pageTitle(copy.book, zh, selected)}
          </p>
        </div>
      </div>
      {offline ? (
        <p>
          {t(
            '离线版可通过画册选项导出 JSON，或将 PDF 发给朋友。生成链接请使用在线版。',
            'Use Book options to export JSON, or send a PDF. Links require the web version.',
          )}
        </p>
      ) : (
        <>
          {index > 0 && (
            <div className="bs-segment" role="group" aria-label={t('打开位置', 'Start page')}>
              <button
                aria-pressed={!fromHere}
                onClick={() => {
                  setPage(false)
                  setStatus('')
                }}
              >
                {t('从封面开始', 'From cover')}
              </button>
              <button
                aria-pressed={fromHere}
                disabled={copy.index === 0}
                onClick={() => {
                  setPage(true)
                  setStatus('')
                }}
              >
                {t('从当前页开始', 'Current page')}
              </button>
            </div>
          )}
          {!sample && (
            <label className="bs-check">
              <input
                type="checkbox"
                checked={text}
                onChange={(e) => {
                  const active = e.target.checked
                  include(active)
                  if (!active && index === 1 && book.intro.trim()) setPage(false)
                  setStatus('')
                }}
              />
              {t(
                '包含书名、副标题、序言和图注',
                'Include title, subtitle, introduction and captions',
              )}
            </label>
          )}
          <p className="bs-help">
            {sample
              ? t(
                  '任何人都可通过链接阅读整本样册，另存副本后可自行编辑。',
                  'Anyone with the link can read the entire sample and save a separate copy.',
                )
              : t(
                  '链接内含整本画册的快照。持有者可阅读和另存副本，发出后无法撤回，也不会随编辑更新。灵感板备注和偏好不会分享。',
                  'Anyone with the link can read and copy this entire snapshot. It cannot be revoked and won’t reflect later edits. Board notes and preferences stay private.',
                )}
          </p>
          {error ? (
            <p role="alert">
              {t(
                '无法生成链接，请导出画册文件。',
                'Could not create a link. Export the book file instead.',
              )}
            </p>
          ) : (
            <>
              <label className="bs-link">
                <Link2 aria-hidden />
                <input
                  ref={input}
                  aria-label={t('画册只读链接', 'Read-only link')}
                  value={href}
                  readOnly
                  onFocus={(e) => e.target.select()}
                  onClick={(e) => e.currentTarget.select()}
                />
              </label>
              {href.length > 2000 && (
                <p className="bs-help">
                  {t(
                    '链接较长，部分应用可能截断。可以去掉文字或导出 PDF。',
                    'Some apps truncate long links. Omit text or send a PDF if needed.',
                  )}
                </p>
              )}
              <div className="bs-actions">
                <button className="primary" disabled={!href} onClick={() => void share(false)}>
                  {status === 'copied' ? (
                    <>
                      <Check />
                      {t('已复制链接', 'Link copied')}
                    </>
                  ) : (
                    <>
                      <Copy />
                      {t('复制链接', 'Copy link')}
                    </>
                  )}
                </button>
                {canShare && (
                  <button className="outline" onClick={() => void share(true)}>
                    <Share2 />
                    {t('系统分享', 'Share via…')}
                  </button>
                )}
              </div>
              <div role="status">
                {status === 'manual'
                  ? t('请复制上方已选中的完整链接。', 'Copy the full selected link above.')
                  : status === 'copied'
                    ? t('现在可以将链接发给朋友了。', 'The link is ready to send.')
                    : ''}
              </div>
            </>
          )}
        </>
      )}
    </Dialog>
  )
}
