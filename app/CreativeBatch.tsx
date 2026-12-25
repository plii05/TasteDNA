'use client'
import { useState } from 'react'
import { Check, ImagePlus, ListChecks, Layers } from 'lucide-react'
import { byId, path, workTitle } from '../lib/studioGallery'
import type { Art } from '../lib/engine'
import type { Mood } from '../lib/moodTypes'
import type { Kit } from '../lib/brandTypes'
import { designSeries, makeDesign, templates, type Template } from '../lib/creativeTemplates'
import { referenceKit, defaultName } from '../lib/creativeSeries'
import { auditDesign } from '../lib/creativeAudit'
import { Dialog } from './ui'
import BrandPicker from './BrandPicker'
import { CreativeCanvas, ZipButton, kinds, ratio, useMeasure } from './CreativeShared'

export type Recipe = { selected: Template[]; ids: string[]; kit?: Kit; caption?: string }
type Props = {
  zh: boolean
  pool: Art[]
  allowed: Set<string>
  recipe: Recipe
  kits: Kit[]
  save: (name: string, docs: Mood[]) => void
  close: () => void
  message: string
}
export default function CreativeBatch({
  zh,
  pool,
  allowed,
  recipe,
  kits,
  save,
  close,
  message,
}: Props) {
  const t = (a: string, b: string) => (zh ? a : b),
    l = zh ? 0 : 1
  const first = recipe.selected[0]
  const [selected, choose] = useState(recipe.selected),
    [ids, replace] = useState(recipe.ids)
  const [picker, show] = useState(false),
    [focus, view] = useState(first.id)
  const [title, rename] = useState(recipe.caption || first.title[l]),
    [subtitle, caption] = useState(recipe.caption ? '' : first.subtitle[l])
  const [style, assign] = useState(
    recipe.kit ? 'initial' : selected.length === 1 ? 'original' : 'shared',
  )
  const [rotate, turn] = useState(true)
  const index = Math.max(
    0,
    selected.findIndex((s) => s.id === focus),
  )
  const current = selected[index]
  const primary = makeDesign(selected[0], { ids, zh })
  const kit =
    style === 'shared'
      ? referenceKit(primary, selected[0].name[l])
      : style === 'initial'
        ? recipe.kit
        : style === 'original'
          ? undefined
          : kits[Number(style)]
  const name = defaultName(title.trim() || first.title[l], zh)
  const docs = designSeries({ selected, ids, zh, title: name, subtitle, kit, rotate }).map(
    (doc, i) => ({
      ...doc,
      title:
        selected.length === 1
          ? name
          : defaultName(
              name.slice(0, 34).replace(/[\uD800-\uDBFF]$/, '') +
                ' · ' +
                kinds[selected[i].kind][l] +
                ' ' +
                String(i + 1).padStart(2, '0'),
              zh,
            ),
    }),
  )
  const ctx = useMeasure()
  const reviews = docs.map((doc) => auditDesign(doc, zh, kit, ctx))
  const findings = reviews[index],
    total = reviews.flat().length
  function toggle(item: Template) {
    const seen = selected.includes(item)
    if (seen && selected.length === 1) return
    const next = seen ? selected.filter((s) => s !== item) : [...selected, item]
    if (!seen) view(item.id)
    else if (focus === item.id) view(next[0].id)
    choose(next)
  }
  if (picker)
    return (
      <BrandPicker
        simple
        zh={zh}
        pool={pool}
        ids={ids}
        close={() => show(false)}
        apply={(next) => {
          replace(next)
          show(false)
        }}
      />
    )
  const heading = t('创建系列', 'Create series')
  return (
    <Dialog name="cc-modal cc-batch" title={heading} close={close}>
      <h2>{heading}</h2>
      <div className="cc-split">
        <section className="cc-live">
          <CreativeCanvas doc={docs[index]} zh={zh} />
          <div className="cc-proof">
            <b>{current.name[l]}</b>
            <span>
              {kinds[current.kind][l]} · {ratio(current.kind)}
            </span>
            <span>
              {index + 1} / {docs.length}
            </span>
          </div>
          <div className="cc-frames">
            {selected.map((item, i) => (
              <button
                key={item.id}
                title={item.name[l]}
                aria-label={t('预览', 'Preview') + ' · ' + item.name[l]}
                aria-pressed={i === index}
                onClick={() => view(item.id)}
              >
                {String(i + 1).padStart(2, '0')}
                {!!reviews[i].length && <i />}
              </button>
            ))}
          </div>
          <div className="cc-review" role="status">
            <ListChecks />
            {!ctx ? (
              t('正在检查排版…', 'Checking layout…')
            ) : total ? (
              <button onClick={() => view(selected[reviews.findIndex((r) => r.length)].id)}>
                {zh ? '有 ' + total + ' 项建议，查看首项' : total + ' suggestions · See first'}
              </button>
            ) : (
              t('整组检查完成，未发现明显排版问题', 'No layout issues detected across the series')
            )}
          </div>
          {findings.length > 0 && (
            <p className="cc-help">
              {findings[0].detail}{' '}
              {t('保存后可逐项检查和修复。', 'Save to review all suggestions and fixes.')}
            </p>
          )}
        </section>
        <section className="cc-controls">
          <label>
            {t('系列标题', 'Series title')}
            <input
              value={title}
              maxLength={52}
              placeholder={first.title[l]}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          <label>
            {t('副标题', 'Subtitle')}
            <input value={subtitle} maxLength={240} onChange={(e) => caption(e.target.value)} />
          </label>
          <div className="cc-ref">
            <div>
              {ids.map((id) => (
                <img key={id} alt={workTitle(byId[id], zh)} src={path(byId[id])} />
              ))}
            </div>
            <button className="cc-button" onClick={() => show(true)}>
              <ImagePlus />
              {t('更换素材', 'Change images')}
            </button>
          </div>
          <div className="cc-pair">
            <label>
              {t('配色与字体', 'Colors & type')}
              <select value={style} onChange={(e) => assign(e.target.value)}>
                {recipe.kit && <option value="initial">{recipe.kit.name}</option>}
                <option value="shared">{t('统一为首款风格', 'Match first design')}</option>
                <option value="original">{t('保留各模板风格', 'Original templates')}</option>
                {kits.map(
                  (k, i) =>
                    k !== recipe.kit && (
                      <option key={i} value={String(i)}>
                        {k.name}
                      </option>
                    ),
                )}
              </select>
            </label>
            <label>
              {t('图片顺序', 'Image order')}
              <select
                disabled={ids.length === 1 || selected.length === 1}
                value={rotate ? 'rotate' : 'fixed'}
                onChange={(e) => turn(e.target.value === 'rotate')}
              >
                <option value="rotate">{t('轮换主图', 'Rotate lead')}</option>
                <option value="fixed">{t('固定主图', 'Same lead')}</option>
              </select>
            </label>
          </div>
          <div>
            <div className="cc-options-title">
              {t('选择模板', 'Templates')}
              <span>
                {t('可多选', 'Multi-select')} · {selected.length} / {templates.length}
              </span>
            </div>
            <div className="cc-options">
              {templates.map((item) => {
                const on = selected.includes(item)
                return (
                  <button
                    key={item.id}
                    aria-pressed={on}
                    disabled={on && selected.length === 1}
                    onClick={() => toggle(item)}
                  >
                    <span>{item.name[l]}</span>
                    <small>
                      {kinds[item.kind][l]}
                      {on && <Check />}
                    </small>
                  </button>
                )
              })}
            </div>
          </div>
        </section>
      </div>
      <div className="cc-bottom">
        <p className="cc-help">
          {t(
            '作品保存在此浏览器。ZIP 含 PNG、可编辑工程和来源清单。',
            'Saved in this browser. ZIP includes PNGs, editable projects and credits.',
          )}
        </p>
        <div className="cc-actions">
          <ZipButton {...{ zh, docs, name, allowed }} />
          <button className="cc-primary" disabled={!!message} onClick={() => save(name, docs)}>
            <Layers />
            {t('存入作品', 'Save designs')} · {docs.length}
          </button>
        </div>
      </div>
      {message && (
        <p className="cc-warning" role="alert">
          {message}
        </p>
      )}
    </Dialog>
  )
}
