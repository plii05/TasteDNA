'use client'
import { useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  CircleAlert,
  CircleCheck,
  History,
  Info,
  PencilLine,
  RotateCcw,
  ScanLine,
  WandSparkles,
} from 'lucide-react'
import type { Kit } from '../lib/brandTypes'
import { auditDesign, repairDesign } from '../lib/creativeAudit'
import { checkpoint, differences, revise } from '../lib/creativeHistory'
import { paletteOf, referenceKit, visibleDoc } from '../lib/creativeSeries'
import { versionLimit, type Project } from '../lib/moodProject'
import { size } from '../lib/moodTypes'
import { CreativeCanvas, useMeasure, ZipButton } from './CreativeShared'
import { Dialog } from './ui'
import './creativeDetails.css'

type Props = {
  zh: boolean
  project: Project
  peers: Project[]
  kits: Kit[]
  allowed: Set<string>
  save: (project: Project) => boolean
  edit: () => void
  close: () => void
  message: string
}

export default function CreativeDetails(props: Props) {
  if (!visibleDoc(props.project.doc, props.allowed)) {
    const title = props.zh ? '作品含有当前不可见的图片' : 'This design contains unavailable images'
    return (
      <Dialog name="cc-modal cd-modal" title={title} close={props.close}>
        <p className="cd-error">{title}</p>
      </Dialog>
    )
  }
  return <Details {...props} key={props.project.key} />
}

function Details({ zh, project, peers, kits, allowed, save, edit, close, message }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const doc = project.doc
  const title = doc.title.trim() || t('未命名作品', 'Untitled design')
  const page = size(doc.paper)
  const [history, showHistory] = useState(false)
  const [reference, choose] = useState('')
  const [selected, select] = useState<number>()
  const [label, name] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const content = useRef<HTMLDivElement>(null)
  const ctx = useMeasure()
  const series = peers.filter((p) => p.key !== project.key && visibleDoc(p.doc, allowed))
  const peer = series.find((p) => 'peer-' + p.key === reference)
  const kit = useMemo(
    () =>
      peer ? referenceKit(peer.doc, peer.doc.title) : kits.find((_, i) => 'kit-' + i === reference),
    [kits, peer, reference],
  )
  const versions = useMemo(
    () => (project.versions ?? []).filter((v) => visibleDoc(v.doc, allowed)),
    [project.versions, allowed],
  )
  const changes = useMemo(
    () => versions.map((v) => differences(doc, v.doc, zh)),
    [doc, versions, zh],
  )
  const first = changes.findIndex((list) => list.length > 0)
  const index = selected !== undefined && versions[selected] ? selected : Math.max(0, first)
  const version = versions[index]
  const diff = changes[index] ?? []
  const comparing = history && !!version
  const issues = useMemo(() => {
    const findings = auditDesign(doc, zh, kit, ctx)
    if (!peer) return findings
    // A saved kit defines ordered brand colors. A peer's palette can instead
    // contain five independent swatches, with separate paper and ink colors.
    const actual = referenceKit(doc, doc.title)
    const colors = (d: typeof doc) => paletteOf(d).join().toLowerCase()
    const same =
      kit?.colors.every((color, i) => color.toLowerCase() === actual.colors[i].toLowerCase()) &&
      colors(doc) === colors(peer.doc)
    const result = findings
      .filter((f) => f.code !== 'brand-colors')
      .map((f) =>
        f.code !== 'brand-title'
          ? f
          : {
              ...f,
              title: f.title.replace('品牌', '参照作品'),
              detail: f.detail
                .replace('品牌', '参照作品')
                .replace('Brand titles', 'Reference titles'),
            },
      )
    if (!same)
      result.push({
        code: 'peer-colors',
        level: 'info',
        fixable: false,
        title: zh ? '画布配色与参照作品不同' : 'Reference colors differ',
        detail: zh
          ? '核对两件作品的底色、标题颜色与色条。'
          : 'Compare the paper, title color and palette with the reference.',
      })
    return result
  }, [doc, zh, kit, ctx, peer])
  const fixes = issues.filter((f) => f.fixable).length
  const date = (at: number) =>
    new Date(at).toLocaleString(zh ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  const failed = message || error
  function clear() {
    setNotice('')
    setError('')
  }
  function update(action: 'save' | 'restore' | 'repair') {
    clear()
    if (message) return
    content.current?.closest('dialog')?.scrollTo({ top: 0 })
    try {
      const at = Date.now()
      if (action === 'save' && !label.trim()) return
      if (action === 'restore' && (!version || !diff.length || !visibleDoc(version.doc, allowed)))
        return
      const next =
        action === 'save'
          ? checkpoint(project, label.trim(), at)
          : action === 'restore'
            ? revise(project, version.doc, t('恢复前的草稿', 'Before restoring'), at)
            : revise(project, repairDesign(doc, kit, ctx), t('修复前的草稿', 'Before fixes'), at)
      if (next === project) {
        setNotice(t('当前稿没有变化。', 'The draft is unchanged.'))
        return
      }
      if (!save(next)) {
        setError(t('保存失败，当前稿未更改。', 'Could not save. The draft is unchanged.'))
        return
      }
      if (action === 'save') {
        select(0)
        name('')
        setNotice(t('版本已保存在本机。', 'Version saved on this device.'))
      } else {
        const kept =
          action === 'restore'
            ? next.versions?.filter((v) => visibleDoc(v.doc, allowed)).indexOf(version)
            : undefined
        select(kept)
        if (action === 'restore') name('')
        setNotice(
          action === 'restore'
            ? t(
                '已恢复所选版本，原稿已保留。',
                'Version restored. The previous draft is in history.',
              )
            : t(
                '已修复并重新检查，原稿已保留。',
                'Rechecked after fixes. The previous draft is in history.',
              ),
        )
      }
    } catch {
      setError(
        t(
          '无法保存，请检查版本名称与作品内容。',
          'Could not save. Check the version name and design.',
        ),
      )
    }
  }

  return (
    <Dialog name="cc-modal cd-modal" title={title} close={close}>
      <div className="cd-head">
        <div>
          <small>{project.groupName || t('作品详情', 'Design details')}</small>
          <h2>{title}</h2>
        </div>
        <div className="cd-tools">
          <ZipButton docs={[doc]} name={title} allowed={allowed} zh={zh} />
          <button className="cc-primary" disabled={!!message} onClick={edit}>
            <PencilLine />
            {t('继续编辑', 'Edit design')}
          </button>
        </div>
      </div>
      <div className="cd-switch">
        <button
          aria-pressed={!history}
          onClick={() => {
            showHistory(false)
            clear()
          }}
        >
          <ScanLine />
          {t('设计检查', 'Design check')}
        </button>
        <button
          aria-pressed={history}
          onClick={() => {
            showHistory(true)
            clear()
          }}
        >
          <History />
          {t('版本历史', 'Version history')}
          <span>{versions.length}</span>
        </button>
      </div>
      {failed ? (
        <p className="cd-error" role="alert">
          <CircleAlert />
          {failed}
        </p>
      ) : notice ? (
        <p className="cd-done" role="status">
          <Check />
          {notice}
        </p>
      ) : null}
      <div className="cd-grid" ref={content}>
        <div>
          <div className={'cd-art' + (comparing ? ' cd-compare' : '')}>
            <div>
              <div className="cd-caption">
                <b>{t('当前稿', 'Current draft')}</b>
                <small>
                  {page.w} × {page.h}
                </small>
              </div>
              <CreativeCanvas doc={doc} zh={zh} />
            </div>
            {comparing && (
              <div>
                <div className="cd-caption">
                  <b title={version.label}>{version.label}</b>
                  <small>
                    {size(version.doc.paper).w} × {size(version.doc.paper).h}
                  </small>
                </div>
                <CreativeCanvas doc={version.doc} zh={zh} />
              </div>
            )}
          </div>
          {comparing && (
            <div className="cd-diff">
              <div className="cd-row">
                <h3>
                  {diff.length
                    ? t('恢复后的变化', 'Changes on restore')
                    : t('与当前稿一致', 'Matches the current draft')}
                </h3>
                {diff.length > 0 && (
                  <button
                    className="cc-primary"
                    disabled={!!message}
                    onClick={() => update('restore')}
                  >
                    <RotateCcw />
                    {t('恢复此版本', 'Restore version')}
                  </button>
                )}
              </div>
              {diff.length > 0 && (
                <>
                  <ul>
                    {diff.map((line, i) => (
                      <li key={i}>
                        <ArrowRight />
                        {line}
                      </li>
                    ))}
                  </ul>
                  <small>
                    {t('恢复前会自动保留当前稿。', 'Your current draft will be kept in history.')}
                  </small>
                </>
              )}
            </div>
          )}
        </div>
        {history ? (
          <div className="cd-panel">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                update('save')
              }}
            >
              <label htmlFor="cd-label">{t('为当前稿命名', 'Name the current version')}</label>
              <div className="cd-save">
                <input
                  id="cd-label"
                  maxLength={80}
                  value={label}
                  placeholder={t('初稿', 'First draft')}
                  onChange={(e) => {
                    name(e.target.value)
                    clear()
                  }}
                />
                <button className="cc-button" disabled={!label.trim() || !!message}>
                  <BookmarkPlus />
                  {t('保存版本', 'Save version')}
                </button>
              </div>
              <small>
                {t(
                  '本机保留最近 ' + versionLimit + ' 版。重复保存同一稿件会更新名称。',
                  'Keeps the last ' +
                    versionLimit +
                    ' versions locally. Saving the same draft again updates its name.',
                )}
              </small>
            </form>
            {versions.length ? (
              <div className="cd-versions">
                {versions.map((v, i) => (
                  <button
                    key={v.at + '-' + i}
                    aria-pressed={i === index}
                    onClick={() => {
                      select(i)
                      clear()
                      if (window.matchMedia('(max-width:730px)').matches)
                        content.current?.scrollIntoView({ block: 'start' })
                    }}
                  >
                    <div>
                      <b>{v.label}</b>
                      <small>{date(v.at)}</small>
                    </div>
                    {i === index && <Check />}
                  </button>
                ))}
              </div>
            ) : (
              <div className="cd-empty">
                <History />
                <h3>{t('暂无可比较的版本', 'No versions to compare')}</h3>
                <p>
                  {t(
                    '保存一版后，随时回看并恢复这份设计。',
                    'Save a version to compare and restore it later.',
                  )}
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="cd-panel">
            <div>
              <label htmlFor="cd-style">{t('参考风格', 'Style reference')}</label>
              <select
                id="cd-style"
                value={kit ? reference : ''}
                onChange={(e) => {
                  choose(e.target.value)
                  clear()
                }}
                disabled={!series.length && !kits.length}
              >
                <option value="">{t('不指定 · 基础检查', 'None · Basic check')}</option>
                {series.length > 0 && (
                  <optgroup label={t('同系列作品', 'Same series')}>
                    {series.map((p, i) => (
                      <option key={p.key} value={'peer-' + p.key}>
                        {p.doc.title || t('作品 ', 'Design ') + (i + 1)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {kits.length > 0 && (
                  <optgroup label={t('已保存的品牌', 'Saved identities')}>
                    {kits.map((k, i) => (
                      <option key={i} value={'kit-' + i}>
                        {k.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {kit ? (
                <div className="cd-palette" role="img" aria-label={kit.colors.join(', ')}>
                  {kit.colors.map((color, i) => (
                    <span key={i} title={color} style={{ background: color }} />
                  ))}
                </div>
              ) : (
                <small>
                  {series.length || kits.length
                    ? t(
                        '可对照配色、标题字体和对齐方式。',
                        'Compare colors, title type and alignment.',
                      )
                    : t(
                        '保存品牌或新建系列后，可检查风格是否一致。',
                        'Save an identity or create a series to compare styles.',
                      )}
                </small>
              )}
            </div>
            {issues.length ? (
              <div className="cd-report">
                <div className="cd-row">
                  <h3>
                    {t('检查结果', 'Findings')} · {issues.length}
                  </h3>
                  {fixes > 0 && (
                    <button
                      className="cc-primary"
                      disabled={!!message}
                      onClick={() => update('repair')}
                    >
                      <WandSparkles />
                      {t('一键修复', 'Auto-fix')} ({fixes})
                    </button>
                  )}
                </div>
                {fixes > 0 && (
                  <small>
                    {t(
                      '仅调整可修复的字号或字色，自动保留原稿。',
                      'Only font size and text color can change. The draft stays in history.',
                    )}
                  </small>
                )}
                <ul className="cd-findings">
                  {issues.map((f, i) => (
                    <li key={i} data-level={f.level}>
                      {f.level === 'warning' ? <CircleAlert /> : <Info />}
                      <div>
                        <b>{f.title}</b>
                        {f.fixable && <em>{t('可修复', 'Fixable')}</em>}
                        <p>{f.detail}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="cd-empty">
                <CircleCheck />
                <h3>{t('未发现明显问题', 'No issues detected')}</h3>
                <p>
                  {kit
                    ? t(
                        '已检查版面，并对照配色、标题字体与对齐方式。',
                        'Checked the layout, colors, title type and alignment.',
                      )
                    : t(
                        '已检查边距、遮挡和纯色底上的文字对比度。',
                        'Checked margins, overlaps and text contrast on solid backgrounds.',
                      )}
                </p>
              </div>
            )}
            {!ctx && (
              <small>
                {t(
                  '文字换行需画布加载完成后检查。',
                  'Text wrapping is checked when the canvas is ready.',
                )}
              </small>
            )}
          </div>
        )}
      </div>
    </Dialog>
  )
}
