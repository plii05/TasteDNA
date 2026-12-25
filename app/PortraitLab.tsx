'use client'
import { useState } from 'react'
import { axes, category, categories, path, workTitle } from '../lib/gallery'
import type { Art, Cat } from '../lib/engine'
import type { AppState } from '../lib/archive'
import {
  historyFor,
  baseline,
  commit,
  restoreLab,
  portraitLab,
  scopeKey,
  type Lab,
  type Edit,
  type Use,
} from '../lib/portraitLab'
import './pilot.css'
type Props = {
  state: AppState
  opened: string[]
  lab: Lab
  set: (lab: Lab) => void
  open: (art: Art, items: Art[]) => void
  apply: (v: number[]) => void
  create: (v: number[], use: Use) => void
}
export default function PortraitLab(props: Props) {
  const history = historyFor(props.lab)
  return (
    <Panel
      {...props}
      key={
        scopeKey(props.lab.scope) +
        ':' +
        history.cursor +
        ':' +
        JSON.stringify(history.steps[history.cursor])
      }
      initial={history.steps[history.cursor]}
    />
  )
}
const pct = (n: number | null) => (n === null ? '—' : Math.round(n * 100))
function Panel({
  state,
  opened,
  lab,
  set,
  open,
  apply,
  create,
  initial,
}: Props & { initial: Edit }) {
  const zh = state.zh,
    t = (a: string, b: string) => (zh ? a : b)
  const { scope } = lab,
    history = historyFor(lab)
  const [draft, change] = useState(initial)
  const result = portraitLab(state, opened, scope, draft)
  const dirty = JSON.stringify(initial) !== JSON.stringify(draft)
  const labels = axes(zh)
  const correct = (i: number, n: number | null) =>
    change({ ...draft, axes: draft.axes.map((v, j) => (i === j ? n : v)) })
  const save = () => set(commit(lab, draft))
  const switchScope = (next: Lab['scope']) => set({ ...commit(lab, draft), scope: next })
  const strip = (items: Art[]) =>
    items.slice(0, 5).map((a) => (
      <button key={a.id} onClick={() => open(a, items)}>
        <img src={path(a)} loading="lazy" alt={workTitle(a, zh)} />
      </button>
    ))
  return (
    <section className="portrait44">
      <div className="pilot-line">
        <h2>{t('多维审美画像', 'Taste by context')}</h2>
        <select
          aria-label={t('选择领域', 'Category')}
          value={scope.cat}
          onChange={(e) => switchScope({ ...scope, cat: e.target.value as Cat | '' })}
        >
          <option value="">{t('全部领域', 'All categories')}</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {category(c, zh)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('选择场景', 'Use case')}
          value={scope.use}
          onChange={(e) => switchScope({ ...scope, use: e.target.value as Use })}
        >
          {(['any', 'poster', 'social', 'magazine'] as const).map((u, i) => (
            <option value={u} key={u}>
              {
                (zh
                  ? ['全部场景', '竖版海报', '社交方图', '杂志横版']
                  : ['All uses', 'Portrait poster', 'Social square', 'Editorial landscape'])[i]
              }
            </option>
          ))}
        </select>
      </div>
      <p>
        {t(
          '按作品原始画幅区分场景。收藏、偏好板和测试选图去重后计算，近期浏览单列。',
          'Use cases follow original aspect ratios. Positive picks and taste boards are deduplicated. Recent views are separate.',
        )}
      </p>
      <div className="pf-proof">
        <div>
          <strong>
            {t('主动选择', 'Explicit picks')} · {result.explicit.length}
          </strong>
          <small>
            {t('收藏和偏好板', 'Saved and taste boards')} {result.saved}　
            {t('测试选图', 'Quiz choices')} {result.voted}
          </small>
          <div className="pf-art">{strip(result.explicit)}</div>
        </div>
        <div>
          <strong>
            {t('近期浏览', 'Recent views')} · {result.recent.length}
          </strong>
          <label>
            <input
              type="checkbox"
              checked={draft.recent}
              onChange={(e) => change({ ...draft, recent: e.target.checked })}
            />
            {t('纳入本次浏览', 'Blend recent views')} · {pct(result.recentShare)}%
          </label>
          <div className="pf-art">{strip(result.recent)}</div>
        </div>
      </div>
      {result.explicit.length < 4 && (
        <p role="status">
          {t(
            '当前样本少于 4 件，估计会靠近中间值。可先手动设定方向。',
            'Fewer than four picks. Estimates lean toward neutral. Set your own direction below.',
          )}
        </p>
      )}
      <div className="pf-axes">
        {result.rows.map((row, i) => {
          const [left, right] = labels[i]
          const name = left + ' / ' + right
          return (
            <div key={i} className="pf-row">
              <div className="pf-title">
                <span>{left}</span>
                <strong>{pct(row.value)}</strong>
                <span>{right}</span>
              </div>
              <input
                aria-label={name}
                type="range"
                min="0"
                max="100"
                value={pct(row.value)}
                onChange={(e) => correct(i, +e.target.value)}
              />
              <div className="pf-meta">
                <span>
                  {t('主动', 'Picks')} {pct(row.mean)}　{t('浏览', 'Views')} {pct(row.vista)}　
                  {t('依据', 'Support')}{' '}
                  {row.mean === null
                    ? '—'
                    : row.reliability < 0.3
                      ? t('较少', 'Low')
                      : row.reliability < 0.6
                        ? t('一般', 'Fair')
                        : t('较多', 'High')}
                </span>
                <button disabled={row.correction === null} onClick={() => correct(i, null)}>
                  {row.correction === null
                    ? t('自动', 'Auto')
                    : t('还原至 ', 'Reset ') + pct(row.inferred)}
                </button>
              </div>
            </div>
          )
        })}
      </div>
      <small>
        {t(
          '分数越大越接近右端。依据等级结合主动样本数量和一致性，不代表正确概率。浏览只取最近 12 件未主动选择的作品，权重不超过 20%。',
          'Higher scores lean right. Support reflects count and agreement, not probability. Up to 12 other recent works contribute at most 20%.',
        )}
      </small>
      <div className="pilot-line">
        <button className="cc-button" disabled={!dirty} onClick={save}>
          {t('保存此版', 'Keep revision')}
        </button>
        <button
          className="cc-button"
          disabled={!dirty && history.cursor === 0}
          onClick={() => (dirty ? change(initial) : set(restoreLab(lab, history.cursor - 1)))}
        >
          {t('撤销', 'Undo')}
        </button>
        <button
          className="cc-button"
          disabled={dirty || history.cursor === history.steps.length - 1}
          onClick={() => set(restoreLab(lab, history.cursor + 1))}
        >
          {t('重做', 'Redo')}
        </button>
        <select
          aria-label={t('修正版本', 'Revision')}
          value={history.cursor}
          disabled={dirty}
          onChange={(e) => set(restoreLab(lab, +e.target.value))}
        >
          {history.steps.map((v, i) => (
            <option key={i} value={i}>
              {i
                ? t('版本 ', 'Revision ') +
                  i +
                  ' · ' +
                  v.axes.filter((x) => x !== null).length +
                  t(' 项修正', ' overrides')
                : t('原始估计', 'Original')}
            </option>
          ))}
        </select>
        <button className="cc-link" onClick={() => change(baseline())}>
          {t('清除本组修正', 'Reset this scope')}
        </button>
      </div>
      {result.ready && (
        <>
          <div className="pf-preview">
            <strong>{t('按当前方向试选', 'Preview matches')}</strong>
            <div className="pf-art">{strip(result.preview)}</div>
            {!result.preview.length && (
              <p>{t('此范围内没有更多作品。', 'No more works in this scope.')}</p>
            )}
          </div>
          <div className="pilot-line">
            <button
              className="cc-primary"
              onClick={() => {
                save()
                apply(result.values)
              }}
            >
              {t('用于推荐微调', 'Apply to feed tuning')}
            </button>
            <button
              className="cc-button"
              onClick={() => {
                save()
                create(result.values, scope.use)
              }}
            >
              {t('带入 AI 辅助创作', 'Use for design')}
            </button>
          </div>
        </>
      )}
      <small>
        {t(
          '每组保留原始估计和最近 10 次修正。切换范围或应用时自动保留，刷新即清空。仅传递八维方向，推荐微调会替换当前滑杆和参考图。原测试、分享和云端档案保持不变。',
          'Each scope keeps the original plus ten revisions until reload. Switching scope or applying keeps edits. Only the eight values transfer. Feed tuning replaces current sliders and anchor. Quiz, shares and cloud remain unchanged.',
        )}
      </small>
    </section>
  )
}
