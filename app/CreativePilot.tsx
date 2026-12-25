'use client'
import { useEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Dialog } from './ui'
import type { Art } from '../lib/engine'
import type { Mood } from '../lib/moodTypes'
import { pics } from '../lib/moodProject'
import { auditDesign, repairDesign } from '../lib/creativeAudit'
import { path, workTitle, byId } from '../lib/studioGallery'
import { ApiError } from '../lib/api'
import type { VisionProvider } from '../lib/vision'
import {
  autoFocus,
  canvas,
  blankBrief,
  matchesForBrief,
  drafts,
  layouts,
  localPlans,
  requestPlans,
  type Direction,
  type Draft,
  type Format,
} from '../lib/creativeBrief'
import { CreativeCanvas, ZipButton, kinds, useMeasure } from './CreativeShared'
import './pilot.css'

export type CreativeContext = {
  use?: import('../lib/portraitLab').Use
  profile?: number[]
  provider?: VisionProvider
  owner?: string
  login?: () => void
}
type Props = CreativeContext & {
  zh: boolean
  pool: Art[]
  images: string[]
  allowed: Set<string>
  message: string
  store: (name: string, docs: Mood[], originals?: Mood[]) => void
  close: () => void
}
type Edition = {
  source: string
  versions: Draft[][]
  index: number
  unknown: string[]
  assets: Art[]
}
export default function CreativePilot({
  zh,
  pool,
  images,
  allowed,
  profile,
  use,
  provider,
  owner,
  login,
  message,
  store,
  close,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [brief, write] = useState(() =>
    images.length && allowed.has(images[0])
      ? workTitle(byId[images[0]], zh).slice(0, 180)
      : blankBrief(zh),
  )
  const [format, choose] = useState<Format>(use && use !== 'any' ? use : 'poster')
  const [manual, setManual] = useState(images.length > 0)
  const [useTaste, taste] = useState(!!profile)
  const [consent, allow] = useState(false)
  const [busy, load] = useState(false)
  const [error, warn] = useState('')
  const [edition, update] = useState<Edition>()
  const [selected, select] = useState(0)
  const active = useRef<AbortController | null>(null)
  const measure = useMeasure()
  useEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [],
  )
  const plans = edition?.versions[edition.index] ?? []
  const current = plans[selected]
  const docs = plans.map((d) => repairDesign(canvas(d, zh), undefined, measure))
  const originals = edition?.versions[0].map((d) => canvas(d, zh))
  const doc = docs[selected]
  const p = current?.plan
  const warnings = doc
    ? auditDesign(doc, zh, undefined, measure).filter((x) => x.level === 'warning')
    : []
  function revise(change: Partial<Direction>, ids?: string[]) {
    if (!edition) return
    const next = plans.map((d, i) =>
      i === selected ? { ...d, ids: ids ?? d.ids, plan: { ...d.plan, ...change } } : d,
    )
    const versions = [
      edition.versions[0],
      ...edition.versions.slice(1, edition.index + 1).slice(-29),
      next,
    ]
    update({ ...edition, versions, index: versions.length - 1 })
  }
  async function generate(cloud: boolean) {
    if (!brief.trim() || busy) return
    warn('')
    const match = matchesForBrief(brief, pool, zh, useTaste ? profile : undefined)
    const assets = manual
      ? images.filter((id) => allowed.has(id)).map((id) => byId[id])
      : match.items
    if (!assets.length) {
      warn(
        t(
          '没有符合条件的素材。试试「森林」或在素材库选图后再创作。',
          'No matching images. Try “forest” or choose assets first.',
        ),
      )
      return
    }
    const controller = new AbortController()
    active.current = controller
    load(true)
    try {
      let directions: Direction[]
      if (cloud) {
        if (!provider || !owner || !consent) return
        allow(false)
        directions = await requestPlans(
          brief,
          format,
          zh,
          provider,
          owner,
          consent,
          controller.signal,
        )
      } else {
        directions = localPlans(
          zh,
          manual ? brief : match.terms.slice(0, 3).join(zh ? '' : ' '),
          assets,
        )
      }
      if (active.current !== controller) return
      const next = drafts(directions, assets, format)
      next.forEach((d) => canvas(d, zh))
      update({
        versions: [next],
        index: 0,
        assets,
        unknown: manual ? [] : match.unknown,
        source: cloud ? provider! : t('本机排版', 'Local layouts'),
      })
      select(0)
    } catch (e) {
      if (!controller.signal.aborted)
        warn(
          e instanceof ApiError && e.status === 429
            ? t('本次额度已用完，仍可使用本机排版。', 'Limit reached. Local layouts are available.')
            : t(
                '方案生成失败。已有草稿保持不变，可试用本机排版。',
                'Generation failed. Drafts are unchanged. Try local layouts.',
              ),
        )
    } finally {
      if (active.current === controller) {
        active.current = null
        load(false)
      }
    }
  }
  const title = t('AI 辅助创作', 'AI design assistant')
  const valid = !!p?.title.trim()
  return (
    <Dialog name="pilot42" title={title} close={close}>
      <h2>
        <Sparkles />
        {title}
      </h2>
      <p>
        {t(
          '输入画面主题，选择一种尺寸。生成三款可编辑方案，保存前不会写入作品库。',
          'Describe a visual theme and pick a format. Compare three editable drafts before saving.',
        )}
      </p>
      <fieldset disabled={busy}>
        <div className="pilot-brief">
          <input
            aria-label={t('创作描述', 'Creative brief')}
            maxLength={240}
            value={brief}
            onChange={(e) => {
              write(e.target.value)
              allow(false)
            }}
          />
          <select
            aria-label={t('画布规格', 'Format')}
            value={format}
            onChange={(e) => {
              choose(e.target.value as Format)
              allow(false)
            }}
          >
            {(['poster', 'social', 'magazine'] as const).map((k) => (
              <option key={k} value={k}>
                {kinds[k][zh ? 0 : 1]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="cc-primary"
            onClick={() => generate(false)}
            disabled={!brief.trim()}
          >
            {t('本机生成三款', 'Create locally')}
          </button>
        </div>
        <div className="pilot-line">
          {!manual &&
            (zh
              ? ['蓝色海边，不要人物', '森林 柔光', '咖啡店', '城市 雨夜', '花卉']
              : [
                  'Blue coast without people',
                  'Forest soft light',
                  'Café',
                  'City rainy night',
                  'Flowers',
                ]
            ).map((q) => (
              <button
                key={q}
                className="cc-link"
                onClick={() => {
                  write(q)
                  allow(false)
                }}
              >
                {q}
              </button>
            ))}
          {images.length > 0 && (
            <label>
              <input
                type="checkbox"
                checked={manual}
                onChange={(e) => setManual(e.target.checked)}
              />
              {t('只用已选素材，忽略文字筛选', 'Use selected assets without text filters')} ·{' '}
              {images.length}
            </label>
          )}
          {profile && !manual && (
            <label>
              <input type="checkbox" checked={useTaste} onChange={(e) => taste(e.target.checked)} />
              {t('按多维画像选图', 'Use my profile locally')}
            </label>
          )}
        </div>
        <small>
          {t(
            '本机用图库检索和文案模板排版。重新生成会替换未保存的三款草稿。',
            'Local mode uses gallery search and template copy. Regenerating replaces the unsaved drafts.',
          )}
        </small>
        {provider ? (
          <div className="pilot-cloud">
            {owner ? (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => allow(e.target.checked)}
                  />
                  {t(
                    '本次同意通过自托管服务发送描述、尺寸和语言给 ',
                    'Send this brief, format and language via your server to ',
                  )}
                  {provider === 'openai' ? 'OpenAI' : 'Anthropic'}
                  {t(
                    '，生成文案、配色和裁切建议。可能计费，不发送图片和画像。',
                    '. May incur costs. No images or profile sent.',
                  )}
                </label>
                <button
                  className="cc-button"
                  disabled={!consent || !brief.trim()}
                  onClick={() => generate(true)}
                >
                  {t('AI 生成三款', 'Generate with AI')}
                </button>
              </>
            ) : (
              <button onClick={login} className="cc-button">
                {t('登录后使用云端 AI', 'Sign in for cloud AI')}
              </button>
            )}
          </div>
        ) : (
          <small>
            {t(
              '云端 AI 文案和设计建议需在自托管服务启用模型。',
              'Cloud AI copy and design suggestions require a configured self-hosted service.',
            )}
          </small>
        )}
      </fieldset>
      {busy && (
        <p role="status">
          {t('正在生成…', 'Generating…')}{' '}
          <button
            onClick={() => {
              active.current?.abort()
              active.current = null
              load(false)
            }}
          >
            {t('取消', 'Cancel')}
          </button>
        </p>
      )}
      {(error || message) && <p role="alert">{error || message}</p>}
      {edition && current && (
        <fieldset disabled={busy}>
          <div className="pilot-line">
            <strong>
              {edition.source} · {kinds[current.format][zh ? 0 : 1]}
            </strong>
            {edition.unknown.length > 0 && (
              <small>
                {t('未参与选图', 'Not used for matching')} · {edition.unknown.join(' / ')}
              </small>
            )}
          </div>
          <div className="pilot-cards">
            {docs.map((d, i) => (
              <div key={i} data-active={selected === i}>
                <div onClick={() => select(i)}>
                  <CreativeCanvas doc={d} zh={zh} />
                </div>
                <button aria-pressed={i === selected} onClick={() => select(i)}>
                  {'ABC'[i]}　{d.title}
                </button>
              </div>
            ))}
          </div>
          <div className="pilot-line">
            <strong>
              {t('调整方案', 'Edit')} {'ABC'[selected]}
            </strong>
            <button
              className="cc-button"
              disabled={!edition.index}
              onClick={() => update({ ...edition, index: edition.index - 1 })}
            >
              {t('撤销', 'Undo')}
            </button>
            <button
              className="cc-button"
              disabled={edition.index === edition.versions.length - 1}
              onClick={() => update({ ...edition, index: edition.index + 1 })}
            >
              {t('重做', 'Redo')}
            </button>
            <button
              className="cc-link"
              onClick={() => {
                const old = edition.versions[0][selected]
                revise(old.plan, old.ids)
              }}
            >
              {t('还原此款', 'Restore this draft')}
            </button>
          </div>
          <div className="pilot-form">
            <label>
              {t('标题', 'Title')}
              <input
                value={p.title}
                maxLength={36}
                onChange={(e) => revise({ title: e.target.value })}
              />
            </label>
            <label>
              {t('副标题', 'Subtitle')}
              <input
                value={p.subtitle}
                maxLength={100}
                onChange={(e) => revise({ subtitle: e.target.value })}
              />
            </label>
            <label>
              {t('版式', 'Layout')}
              <select value={p.layout} onChange={(e) => revise({ layout: +e.target.value })}>
                {layouts(current.format).map((v, i) => (
                  <option key={v.id} value={i + 1}>
                    {v.name[zh ? 0 : 1]}
                  </option>
                ))}
              </select>
            </label>
            {(['focus_x', 'focus_y', 'zoom'] as const).map((key, i) => (
              <label key={key}>
                {(zh ? ['横向焦点', '纵向焦点', '主图缩放'] : ['Focus X', 'Focus Y', 'Zoom'])[i]} ·{' '}
                {p[key]}%
                <input
                  type="range"
                  min={i === 2 ? 100 : 0}
                  max={i === 2 ? 170 : 100}
                  value={p[key]}
                  onChange={(e) => revise({ [key]: +e.target.value })}
                />
              </label>
            ))}
          </div>
          <div className="pilot-line">
            <button className="cc-button" onClick={() => revise(autoFocus(byId[current.ids[0]]))}>
              {t('按明暗定位', 'Focus by contrast')}
            </button>
            <label>
              {t('纸色', 'Paper')}{' '}
              <input
                type="color"
                value={p.paper}
                onChange={(e) => revise({ paper: e.target.value })}
              />
            </label>
            <label>
              {t('强调色', 'Accent')}{' '}
              <input
                type="color"
                value={p.accent}
                onChange={(e) => revise({ accent: e.target.value })}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={p.serif}
                onChange={() => revise({ serif: !p.serif })}
              />
              {t('衬线标题', 'Serif')}
            </label>
            <label>
              <input
                type="checkbox"
                checked={p.center}
                onChange={() => revise({ center: !p.center })}
              />
              {t('居中', 'Center')}
            </label>
          </div>
          <div className="pilot-line thumbs">
            <strong>{t('替换主图', 'Change lead')}</strong>
            {edition.assets.slice(0, 12).map((a) => (
              <button
                key={a.id}
                aria-pressed={pics(doc)[0].id === a.id}
                onClick={() =>
                  revise(
                    autoFocus(a),
                    [a.id, ...current.ids.filter((id) => id !== a.id)].slice(0, 4),
                  )
                }
              >
                <img alt={workTitle(a, zh)} src={path(a)} />
              </button>
            ))}
          </div>
          {warnings.map((w, i) => (
            <small key={i}>
              {w.title} · {w.detail}
            </small>
          ))}
          {!valid && <p role="alert">{t('请填写标题后保存。', 'Add a title before saving.')}</p>}
          <div className="pilot-line">
            <button
              className="cc-primary"
              disabled={!valid}
              onClick={() => store(doc.title, [doc], [originals![selected]])}
            >
              {t('保存此款', 'Save this draft')}
            </button>
            <button
              className="cc-button"
              disabled={plans.some((d) => !d.plan.title.trim())}
              onClick={() => store(docs[0].title, docs, originals)}
            >
              {t('三款另存为系列', 'Save all as series')}
            </button>
            {valid && <ZipButton docs={[doc]} name={doc.title} zh={zh} allowed={allowed} />}
          </div>
        </fieldset>
      )}
    </Dialog>
  )
}
