'use client'

import { useRef, useState } from 'react'
import { Copy, Layers, Plus, Trash2, Upload } from 'lucide-react'
import { Dialog } from './ui'
import type { Art } from '../lib/engine'
import { path, extension } from '../lib/studioGallery'
import type { Mood } from '../lib/moodTypes'
import { blankDoc, fromSeries, idsOf, readFile, series, type Project } from '../lib/moodProject'
import './moodFiles.css'

type Props = {
  zh: boolean
  doc: Mood
  current: string
  list: Project[]
  pool: Art[]
  open: (doc: Mood, key?: string) => void
  forget: (id: string) => void
  saveSet: (ids: string[], name: string) => void
  close: () => void
  problem?: string
}

export default function MoodFiles({
  zh,
  doc,
  current,
  list,
  pool,
  open,
  forget,
  saveSet,
  close,
  problem,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const input = useRef<HTMLInputElement>(null)
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const blocked = !!problem || reading
  const visible = new Map(pool.map((a) => [a.id, a]))
  const selected = idsOf(doc).filter((id) => visible.has(id))
  const custom = selected.some((id) => extension(id))
  const fallback = t('未命名画布', 'Untitled')
  const name = doc.title.trim() || fallback
  const title = t('我的画布', 'My canvases')
  const date = new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

  function duplicate() {
    const suffix = t(' · 副本', ' (copy)')
    const copy = structuredClone(doc)
    copy.title = name.slice(0, 52 - suffix.length).replace(/[\uD800-\uDBFF]$/, '') + suffix
    open(copy)
  }
  async function importFile(file?: File) {
    if (!file || blocked) return
    setConfirm('')
    setError('')
    if (file.size > 256 * 1024) {
      setError(t('项目文件不能超过 256 KB。', 'Choose a project file up to 256 KB.'))
      return
    }
    setReading(true)
    let imported: Mood | null = null
    try {
      imported = readFile(await file.text())
    } catch {
      setError(t('读取失败，请重新选择文件。', 'Could not read the file. Please choose it again.'))
      return
    } finally {
      setReading(false)
    }
    // The dialog may have closed or the shelf may have changed in another tab.
    if (!input.current || input.current.disabled) return
    if (imported) open(imported)
    else
      setError(
        t(
          '项目文件无效，请选择由 TasteDNA 导出的 .tastedna.json 文件。',
          'Choose a valid .tastedna.json file exported by TasteDNA.',
        ),
      )
  }

  return (
    <Dialog name="mw-files" title={title} close={close}>
      <h2>{title}</h2>
      <p>
        {t(
          '草稿保存在此浏览器中。换设备前，请先导出项目文件。',
          'Drafts stay in this browser. Export your project before switching devices.',
        )}
      </p>
      {problem && (
        <p className="mw-files-alert" role="alert">
          {t(
            '本机存储受阻，已暂停项目操作。请关闭此窗口，先导出当前项目。',
            'Local storage is unavailable or out of date. Close this window and export your project first.',
          )}
        </p>
      )}
      <div className="mw-files-actions">
        <button
          className="mw-files-btn mw-files-primary"
          disabled={blocked}
          onClick={() => open(blankDoc(zh))}
        >
          <Plus />
          {t('新建空白画布', 'New canvas')}
        </button>
        <button className="mw-files-btn" disabled={blocked} onClick={duplicate}>
          <Copy />
          {t('复制当前', 'Duplicate')}
        </button>
        <button
          className="mw-files-btn"
          disabled={blocked}
          onClick={() => input.current?.click()}
          title=".tastedna.json · 256 KB"
        >
          <Upload />
          {reading ? t('读取中…', 'Reading…') : t('导入项目', 'Import project')}
        </button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".json,application/json"
          disabled={!!problem}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            void importFile(file)
          }}
        />
      </div>
      {error && (
        <p className="mw-files-alert" role="alert">
          {error}
        </p>
      )}

      <h3>{t('从系列新建', 'Start from a collection')}</h3>
      <div className="mw-files-series">
        {series.map((s, i) => {
          const works = s.ids
            .map((id) => visible.get(id))
            .filter((a): a is Art => !!a)
            .slice(0, 3)
          return (
            <button
              key={s.name[1]}
              disabled={blocked || !works.length}
              onClick={() => open(fromSeries(i, pool, zh))}
              title={s.caption[zh ? 0 : 1]}
            >
              <span className="mw-files-mosaic">
                {works.map((a) => (
                  <img key={a.id} src={path(a)} alt="" />
                ))}
              </span>
              <strong>{s.name[zh ? 0 : 1]}</strong>
            </button>
          )
        })}
      </div>

      <h3>
        {t('本机草稿', 'Local drafts')} · {list.length}
      </h3>
      <ul className="mw-files-list">
        {list.map((project) => {
          const active = project.key === current
          const draft = active ? doc : project.doc
          const label = draft.title.trim() || fallback
          const ids = idsOf(draft)
          const works = ids.map((id) => visible.get(id)).filter((a): a is Art => !!a)
          const deleting = !blocked && !active && project.key === confirm
          return (
            <li key={project.key}>
              <span className="mw-files-thumb" style={{ background: draft.bg }}>
                {works[0] && <img src={path(works[0])} alt="" loading="lazy" />}
              </span>
              <div className="mw-files-meta">
                <strong title={label}>{label}</strong>
                <small>{date.format(project.at)}</small>
                {works.length !== ids.length && (
                  <small>
                    {t('将打开副本，略过隐藏作品。', 'Opens a copy without hidden works.')}
                  </small>
                )}
              </div>
              {active ? (
                <span className="mw-files-current">{t('当前画布', 'Current')}</span>
              ) : (
                !deleting && (
                  <>
                    <button
                      className="mw-files-btn"
                      aria-label={t('打开 ', 'Open ') + label}
                      disabled={blocked}
                      onClick={() => open(project.doc, project.key)}
                    >
                      {t('打开', 'Open')}
                    </button>
                    <button
                      className="mw-files-trash"
                      disabled={blocked}
                      aria-label={t('删除 ', 'Delete ') + label}
                      onClick={() => setConfirm(project.key)}
                    >
                      <Trash2 />
                    </button>
                  </>
                )
              )}
              {deleting && (
                <div className="mw-files-confirm">
                  <span role="alert">
                    {t('永久删除这份草稿？', 'Permanently delete this draft?')}
                  </span>
                  <button className="mw-files-btn" onClick={() => setConfirm('')}>
                    {t('取消', 'Cancel')}
                  </button>
                  <button
                    className="mw-files-btn mw-files-danger"
                    onClick={() => {
                      setConfirm('')
                      forget(project.key)
                    }}
                  >
                    {t('确认删除', 'Delete')}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <div className="mw-files-footer">
        <p>
          {custom
            ? t(
                '扩展素材仅支持作品保存和导出。',
                'Studio additions are for designs and exports only.',
              )
            : selected.length
              ? t(
                  '仅保存图片并前往灵感板，不含布局与文字。',
                  'Opens a board with images only. Layout and text stay here.',
                )
              : t('添加图片后即可另存为灵感板。', 'Add images to save them to a board.')}
        </p>
        <button
          className="mw-files-btn"
          disabled={blocked || custom || !selected.length}
          onClick={() => saveSet(selected, name)}
        >
          <Layers />
          {t('另存为灵感板', 'Save to board')} · {selected.length}
        </button>
      </div>
    </Dialog>
  )
}
