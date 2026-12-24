'use client'
import { useState, useRef, useLayoutEffect } from 'react'
import { Download, FileCode2, FileJson, FileText, Images, PackageOpen, Copy } from 'lucide-react'
import { Dialog } from './ui'
import { dimensions, scenes, type Scene } from '../lib/brandTypes'
import { packBrand, type Project } from '../lib/brandStore'
import { brandCss, brandGuide } from '../lib/brandGuide'
import { brandZip } from '../lib/brandZip'
import { drawBrand } from '../lib/brandRender'

export type Materials = Map<string, HTMLImageElement>
export const sceneLabel = (s: Scene, zh: boolean) =>
  ({
    wallpaper: ['手机壁纸', 'Wallpaper'],
    social: ['社交封面', 'Social cover'],
    poster: ['海报', 'Poster'],
    portfolio: ['作品集封面', 'Portfolio cover'],
  })[s][zh ? 0 : 1]
type Source = { project: Project; zh: boolean; images: Materials }
export function paint(
  { project, zh, images }: Source,
  scene: Scene,
  limit: number,
  node?: HTMLCanvasElement,
) {
  const canvas = node ?? document.createElement('canvas')
  const [w, h] = dimensions[scene]
  const scale = Math.min(1, limit / Math.max(w, h))
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas unavailable')
  drawBrand(
    ctx,
    {
      kit: project.kit,
      copy: project.copy,
      ids: project.ids,
      scene,
      focus: project.focus[scene],
      zh,
    },
    images,
  )
  return canvas
}

export function BrandCanvas({
  project,
  scene,
  images,
  zh,
  limit,
}: {
  project: Project
  scene: Scene
  images: Materials | null
  zh: boolean
  limit: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, bad] = useState(false)
  useLayoutEffect(() => {
    if (!ref.current || !images || !project.ids.length) return
    try {
      paint({ project, zh, images }, scene, limit, ref.current)
      bad(false)
    } catch {
      bad(true)
    }
  }, [project.kit, project.ids, project.copy, project.focus[scene], scene, images, zh, limit])
  const [w, h] = dimensions[scene]
  return (
    <>
      {images && project.ids.length > 0 ? (
        <canvas
          hidden={failed}
          ref={ref}
          role="img"
          style={{ aspectRatio: w + '/' + h }}
          aria-label={sceneLabel(scene, zh) + ' · ' + project.copy.title}
        />
      ) : null}
      {failed && <small>{zh ? '预览失败' : 'Preview unavailable'}</small>}
    </>
  )
}
function send(blob: Blob, name: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  try {
    link.href = url
    link.download = name
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}
function binary(src: Source, scene: Scene, mime = 'image/png') {
  const canvas = paint(src, scene, Infinity)
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => {
        canvas.width = 1
        canvas.height = 1
        if (b) resolve(b)
        else reject(Error('No output'))
      },
      mime,
      0.95,
    ),
  )
}
function previews(src: Source) {
  const result: Partial<Record<Scene, string>> = {}
  for (const scene of scenes) {
    const canvas = paint(src, scene, 850)
    result[scene] = canvas.toDataURL('image/jpeg', 0.91)
    canvas.width = 1
  }
  return result
}
const asJson = (p: Project) => new Blob([packBrand(p)], { type: 'application/json' })
const asGuide = (s: string) => new Blob([s], { type: 'text/html;charset=utf-8' })
const asCss = (p: Project) => new Blob([brandCss(p.kit)], { type: 'text/css;charset=utf-8' })
const safeName = (project: Project) =>
  'TasteDNA-' +
  (project.kit.name
    .replace(/[^\p{L}\d _-]/gu, '')
    .trim()
    .replace(/ +/g, '-') || 'brand')
export function OutputDialog({
  project,
  images,
  zh,
  mode,
  close,
}: {
  project: Project
  images: Materials | null
  zh: boolean
  mode: 'preview' | 'guide' | 'export'
  close: () => void
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [busy, work] = useState('')
  const [status, note] = useState('')
  const [html] = useState(() => {
    if (mode !== 'guide') return ''
    try {
      return brandGuide(
        project.kit,
        project.copy,
        zh,
        images && project.ids.length ? previews({ project, zh, images }) : {},
      )
    } catch {
      return ''
    }
  })
  const src = images && project.ids.length ? { project, zh, images } : null
  const name = safeName(project)
  const scene = project.scene
  const title =
    mode === 'guide'
      ? t('视觉风格指南', 'Style guide')
      : mode === 'preview'
        ? sceneLabel(scene, zh)
        : t('导出品牌设计', 'Export designs')
  const size = dimensions[scene].join(' × ') + ' px'
  async function download(what: string) {
    if (busy) return
    work(what)
    note('')
    try {
      if (what === 'css') send(asCss(project), name + '.css')
      else if (what === 'copy') {
        await navigator.clipboard.writeText(brandCss(project.kit))
        note(t('已复制 CSS 变量。', 'CSS variables copied.'))
        return
      } else if (what === 'json') send(asJson(project), name + '.brand.json')
      else if (what === 'guide') {
        const guide = html || brandGuide(project.kit, project.copy, zh, src ? previews(src) : {})
        send(asGuide(guide), name + '-guide.html')
      } else if (src) {
        if (what === 'zip') {
          const entries: { name: string; data: Blob }[] = []
          for (const s of scenes) {
            note(t('正在导出', 'Rendering ') + ' ' + sceneLabel(s, zh) + '…')
            entries.push({ name: s + '.png', data: await binary(src, s) })
          }
          entries.push(
            { name: 'brand.json', data: asJson(project) },
            { name: 'brand.css', data: asCss(project) },
            {
              name: 'guide.html',
              data: asGuide(brandGuide(project.kit, project.copy, zh, previews(src))),
            },
          )
          send(await brandZip(entries), name + '.zip')
        } else {
          const png = what === 'png'
          send(
            await binary(src, scene, png ? 'image/png' : 'image/jpeg'),
            name + '-' + scene + (png ? '.png' : '.jpg'),
          )
        }
      } else throw Error('No preview')
      note(t('已开始下载。', 'Download started.'))
    } catch {
      note(
        what === 'copy'
          ? t('复制不可用，可直接下载 CSS。', 'Copy unavailable. Download the CSS file instead.')
          : t(
              '导出失败，请尝试单独下载或重新加载图片。',
              'Export failed. Retry a single item or reload images.',
            ),
      )
    } finally {
      work('')
    }
  }
  const formats = [
    ['png', 'PNG', Images],
    ['jpg', 'JPEG', Images],
    ['guide', t('风格指南', 'Guide'), FileText],
    ['json', t('可编辑工程', 'Project JSON'), FileJson],
    ['css', t('样式文件', 'CSS file'), FileCode2],
    ['copy', t('复制 CSS', 'Copy CSS'), Copy],
  ] as const
  return (
    <Dialog
      name={'bi-modal bi-out bi-' + mode}
      title={title}
      close={() => {
        if (!busy) close()
      }}
    >
      <div className="bi-row bi-out-head">
        <h2>{title}</h2>
        {mode !== 'export' && (
          <button
            className="bi-dark"
            disabled={!!busy || (mode === 'preview' && !src)}
            onClick={() => download(mode === 'preview' ? 'png' : 'guide')}
          >
            <Download />
            {mode === 'preview' ? t('保存 PNG', 'Save PNG') : t('下载指南', 'Save guide')}
          </button>
        )}
      </div>
      {mode === 'guide' ? (
        html ? (
          <iframe sandbox="" title={title} srcDoc={html} />
        ) : (
          <p role="alert">{t('无法生成指南。', 'Guide unavailable.')}</p>
        )
      ) : mode === 'preview' ? (
        <div className="bi-enlarged">
          <BrandCanvas {...{ project, scene, zh, images }} limit={2000} />
        </div>
      ) : (
        <>
          <div className="bi-file">
            <div className="bi-mini">
              <BrandCanvas {...{ project, scene, zh, images }} limit={310} />
            </div>
            <div>
              <strong>
                {sceneLabel(scene, zh)} · {project.kit.name}
              </strong>
              <small>{size}</small>
            </div>
          </div>
          <button
            disabled={!src || !!busy}
            className="bi-dark bi-wide"
            onClick={() => download('zip')}
          >
            <PackageOpen />
            {busy === 'zip'
              ? t('正在打包…', 'Packaging…')
              : t('下载整套品牌素材 ZIP', 'Download full kit ZIP')}
          </button>
          <p>
            {t(
              '包含四张原尺寸 PNG、带样图的 HTML 指南、CSS 变量和可重新导入的 JSON 工程。',
              'Includes four full-size PNGs, an illustrated HTML guide, CSS variables and editable JSON.',
            )}
          </p>
          <div className="bi-files">
            {formats.map(([key, label, Icon]) => (
              <button
                className="bi-line"
                key={key}
                onClick={() => download(key)}
                disabled={
                  !!busy ||
                  (!src && ['png', 'jpg'].includes(key)) ||
                  (!project.ids.length && key === 'json')
                }
              >
                <Icon />
                {label}
              </button>
            ))}
          </div>
          <p>
            {t(
              'PNG 和 JPEG 只导出当前画面。工程与指南包含你填写的文字和署名，分享前请核对。',
              'PNG and JPEG export the current scene only. Review titles and bylines before sharing your guide or project.',
            )}
          </p>
        </>
      )}
      {status && (
        <p className="bi-status" role="status">
          {status}
        </p>
      )}
    </Dialog>
  )
}
