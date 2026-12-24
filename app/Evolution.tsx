'use client'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Archive,
  CalendarDays,
  ChevronDown,
  Fingerprint,
  ImageDown,
  ImagePlus,
  Images,
  LockKeyhole,
} from 'lucide-react'
import { axisNames, scopeName, toneName, type Scope } from '../lib/photoInsights'
import type { PersonalPhoto } from '../lib/photoTypes'
import type { InsightSignals } from '../lib/insightSignals'
import { styleIdentity } from '../lib/styleIdentity'
import { printData } from '../lib/stylePrint'
import { Print } from './IdentityCard'
import {
  focusStage,
  movement,
  pairAt,
  periods,
  stageLabel,
  studyGroups,
  withCurrent,
  type Series,
  type Stage,
  type Ends,
} from '../lib/evolution'
import { type Journal, Manage, SaveStage } from './StyleRecords'
import { type Tools } from './ui'
import type { CollectionIndex } from '../lib/folio'
import PracticePlan from './PracticePlan'
import PairCard from './PairCard'
import './evolution.css'

type Props = {
  data: InsightSignals
  photos: PersonalPhoto[]
  excluded: string[]
  scope: Scope
  selector: ReactNode
  tools: Tools
  index: CollectionIndex
  guest: boolean
  journal: Journal
  back: () => void
  importPhotos: () => void
  canImport: boolean
}
const translate = (zh: boolean) => (a: string, b: string) => (zh ? a : b)
const sign = (value: number) => (value > 0 ? '+' + value : String(value))
function Plate({
  list,
  stage,
  side,
  zh,
  choose,
}: {
  list: Stage[]
  stage: Stage
  side: 'A' | 'B' | ''
  zh: boolean
  choose: (entry: Stage) => void
}) {
  const { data } = stage
  const t = translate(zh)
  const identity = useMemo(() => styleIdentity(data, zh)!, [data, zh])
  const artwork = useMemo(
    () => printData(data, identity, zh, stage.kind === 'demo'),
    [data, identity, zh, stage.kind],
  )
  const current = list.indexOf(stage)
  return (
    <article className="ev-plate">
      {side ? (
        <label className="ev-select">
          <b className={'ev-tag ev-' + side}>{side}</b>
          <select
            aria-label={t('选择阶段 ', 'Choose stage ') + side}
            value={stage.key}
            onChange={(e) => {
              const other = list.find((s) => s.key === e.target.value)
              if (other) choose(other)
            }}
          >
            {list.map((entry, i) => (
              <option
                value={entry.key}
                key={entry.key}
                disabled={side === 'A' ? i === list.length - 1 : i === 0}
              >
                {stageLabel(entry, zh, i + 1)}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
      ) : (
        <p className="ev-muted">{stageLabel(stage, zh, current + 1)}</p>
      )}
      <Print p={artwork} m="tide" />
      <div
        className="ev-strip"
        role="img"
        aria-label={artwork.colors
          .map((h, i) => toneName(h, zh) + ' ' + artwork.portions[i] + '%')
          .join(', ')}
      >
        {artwork.colors.map((hex, i) => (
          <i
            key={hex}
            style={{ background: hex, flex: artwork.portions[i] }}
            title={toneName(hex, zh) + ' ' + artwork.portions[i] + '% · ' + hex}
          />
        ))}
      </div>
      <h3>{identity.name}</h3>
      <p className="ev-muted">
        {data.count}
        {t(' 张 · ', data.count === 1 ? ' photo · ' : ' photos · ')}
        {stage.kind === 'demo'
          ? t('公开样片', 'Samples')
          : stage.kind === 'month' || stage.kind === 'day'
            ? t('按导入时间', 'By import date')
            : scopeName(stage.scope, zh)}
      </p>
      <p>{identity.keywords.slice(0, 3).join(' · ')}</p>
    </article>
  )
}

function Differences({ left, right, zh }: { left?: Stage; right: Stage; zh: boolean }) {
  const t = translate(zh)
  const a = left?.data,
    b = right.data
  const delta = a ? movement(a, b, zh) : null
  return (
    <section className="ev-diff">
      <h2>{delta?.title ?? t('从这一组开始', 'Start with this group')}</h2>
      <p>
        {delta?.text ??
          (right.kind === 'demo'
            ? t('扩大选图范围，可以对比两组样片。', 'Choose more samples to compare two groups.')
            : right.kind === 'archive'
              ? t(
                  '已保存这组风格。切换选图范围或导入新照片，就能和本次记录对比。',
                  'This style is saved. Change your selection or import photos to compare with this stage.',
                )
              : right.kind === 'current'
                ? t(
                    '先保存一个阶段，再切换照片范围或导入新照片，即可比较两次选图。',
                    'Save a stage, then change the selection or import photos to compare styles.',
                  )
                : t(
                    '这个范围只有一期导入记录。可以改按保存记录比较。',
                    'Only one import period. Try saved profiles instead.',
                  ))}
      </p>
      <div
        className="ev-table"
        role="table"
        aria-label={t('五项画面特征百分位', 'Visual percentiles')}
      >
        <div role="row" className="ev-axis ev-label">
          <span role="columnheader">{t('画面特征', 'Trait')}</span>
          <span aria-hidden></span>
          {a && <b role="columnheader">A</b>}
          <b role="columnheader">{a ? 'B' : t('本组', 'Rank')}</b>
          {a && <b role="columnheader">B − A</b>}
        </div>
        {axisNames(zh).map((name, i) => {
          const u = a?.axes[i] ?? 0,
            v = b.axes[i]
          return (
            <div
              key={i}
              role="row"
              className="ev-axis"
              data-peak={!!delta && delta.biggest === i && u !== v}
            >
              <span role="cell">{name}</span>
              <div className="ev-track" aria-hidden>
                <i style={{ left: Math.min(u, v) + '%', width: Math.abs(u - v) + '%' }} />
                {a && <span style={{ left: u + '%' }} />}
                <b style={{ left: v + '%' }} />
              </div>
              {a && <b role="cell">{u}</b>}
              <b role="cell">{v}</b>
              {a && <strong role="cell">{sign(v - u)}</strong>}
            </div>
          )
        })}
      </div>
      <p className="ev-muted">
        {t(
          '以 608 件馆藏为参照，数值是平均百分位。冷暖值越大，色调越暖。',
          'Mean percentiles against 608 works. A higher warmth percentile means warmer colors.',
        )}
      </p>
    </section>
  )
}

function Timeline({
  rows,
  zh,
  ends,
  pick,
  initial,
}: {
  rows: Stage[]
  zh: boolean
  ends: Ends
  pick: (id: string) => void
  initial: number
}) {
  const t = translate(zh)
  const [selected, set] = useState<number>()
  const axis = selected ?? initial
  const frame = useRef<HTMLDivElement>(null)
  const guest = rows[0].kind === 'demo',
    archived = rows[0].kind === 'archive'
  useEffect(() => {
    const parent = frame.current
    const target = parent?.querySelector<HTMLElement>('[data-side="B"]')
    if (parent && target)
      parent.scrollLeft = target.offsetLeft - (parent.clientWidth - target.offsetWidth) / 2
  }, [ends.b, rows.length])
  const dots = rows.map((row, i) => ({
    x: (100 * (i + 0.5)) / rows.length,
    y: 100 - row.data.axes[axis],
  }))
  return (
    <section className="ev-timeline">
      <div className="ev-between">
        <h2>{guest ? t('样片分组', 'Sample groups') : t('审美变化时间轴', 'Style timeline')}</h2>
        <label className="ev-select">
          <select
            aria-label={t('趋势指标', 'Trend metric')}
            value={axis}
            onChange={(e) => set(Number(e.target.value))}
          >
            {axisNames(zh).map((name, i) => (
              <option key={i} value={i}>
                {name}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
      </div>
      <p className="ev-muted">
        {guest
          ? t(
              '按色调从冷到暖分组。连线只表示组间差异，不代表时间变化。',
              'Ordered from cool to warm. Lines show differences between groups, not elapsed time.',
            )
          : archived
            ? t(
                '按保存先后等距排列。当前选图尚未保存时，显示在末尾。',
                'Evenly spaced in save order. Unsaved selections appear last.',
              )
            : t(
                '按导入时间等距排列，跳过空白时段。照片不保留拍摄日期。',
                'Even spacing by import period, skipping gaps. Capture dates are not stored.',
              )}{' '}
        {t('点选一组，与相邻一组对照。', 'Select a group to compare it with its neighbor.')}
      </p>
      <div className="ev-chart">
        <div aria-hidden className="ev-scale">
          <span>100</span>
          <span>50</span>
          <span>0</span>
        </div>
        <div ref={frame} className="ev-viewport">
          <div className="ev-ribbon" style={{ minWidth: rows.length * 101 }}>
            <div className="ev-plot" aria-hidden>
              <svg preserveAspectRatio="none" viewBox="0 0 100 100">
                <polyline
                  points={dots.map((d) => d.x + ',' + d.y).join(' ')}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </div>
            {rows.map((s, i) => {
              const side = s.key === ends.a ? 'A' : s.key === ends.b ? 'B' : '',
                label = stageLabel(s, zh, i + 1)
              return (
                <button
                  type="button"
                  key={s.key}
                  title={label}
                  aria-label={
                    label +
                    ' · ' +
                    axisNames(zh)[axis] +
                    ' ' +
                    s.data.axes[axis] +
                    (side ? ' · ' + side : '')
                  }
                  data-side={side}
                  onClick={() => pick(s.key)}
                >
                  <span className="ev-spot">
                    <i style={{ top: dots[i].y + '%' }}>
                      <b>{s.data.axes[axis]}</b>
                    </i>
                  </span>
                  <span className="ev-strip">
                    {s.data.palette.map((p) => (
                      <i key={p.hex} style={{ background: p.hex, flex: p.share }} />
                    ))}
                  </span>
                  <strong>
                    {side && <b className={'ev-tag ev-' + side}>{side}</b>}
                    {s.record?.title || styleIdentity(s.data, zh)?.name}
                  </strong>
                  <small>
                    {s.kind === 'demo'
                      ? t('样片组 ', 'Sample ') + (i + 1)
                      : s.kind === 'current'
                        ? t('当前选图', 'Current')
                        : s.stamp}
                  </small>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
export default function Evolution({
  data,
  photos,
  excluded,
  scope,
  selector,
  tools,
  index,
  guest,
  journal,
  back,
  importPhotos,
  canImport,
}: Props) {
  const { zh } = tools,
    t = translate(zh)
  const [period, setPeriod] = useState<Exclude<Series, 'demo'>>('archive')
  const mode = guest ? 'demo' : !photos.length ? 'archive' : period
  const [selection, setSelection] = useState<Ends>()
  const [modal, show] = useState<'manage' | 'export'>()
  const [selectedId, point] = useState('')
  const [notice, say] = useState('')
  const [focus, study] = useState('')
  const [drafts, stagePlan] = useState<Record<string, { axis: number; done: number[] }>>({})
  const rows = useMemo(() => {
    if (mode === 'demo') return studyGroups(photos)
    if (mode === 'archive') return withCurrent(journal.records, data, scope)
    return periods(photos, mode)
  }, [photos, mode, journal.records, data, scope])
  const { left, right } = pairAt(rows, selection)
  const target = left?.key === focus ? left : right
  const key = photos.map((p) => p.id).join()
  useEffect(() => {
    setSelection(undefined)
    say('')
    study('')
    stagePlan({})
  }, [key])
  useEffect(() => {
    if (selectedId && mode === 'archive') {
      setSelection(focusStage(rows, selectedId))
      point('')
    }
  }, [selectedId, mode, rows])
  const select = (id: string) => {
    setPeriod('archive')
    point(id)
    study(id)
    setSelection(undefined)
  }
  const saved = (id: string) => {
    select(id)
    say(t('已保存，可在「管理档案」中回看。', 'Saved. Revisit this stage in Manage.'))
  }
  const change = (side: 'a' | 'b', s: Stage) => {
    if (!left || !right) return
    let a = side === 'a' ? s : left,
      b = side === 'b' ? s : right
    if (rows.indexOf(a) >= rows.indexOf(b)) {
      if (side === 'a') b = rows[rows.indexOf(a) + 1]
      else a = rows[rows.indexOf(b) - 1]
    }
    setSelection({ a: a.key, b: b.key })
    study(side === 'a' ? a.key : b.key)
  }
  return (
    <div className="ev">
      <div className="ev-between ev-header">
        <div>
          <h1>{t('风格演变', 'Style evolution')}</h1>
          <p className="ev-muted">
            {guest ? <Images /> : <LockKeyhole />}
            {guest
              ? t('公开样片演示 · 分组不代表个人历史', 'Public samples · Demonstration only')
              : t('本机档案 ', 'Local profiles ') + journal.records.length + ' / 36'}
          </p>
        </div>
        <div className="ev-actions">
          {guest || !photos.length ? (
            <button className="outline" onClick={importPhotos}>
              {canImport ? <ImagePlus /> : <Images />}
              {canImport ? t('导入我的照片', 'Import photos') : t('我的图库', 'My photos')}
            </button>
          ) : (
            <SaveStage
              data={data}
              scope={scope}
              zh={zh}
              journal={journal}
              plan={drafts.live}
              after={saved}
            />
          )}
          {!guest && !!journal.records.length && (
            <button
              className="outline"
              onClick={() => {
                say('')
                show('manage')
              }}
              disabled={journal.busy}
            >
              <Archive />
              {t('管理档案', 'Manage')}
            </button>
          )}
          {left && (
            <button className="primary" onClick={() => show('export')}>
              <ImageDown />
              {t('导出对照卡', 'Export card')}
            </button>
          )}
        </div>
      </div>
      <div className="ev-between ev-tools">
        {guest ? (
          <p>
            {t(
              '样片按冷暖分组，可切换 A、B 查看差异。',
              'Samples are grouped by warmth. Change A and B to compare.',
            )}
          </p>
        ) : (
          <div role="group" aria-label={t('时间轴来源', 'Timeline source')} className="sk-switch">
            {(['archive', 'month', 'day'] as const).map((key, i) => (
              <button
                key={key}
                aria-pressed={mode === key}
                disabled={!photos.length && !!i}
                onClick={() => {
                  setPeriod(key)
                  setSelection(undefined)
                  say('')
                }}
              >
                {i === 0 ? <Archive /> : i === 1 ? <CalendarDays /> : null}
                {t(['保存记录', '按导入月', '按导入日'][i], ['Saved', 'By month', 'By day'][i])}
              </button>
            ))}
          </div>
        )}
        <div className="sk-actions">
          {selector}
          <button className="textBtn" onClick={back}>
            <Fingerprint />
            {t('风格档案', 'Style profile')}
          </button>
        </div>
      </div>
      {notice && (
        <p className="ev-notice" role="status">
          {notice}
        </p>
      )}
      {right ? (
        <>
          <div className="ev-pair" data-single={!left}>
            <div className="ev-plates">
              {left && (
                <Plate list={rows} zh={zh} side="A" stage={left} choose={(s) => change('a', s)} />
              )}
              <Plate
                list={rows}
                zh={zh}
                side={left ? 'B' : ''}
                stage={right}
                choose={(s) => change('b', s)}
              />
            </div>
            <Differences left={left} right={right} zh={zh} />
          </div>
          {left && (
            <Timeline
              key={mode}
              zh={zh}
              initial={movement(left.data, right.data, zh).biggest}
              rows={rows}
              ends={{ a: left.key, b: right.key }}
              pick={(id) => {
                setSelection(focusStage(rows, id))
                study(id)
              }}
            />
          )}
          {target && (
            <PracticePlan
              key={target.key + (target.record ? '' : key)}
              stage={target}
              temp={drafts[target.key]}
              update={(plan) => stagePlan((old) => ({ ...old, [target.key]: plan }))}
              side={!left ? '' : target === left ? 'A' : 'B'}
              controls={
                left && (
                  <div
                    className="sk-switch ev-sides"
                    role="group"
                    aria-label={t('练习对象', 'Practice stage')}
                  >
                    {[left, right].map((item, i) => (
                      <button
                        key={item.key}
                        disabled={journal.busy}
                        aria-pressed={target === item}
                        onClick={() => study(item.key)}
                      >
                        {(i ? 'B' : 'A') + ' · ' + styleIdentity(item.data, zh)?.name}
                      </button>
                    ))}
                  </div>
                )
              }
              base={target === left ? right : left}
              visible={index.groups.catalog}
              excluded={excluded}
              tools={tools}
              journal={journal}
              after={saved}
            />
          )}
        </>
      ) : (
        <div className="pi-empty">
          <p>
            {t(
              '此范围没有可比较的选图。请切换范围或导入照片。',
              'Change your selection or import photos to compare styles.',
            )}
          </p>
          <button className="outline" onClick={importPhotos}>
            {canImport ? t('导入照片', 'Import photos') : t('我的图库', 'My photos')}
          </button>
        </div>
      )}
      {modal === 'manage' && !guest && (
        <Manage journal={journal} zh={zh} select={select} close={() => show(undefined)} />
      )}
      {modal === 'export' && left && right && (
        <PairCard
          a={left.data}
          b={right.data}
          guest={guest}
          zh={zh}
          close={() => show(undefined)}
        />
      )}
    </div>
  )
}
