'use client'
import { useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react'
import { Check, Heart, ImagePlus, Images, LockKeyhole, RefreshCw, X } from 'lucide-react'
import type { Art } from '../lib/engine'
import { category, path, workTitle } from '../lib/gallery'
import type { PhotoProblem } from '../lib/reference'
import { eligible } from '../lib/recipes'
import { sampleList } from '../lib/samples'
import type { VisualSource } from '../lib/visualFusion'
import { fromGallery, inspect, messages } from './readVisual'
import './visualReference.css'

const featured = ['p4572', 'l13217', 'r111654', 'n61032', 's25055', 'f4419', 'a10461', 'g141146']
const pageSize = 8
const gallery = sampleList('saved', '', '', featured, []).concat(
  sampleList('all', '', '', [], featured),
)

export function referenceChoices(positive: Art[], hidden: string[], muted: string[]) {
  return {
    gallery: eligible(gallery, hidden, muted),
    likes: eligible(
      sampleList(
        'saved',
        '',
        '',
        positive.map((a) => a.id),
        [],
      ),
      hidden,
      muted,
    ),
  }
}

type Props = {
  zh: boolean
  value?: VisualSource
  change: (v: VisualSource | undefined) => void
  hidden: string[]
  muted: string[]
  positive: Art[]
}
export default function VisualReference({ zh, value, change, hidden, muted, positive }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const picker = useRef<HTMLInputElement>(null)
  const active = useRef<AbortController | null>(null)
  const dropDepth = useRef(0)
  const [over, hover] = useState(false)
  const [busy, reading] = useState(false)
  const [error, warn] = useState<PhotoProblem>()
  const [expanded, toggle] = useState(false)
  const [favorites, favor] = useState(false)
  const [page, jump] = useState(0)
  const region = useId()
  const choices = useMemo(
    () => referenceChoices(positive, hidden, muted),
    [positive.map((a) => a.id).join(','), hidden.join(','), muted.join(',')],
  )
  const liked = favorites && choices.likes.length > 0
  const works = liked ? choices.likes : choices.gallery
  const count = Math.ceil(works.length / pageSize)
  const batch = count ? page % count : 0
  const shown = works.slice(batch * pageSize, (batch + 1) * pageSize)
  const omitted = value?.example && !choices.gallery.some((a) => a.id === value.example!.id)
  const current = omitted ? undefined : value

  function cancel() {
    active.current?.abort()
    active.current = null
    reading(false)
    warn(undefined)
  }
  // Forget private files before entering the back/forward cache. Never persist file names or bytes.
  const onChange = useRef(change)
  useEffect(() => {
    onChange.current = change
  }, [change])
  useEffect(() => {
    function clear() {
      cancel()
      onChange.current(undefined)
    }
    window.addEventListener('pagehide', clear)
    return () => {
      window.removeEventListener('pagehide', clear)
      active.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (omitted) onChange.current(undefined)
  }, [omitted])

  function selectReference(v?: VisualSource) {
    cancel()
    change(v)
    toggle(false)
  }
  async function accept(files: FileList | null) {
    if (!files?.length) return
    cancel()
    if (files.length !== 1) {
      warn('multiple')
      return
    }
    const file = files[0]
    const request = new AbortController()
    active.current = request
    reading(true)
    const photo = await inspect({ file }, request.signal).catch(() => 'decode' as const)
    if (request.signal.aborted || active.current !== request) return
    active.current = null
    reading(false)
    if (typeof photo === 'string') warn(photo)
    else {
      onChange.current(photo)
      toggle(false)
    }
  }
  function drag(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    if (!e.dataTransfer.types.includes('Files')) return
    e.dataTransfer.dropEffect = 'copy'
    if (e.type === 'dragenter') dropDepth.current++
    hover(true)
  }
  const title = current?.example
    ? workTitle(current.example, zh)
    : t('本机参考图', 'Local reference')
  const palette = current?.data.palette ?? []
  const upload = current ? t('替换图片', 'Replace image') : t('添加参考图', 'Add reference')
  return (
    <div
      className="vr33"
      data-over={over || undefined}
      onDragEnter={drag}
      onDragOver={drag}
      onDragLeave={() => {
        if (--dropDepth.current <= 0) {
          dropDepth.current = 0
          hover(false)
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        dropDepth.current = 0
        hover(false)
        void accept(e.dataTransfer.files)
      }}
    >
      <div className="vr33-row">
        <input
          ref={picker}
          type="file"
          hidden
          accept="image/jpeg,image/png,image/webp"
          aria-label={t('从设备选择一张参考图', 'Select one reference from device')}
          onChange={(e) => {
            void accept(e.currentTarget.files)
            e.currentTarget.value = ''
          }}
        />
        {current && (
          <div className="vr33-current">
            <img
              src={current.preview}
              draggable={false}
              alt={t('参考图预览', 'Reference preview')}
            />
            <div>
              <strong title={title}>{title}</strong>
              <span
                className="vr33-palette"
                role="img"
                aria-label={
                  t('参考图主色', 'Reference palette') +
                  ' · ' +
                  palette.map((x) => x.hex).join(' · ')
                }
              >
                {palette.map(({ hex, weight }, i) => (
                  <i key={i} style={{ backgroundColor: hex, flex: weight }} title={hex} />
                ))}
              </span>
            </div>
            <button
              type="button"
              className="vr33-remove"
              aria-label={t('移除参考图', 'Remove reference')}
              onClick={() => selectReference()}
            >
              <X aria-hidden />
            </button>
          </div>
        )}
        <div className="vr33-actions">
          {busy ? (
            <button className="vr33-add" type="button" onClick={cancel}>
              <X aria-hidden />
              {t('取消读取', 'Cancel loading')}
            </button>
          ) : (
            <button className="vr33-add" type="button" onClick={() => picker.current?.click()}>
              <ImagePlus aria-hidden />
              {upload}
            </button>
          )}
          {choices.gallery.length > 0 && (
            <button
              type="button"
              className="vr33-select"
              aria-expanded={expanded}
              aria-controls={expanded ? region : undefined}
              onClick={() => toggle(!expanded)}
            >
              <span className="vr33-stack" aria-hidden>
                {choices.gallery.slice(0, 3).map((a) => (
                  <img key={a.id} src={path(a)} alt="" draggable={false} />
                ))}
              </span>
              {t('选样图', 'Use sample')}
            </button>
          )}
        </div>
        <div className="vr33-note" role="status">
          {busy ? (
            t('正在本机读取图片…', 'Reading image locally…')
          ) : over ? (
            t('松开以使用这张图片', 'Drop one image here')
          ) : (
            <>
              <span>
                <LockKeyhole aria-hidden />
                {t('仅在本机处理', 'On-device only')}
              </span>
              <span>
                {t('可拖入 1 张', 'Drop one')} JPG / PNG / WebP · {t('不超过 15 MB', 'up to 15 MB')}
              </span>
            </>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="vr33-error">
          {error === 'multiple'
            ? t('每次请选择一张参考图。', 'Choose just one reference at a time.')
            : messages[error][zh ? 0 : 1]}
          {current && t('已保留原参考图。', ' Your previous reference is still selected.')}
        </p>
      )}
      {expanded && choices.gallery.length > 0 && (
        <div id={region} className="vr33-drawer">
          <div className="vr33-tabs">
            <button
              type="button"
              aria-pressed={!liked}
              onClick={() => {
                favor(false)
                jump(0)
              }}
            >
              <Images aria-hidden />
              {t('图库样图', 'Gallery')}
            </button>
            {choices.likes.length > 0 && (
              <button
                type="button"
                aria-pressed={liked}
                onClick={() => {
                  favor(true)
                  jump(0)
                }}
              >
                <Heart aria-hidden />
                {t('我喜欢的', 'My likes')} · {choices.likes.length}
              </button>
            )}
            {count > 1 && (
              <button
                type="button"
                className="vr33-refresh"
                onClick={() => jump((batch + 1) % count)}
              >
                <RefreshCw aria-hidden />
                {t('换一组', 'Next set')}
              </button>
            )}
          </div>
          <div className="vr33-grid">
            {shown.map((a) => {
              const selected = current?.example?.id === a.id
              const caption = workTitle(a, zh)
              return (
                <button
                  type="button"
                  key={a.id}
                  title={caption}
                  aria-pressed={selected}
                  aria-label={
                    t('用作参考图', 'Use as reference') +
                    ' · ' +
                    category(a.cat, zh) +
                    ' · ' +
                    caption
                  }
                  onClick={() => selectReference(fromGallery(a))}
                >
                  <img src={path(a)} alt="" draggable={false} />
                  {selected && <Check aria-hidden />}
                  <span>{caption}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
