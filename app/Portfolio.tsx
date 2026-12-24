'use client'
import { useRef, useState } from 'react'
import {
  ArrowUp,
  GripVertical,
  History,
  ArrowDown,
  Check,
  Copy,
  Eye,
  Images,
  Link2,
  Pencil,
  Plus,
  Share2,
  Trash2,
  UserRound,
} from 'lucide-react'
import {
  edition,
  editionSlugs,
  featuredWorks,
  folioCode,
  folioIds,
  folioLimit,
  folioLink,
  readFolioCode,
  saveFolio,
  snapshotFolio,
  starter,
  trimDesign,
  type CollectionIndex,
  type Folio,
} from '../lib/folio'
import { byId, path } from '../lib/gallery'
import type { ProfileProps } from './Profile'
import { type Tools, Dialog } from './ui'
import WorkPicker, { Byline } from './WorkPicker'
import { Cover, CropDialog, Versions, Plates, useArrange } from './Composition'
import { moveChapter } from '../lib/composition'
import FolioView from './FolioView'
import { useBrands } from './useBrands'
import './portfolio.css'

export type FolioDraft = {
  id?: string
  value: Folio
  signed: boolean
  dirty?: boolean
  preview?: boolean
  example?: boolean
}
export function SharePanel({ value, zh }: { value: Folio; zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [status, set] = useState(''),
    [codeMode, mode] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const code = folioCode(value)
  const link = typeof location === 'undefined' ? code : folioLink(code, location.href)
  const output = codeMode ? code : link
  const signed = !!(value.name || value.bio)
  return (
    <div className="pf-share">
      <div>
        <h3>{signed ? t('包含署名', 'Includes byline') : t('匿名分享', 'Anonymous sharing')}</h3>
        <p className="pf-note">
          {t(
            '链接和分享码包含下方作品集。任何拿到的人都能查看、保存和转发。后续修改或删除不会让原链接失效。',
            'Anyone with the link or code can view, save and forward this snapshot. Editing or deleting your copy cannot revoke it.',
          )}
        </p>
      </div>
      <div>
        <div className="pf-line">
          {link !== code && (
            <button
              className="textBtn"
              onClick={() => {
                mode(!codeMode)
                set('')
              }}
            >
              {codeMode ? t('切换为链接', 'Use link') : t('切换为分享码', 'Use code')}
            </button>
          )}
          {typeof navigator !== 'undefined' && navigator.share && (
            <button
              className="textBtn"
              onClick={async () => {
                try {
                  await navigator.share({
                    title: value.title,
                    ...(output === code ? { text: code } : { url: link }),
                  })
                } catch (e) {
                  if ((e as Error).name !== 'AbortError')
                    set(t('请使用复制功能。', 'Please use Copy.'))
                }
              }}
            >
              <Share2 />
              {t('系统分享', 'Share')}
            </button>
          )}
        </div>
        <div className="pf-copy">
          <input
            ref={input}
            readOnly
            aria-label={
              output === code
                ? t('作品集分享码', 'Portfolio code')
                : t('作品集链接', 'Portfolio link')
            }
            value={output}
            onFocus={(e) => e.target.select()}
          />
          <button
            className="primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(output)
                set(t('已复制', 'Copied'))
              } catch {
                input.current?.focus()
                input.current?.select()
                set(t('请手动复制已选内容。', 'Copy the selected text manually.'))
              }
            }}
          >
            <Copy />
            {output === code ? t('复制分享码', 'Copy code') : t('复制链接', 'Copy link')}
          </button>
        </div>
        <div role="status" className="pf-note">
          {status}
        </div>
      </div>
    </div>
  )
}
function Receive({
  zh,
  open,
  close,
}: {
  zh: boolean
  open: (code: string) => void
  close: () => void
}) {
  const [source, change] = useState(''),
    [error, fail] = useState(false)
  const title = zh ? '打开好友作品集' : 'Open a portfolio'
  return (
    <Dialog title={title} name="pf-modal" close={close}>
      <h2>{title}</h2>
      <label>
        {zh ? '粘贴作品集链接或分享码' : 'Paste a link or code'}
        <input
          maxLength={4096}
          value={source}
          onChange={(e) => {
            change(e.target.value)
            fail(false)
          }}
        />
      </label>
      {error && (
        <p role="alert">
          {zh ? '无法识别，请检查是否复制完整。' : 'Invalid or incomplete link or code.'}
        </p>
      )}
      <div className="pf-end">
        <button className="outline" onClick={close}>
          {zh ? '取消' : 'Cancel'}
        </button>
        <button
          className="primary"
          disabled={!source.trim()}
          onClick={() => {
            const data = readFolioCode(source, zh)
            if (!data) return fail(true)
            open(folioCode(data))
          }}
        >
          {zh ? '打开作品集' : 'Open portfolio'}
        </button>
      </div>
    </Dialog>
  )
}
export function PublicFolio({
  tools,
  source,
  index,
  copy,
  back,
}: {
  tools: Tools
  source: string
  index: CollectionIndex
  copy: (value: Folio) => void
  back: () => void
}) {
  const z = tools.zh
  const value = readFolioCode(source, tools.zh)
  const ids = value ? folioIds(value) : []
  if (!value || index.visible(ids).length !== ids.length)
    return (
      <main className="wrap pf-missing">
        <h1>{z ? '无法显示作品集' : 'Portfolio unavailable'}</h1>
        <p>
          {value
            ? z
              ? '这份作品集包含你已隐藏或屏蔽的作品。'
              : 'This portfolio includes works you’ve filtered out.'
            : z
              ? '请检查链接或分享码是否完整。'
              : 'Check the link or code and try again.'}
        </p>
        <button className="primary" onClick={back}>
          {z ? '返回作品集' : 'Back to portfolios'}
        </button>
      </main>
    )
  return (
    <main className="wrap pf-reader">
      <div className="pf-heading">
        <h1>{z ? '分享的作品集' : 'Shared portfolio'}</h1>
        <button className="outline" onClick={() => copy({ ...value, name: '', bio: '' })}>
          <Copy />
          {z ? '用这组选图创作' : 'Remix selection'}
        </button>
      </div>
      <FolioView folio={value} tools={tools} />
    </main>
  )
}
export default function Portfolio({
  tools,
  index,
  profile,
  save,
  compose,
  draft,
  set,
  open,
  home,
}: ProfileProps & {
  draft?: FolioDraft
  set: (item: FolioDraft) => void
  open: (code: string) => void
  home: () => void
}) {
  const z = tools.zh,
    t = (cn: string, en: string) => (z ? cn : en)
  const { shelf: identities } = useBrands()
  const [brandId, chooseBrand] = useState('')
  const current: FolioDraft = draft ?? {
    value: starter(index, profile, z),
    signed: false,
    example: featuredWorks(index, profile, z).example,
  }
  const [picking, pick] = useState<number>(),
    [receiving, receive] = useState(false),
    [status, note] = useState(''),
    [drop, askDrop] = useState<number>()
  const [crop, focusPhoto] = useState<{ id: string; cover: boolean }>()
  const [history, showHistory] = useState(false)
  const saved = profile.folios.find((row) => row.id === current.id)
  const v = current.value
  const sections = v.sections.map((s) => ({ ...s, ids: index.visible(s.ids) }))
  const count = sections.reduce((n, s) => n + s.ids.length, 0)
  const omitted = folioIds(v).length - count
  const visible = trimDesign({ ...v, sections })
  const design = { value: visible, zh: z, update }
  const arrangement = useArrange(design)
  const revisions = saved && (
    <button className="textBtn" onClick={() => showHistory(true)}>
      <History />
      {t('历史版本', 'Version history')} · {saved.versions?.length ?? 0}
    </button>
  )
  const dialog = saved && history && (
    <Versions
      saved={saved}
      zh={z}
      index={index}
      close={() => showHistory(false)}
      dirty={current.dirty}
      restore={(item) => {
        set(item)
        note(t('已载入旧版，保存修改后生效。', 'Previous version loaded. Save to apply.'))
        showHistory(false)
      }}
    />
  )
  function update(patch: Partial<Folio>, signed = current.signed) {
    set({
      ...current,
      value: trimDesign({ ...v, sections, ...patch }),
      signed,
      dirty: true,
      preview: false,
      example: current.example && !patch.sections,
    })
    note('')
  }
  function chapter(i: number, patch: Partial<Folio['sections'][number]>) {
    update({ sections: sections.map((s, j) => (i === j ? { ...s, ...patch } : s)) })
  }
  function shift(i: number, j: number) {
    update({ sections: moveChapter(sections, i, j) })
  }
  const problem = !v.title.trim()
    ? t('请填写作品集标题。', 'Add a portfolio title.')
    : sections.some((s) => !s.title.trim())
      ? t('请给每章起个名字。', 'Name every chapter.')
      : sections.some((s) => !s.ids.length)
        ? t(
            '每章至少选一张作品，或移除空章节。',
            'Choose at least one work per chapter or remove empty chapters.',
          )
        : current.signed && !v.name.trim() && !v.bio.trim()
          ? t('请填写昵称或简介，也可以取消署名。', 'Enter a name or bio, or disable the byline.')
          : ''
  let value: Folio | undefined
  if (!problem) {
    try {
      value = snapshotFolio({ ...v, sections }, current.signed)
    } catch {}
  }
  const valid = value
  const full = profile.folios.length >= folioLimit
  function persist(asCopy = false) {
    if (!valid) return
    const result = saveFolio(profile, valid, asCopy ? undefined : current.id)
    save(result)
    set({
      id: asCopy ? result.folios[0].id : (current.id ?? result.folios[0].id),
      value: valid,
      signed: current.signed,
      preview: current.preview,
    })
    note(
      result === profile
        ? t('已经是最新版本', 'Already up to date')
        : t('已保存到我的主页', 'Saved to My page'),
    )
  }
  const actions = (
    <div className="pf-line">
      {current.id && !full && (
        <button className="textBtn" disabled={!valid} onClick={() => persist(true)}>
          <Copy />
          {t('另存一份', 'Save a copy')}
        </button>
      )}
      <button
        className={current.preview ? 'primary' : 'outline'}
        disabled={!valid || (!current.id && full)}
        onClick={() => persist()}
      >
        <Check />
        {current.id ? t('保存修改', 'Save edits') : t('保存作品集', 'Save portfolio')}
      </button>
      {!current.preview && (
        <button
          className="primary"
          disabled={!valid}
          onClick={() => {
            set({ ...current, value: valid!, dirty: current.dirty || !!omitted, preview: true })
            note('')
            window.scrollTo(0, 0)
          }}
        >
          <Eye />
          {t('预览与分享', 'Preview & share')}
        </button>
      )}
    </div>
  )
  const feedback = (
    <div className="pf-note" role="status">
      {status ||
        problem ||
        (!valid
          ? t('请移除文字中的控制字符。', 'Remove unsupported characters.')
          : full && !current.id
            ? t(
                '已存满 24 份，删除一份后即可保存。',
                '24 portfolios saved. Delete one to make room.',
              )
            : current.dirty
              ? t('尚未保存，刷新前请先保存。', 'Unsaved changes. Save before refreshing.')
              : '')}
    </div>
  )
  if (current.preview && valid && !omitted)
    return (
      <main className="wrap pf-reader">
        <div className="pf-heading">
          <h1>{t('分享预览', 'Share preview')}</h1>
          <div className="pf-line">
            <button
              className="textBtn"
              onClick={() => {
                set({ ...current, preview: false })
                note('')
                window.scrollTo(0, 0)
              }}
            >
              <Pencil />
              {t('返回编辑', 'Back to editor')}
            </button>
            {revisions}
            {actions}
          </div>
        </div>
        {feedback}
        {dialog}
        <SharePanel value={valid} zh={z} />
        {identities.items.length > 0 && (
          <div className="pf-line" style={{ marginBottom: 18, flexWrap: 'wrap' }}>
            <strong>{t('个人视觉品牌', 'Visual identity')}</strong>
            <button className={brandId ? 'outline' : 'primary'} onClick={() => chooseBrand('')}>
              {t('原版', 'Original')}
            </button>
            {identities.items.map(({ id, project: { kit } }) => (
              <button
                key={id}
                className={brandId === id ? 'primary' : 'outline'}
                aria-pressed={brandId === id}
                onClick={() => chooseBrand(id)}
              >
                {kit.name}
              </button>
            ))}
            <p style={{ width: '100%', fontSize: 14, color: 'var(--muted)' }}>
              {t(
                '品牌配色与字体仅用于本机预览和长图导出。分享链接保留原版。',
                'Identity colors and fonts apply to this preview and the PNG. Shared links keep the original design.',
              )}
            </p>
          </div>
        )}
        <FolioView
          folio={valid}
          tools={tools}
          brand={identities.items.find((k) => k.id === brandId)?.project.kit}
        />
      </main>
    )
  const layouts = [
    ['story', t('叙事', 'Story')],
    ['grid', t('方格', 'Grid')],
    ['film', t('胶片', 'Film')],
    ['cover', t('海报', 'Poster')],
    ['spread', t('对页', 'Spread')],
    ['mosaic', t('拼贴', 'Mosaic')],
  ] as const
  const samples = editionSlugs
    .map((slug) => ({ slug, book: edition(slug, z) }))
    .filter(({ book }) => {
      const ids = folioIds(book)
      return index.visible(ids).length === ids.length
    })
  const papers = [
    ['white', t('白纸', 'White')],
    ['sand', t('暖沙', 'Sand')],
    ['ink', t('墨黑', 'Ink')],
  ] as const
  return (
    <main className="wrap pf-editor">
      <div className="pf-heading">
        <h1>{t('作品集', 'Portfolio')}</h1>
        <div className="pf-line">
          <button className="textBtn" onClick={home}>
            <UserRound />
            {t('已存作品集', 'Saved portfolios')} · {profile.folios.length}
          </button>
          <button className="textBtn" onClick={() => receive(true)}>
            <Link2 />
            {t('打开好友作品集', 'Open a portfolio')}
          </button>
          <button
            className="outline"
            onClick={() => {
              note('')
              compose([])
            }}
          >
            <Plus />
            {t('新建', 'New')}
          </button>
        </div>
      </div>
      <div className="cmp-actions">
        <div>
          {revisions}
          {feedback}
        </div>
        {actions}
      </div>
      <div className="pf-desk">
        <div className="pf-settings">
          <label>
            {t('作品集标题', 'Portfolio title')}
            <input
              maxLength={36}
              value={v.title}
              onChange={(e) => update({ title: e.target.value })}
            />
          </label>
          <Cover {...design} edit={(id) => focusPhoto({ id, cover: true })} />
          <fieldset>
            <legend>{t('版式', 'Layout')}</legend>
            <div className="pf-choices">
              {layouts.map(([key, name]) => (
                <button
                  key={key}
                  aria-pressed={v.layout === key}
                  onClick={() => update({ layout: key })}
                >
                  <i className={'pf-shape ' + key} aria-hidden>
                    <b />
                    <b />
                    <b />
                    <b />
                  </i>
                  {name}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{t('纸色', 'Paper')}</legend>
            <div className="pf-choices">
              {papers.map(([key, name]) => (
                <button
                  key={key}
                  aria-pressed={v.paper === key}
                  onClick={() => update({ paper: key })}
                >
                  <span data-paper={key} />
                  {name}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="pf-check">
            <input
              type="checkbox"
              checked={current.signed}
              onChange={(e) => {
                const on = e.target.checked
                update(
                  on
                    ? { name: v.name || profile.name, bio: v.bio || profile.bio }
                    : { name: '', bio: '' },
                  on,
                )
              }}
            />
            {t('在作品集中显示署名和简介', 'Show name and bio')}
          </label>
          {current.signed ? (
            <Byline zh={z} name={v.name} bio={v.bio} change={(p) => update(p)} />
          ) : (
            <p className="pf-note">
              {t(
                '默认匿名。分享只包含标题、章节、选图和版式。',
                'Anonymous. Only titles, selected works and styling are included.',
              )}
            </p>
          )}
          {!!samples.length && (
            <section className="cmp-samples">
              <h3>{t('翻看样刊', 'Sample editions')}</h3>
              <div>
                {samples.map(({ slug, book }) => (
                  <a key={slug} href={'#folio/' + slug}>
                    <img src={path(byId[book.cover!])} alt="" loading="lazy" />
                    <span>{book.title}</span>
                    <small>{layouts.find((row) => row[0] === book.layout)?.[1]}</small>
                  </a>
                ))}
              </div>
            </section>
          )}
        </div>
        <div className="pf-chapters">
          <div className="pf-heading">
            <h2>{t('编排章节', 'Chapters')}</h2>
            <span className="pf-note">
              {sections.length} / 3 {t('章', 'chapters')} · {count} / 18 {t('张', 'works')}
            </span>
          </div>
          {current.example && count > 0 && (
            <p className="pf-note">
              {t('已载入示例选图，可以全部替换。', 'Sample selection loaded. Change any work.')}
            </p>
          )}
          {omitted > 0 && (
            <p className="pf-note">
              {t(
                '已略过被屏蔽的作品。保存修改会移除这些作品。',
                'Filtered works are excluded. Saving edits removes them from this portfolio.',
              )}
            </p>
          )}
          {sections.map((s, i) => (
            <section
              key={i}
              data-chapter={i}
              data-landing={arrangement.mark?.kind === 'chapter' && arrangement.mark?.section === i}
              className="pf-chapter"
            >
              <div className="pf-chapterline">
                {sections.length > 1 && (
                  <span
                    className="cmp-handle"
                    title={t('拖动章节', 'Drag chapter')}
                    onPointerDown={(e) =>
                      arrangement.hold(e, { section: i, position: 0, kind: 'chapter' })
                    }
                  >
                    <GripVertical />
                  </span>
                )}
                <input
                  aria-label={z ? '第 ' + (i + 1) + ' 章标题' : 'Chapter ' + (i + 1) + ' title'}
                  value={s.title}
                  maxLength={24}
                  placeholder={t('章节标题', 'Chapter title')}
                  onChange={(e) => chapter(i, { title: e.target.value })}
                />
                {sections.length > 1 && (
                  <>
                    <button
                      className="round"
                      aria-label={t('上移章节', 'Move chapter up')}
                      disabled={i === 0}
                      onClick={() => shift(i, i - 1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      className="round"
                      aria-label={t('下移章节', 'Move chapter down')}
                      disabled={i === sections.length - 1}
                      onClick={() => shift(i, i + 1)}
                    >
                      <ArrowDown />
                    </button>
                    <button
                      className="round"
                      aria-label={t('删除章节', 'Delete chapter')}
                      onClick={() => askDrop(i)}
                    >
                      <Trash2 />
                    </button>
                  </>
                )}
              </div>
              <Plates
                {...design}
                i={i}
                arrange={arrangement}
                edit={(id) => focusPhoto({ id, cover: false })}
                choose={() => pick(i)}
              />
              <div className="pf-heading">
                <span className="pf-note">
                  {s.ids.length === 6 && sections.length > 1
                    ? t('满章可与其他章节交换图片', 'Full chapter · drop to swap')
                    : t('拖动左上角排序，点图裁切', 'Drag the grip to reorder · tap to crop')}
                </span>
                <button className="textBtn" onClick={() => pick(i)}>
                  <Images />
                  {t('挑选作品', 'Choose works')} · {s.ids.length}/6
                </button>
              </div>
            </section>
          ))}
          {sections.length < 3 && (
            <button
              className="textBtn pf-add"
              onClick={() =>
                update({
                  sections: [...sections, { title: z ? '新章节' : 'New chapter', ids: [] }],
                })
              }
            >
              <Plus />
              {t('添加章节', 'Add chapter')}
            </button>
          )}
          {arrangement.overlay}
          {count > 3 && (
            <button className="cmp-back textBtn" onClick={() => window.scrollTo({ top: 0 })}>
              <ArrowUp />
              {t('返回保存与预览', 'Back to save & preview')}
            </button>
          )}
        </div>
      </div>
      {dialog}
      {crop && folioIds(visible).includes(crop.id) && (
        <CropDialog
          {...design}
          id={crop.id}
          startCover={crop.cover}
          close={() => focusPhoto(undefined)}
        />
      )}
      {picking !== undefined && (
        <WorkPicker
          index={index}
          zh={z}
          initial={sections[picking].ids}
          blocked={sections.flatMap((s, j) => (j === picking ? [] : s.ids))}
          close={() => pick(undefined)}
          apply={(ids) => {
            chapter(picking, { ids })
            pick(undefined)
          }}
        />
      )}
      {receiving && <Receive zh={z} open={open} close={() => receive(false)} />}
      {drop !== undefined && (
        <Dialog
          name="pf-modal"
          title={t('删除章节', 'Delete chapter')}
          close={() => askDrop(undefined)}
        >
          <h2>{t('删除章节', 'Delete chapter')}</h2>
          <p>{sections[drop].title}</p>
          <div className="pf-end">
            <button className="outline" onClick={() => askDrop(undefined)}>
              {t('取消', 'Cancel')}
            </button>
            <button
              className="primary"
              onClick={() => {
                update({ sections: sections.filter((_, i) => i !== drop) })
                askDrop(undefined)
              }}
            >
              {t('确认删除', 'Delete')}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
