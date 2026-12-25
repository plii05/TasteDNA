'use client'
import { useMemo } from 'react'
import { ChartNoAxesColumn, ImagePlus, Search, SlidersHorizontal } from 'lucide-react'
import type { Art } from '../lib/engine'
import type { Mode } from '../lib/reference'
import { TextEvidence } from './TextMethods'
import type { VisualResults, VisualMix } from '../lib/visualFusion'
import { category, path, workTitle } from '../lib/gallery'
import { visualIntent } from '../lib/visualIntent'
import index from '../lib/reference-index.json'
import { Dialog } from './ui'
import './visualMatch.css'

const words = (zh: boolean) => (cn: string, en: string) => (zh ? cn : en)
const modes = (z: boolean) =>
  z
    ? { balanced: '综合', color: '配色', layout: '构图' }
    : { balanced: 'Overall', color: 'Palette', layout: 'Layout' }
const percent = (v: number) => Number((v * 100).toFixed(1)) + '%'
type Base = { results: VisualResults; zh: boolean }

export function VisualControls({
  results,
  zh,
  changeMode,
  changeMix,
  solo,
  hasText,
}: {
  changeMode: (mode: Mode) => void
  changeMix: (value: VisualMix) => void
  solo: () => void
  hasText: boolean
} & Base) {
  const t = words(zh)
  const labels = modes(zh)
  const priorities = zh ? ['偏文字', '均衡', '偏图片'] : ['More text', 'Even', 'More image']
  if (!results.source) return null
  return (
    <div className="vm33-controls">
      <div className="vm33-row">
        <span>
          <SlidersHorizontal size={16} />
          {t('参考重点', 'Image focus')}
        </span>
        <div role="group" aria-label={t('参考重点', 'Image focus')}>
          {(['balanced', 'color', 'layout'] as const).map((m) => (
            <button key={m} aria-pressed={results.mode === m} onClick={() => changeMode(m)}>
              {labels[m]}
            </button>
          ))}
        </div>
      </div>
      {hasText && (
        <>
          {!!results.chips.length && (
            <div className="vm33-row">
              <span>{t('图文权重', 'Mix')}</span>
              <div role="group" aria-label={t('图文权重', 'Mix')}>
                {([25, 50, 75] as const).map((v, i) => (
                  <button
                    key={v}
                    title={t('图片占比 ', 'Image share ') + v + '%'}
                    aria-pressed={v === results.mix}
                    onClick={() => changeMix(v)}
                  >
                    {priorities[i]}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button className="textBtn" onClick={solo}>
            {t('只用参考图', 'Use image only')}
          </button>
        </>
      )}
    </div>
  )
}

export function QueryDetails({
  results,
  zh,
  search,
  evaluate,
}: Base & { search: (q: string) => void; evaluate?: () => void }) {
  const t = words(zh)
  const { chips, unknown, source, candidates, weights } = results
  return (
    <>
      <div className="vm33-readout">
        {([false, true] as const).map((soft) => {
          const set = chips.filter((ch) => ch.soft === soft)
          if (!set.length) return null
          return (
            <div key={String(soft)} className="as-cues" data-soft={soft}>
              <span>{soft ? t('相似排序', 'Rank by') : t('必须满足', 'Filters')}</span>
              {set.map((ch) => (
                <button
                  key={ch.id}
                  data-exclude={ch.negative}
                  aria-label={t('移除条件', 'Remove filter') + ' · ' + ch.label}
                  onClick={() => search(results.remove(ch.id))}
                >
                  {ch.negative ? (soft ? t('少看 ', 'Less ') : t('排除 ', 'No ')) : ''}
                  {ch.label}
                  <span aria-hidden>×</span>
                </button>
              ))}
            </div>
          )
        })}
        {unknown.length > 0 && (
          <p className="as-note" role="status">
            {t('未识别，未参与匹配', 'Not matched') + ' · ' + unknown.join(' / ')}
          </p>
        )}
      </div>
      <div className="vm33-status">
        <div role="status">
          {candidates > 0 && (
            <>
              <span>
                {zh
                  ? candidates + ' 张候选'
                  : candidates + (candidates === 1 ? ' candidate' : ' candidates')}
              </span>
              {weights.text > 0 && (
                <span>
                  {t('文字', 'Text')} {percent(weights.text)}
                </span>
              )}
              {weights.image > 0 && (
                <span>
                  {t('参考图', 'Image')} {percent(weights.image)}
                </span>
              )}
              {!!weights.adjustment && (
                <span>
                  {t('对话调整', 'Refinement')} {percent(weights.adjustment)}
                </span>
              )}
              {weights.taste > 0 && (
                <span>
                  {t('我的偏好', 'Taste')} {percent(weights.taste)}
                </span>
              )}
            </>
          )}
          {source?.example && <span>{t('已排除参考图本身', 'Reference excluded')}</span>}
        </div>
        {evaluate && (
          <button type="button" className="textBtn" onClick={evaluate}>
            <ChartNoAxesColumn size={16} />
            {t('检索评测', 'Search evaluation')}
          </button>
        )}
      </div>
    </>
  )
}

export function Relaxations({
  results,
  zh,
  hidden,
  muted,
  search,
}: Base & { hidden: string[]; muted: string[]; search: (q: string) => void }) {
  const t = words(zh)
  const options = useMemo(() => {
    const hard = results.chips.filter((c) => !c.soft && !c.negative)
    return hard
      .slice(0, 8)
      .flatMap((ch) => {
        const query = results.remove(ch.id)
        if (!query.trim()) return []
        const next = visualIntent({ query, hidden, muted, zh })
        // Re-parsing the suggested text must preserve every other filter, especially exclusions.
        if (
          !results.chips.every(
            (c) =>
              c.id === ch.id || next.chips.some((k) => k.id === c.id && k.negative === c.negative),
          )
        )
          return []
        const n = next.items.filter((a) => a.id !== results.source?.example?.id).length
        return n ? [{ label: ch.label, query, n }] : []
      })
      .slice(0, 3)
  }, [results, zh, hidden.join(','), muted.join(',')])
  if (!options.length) return null
  return (
    <div className="vm33-relax">
      {options.map((o) => (
        <button key={o.query} className="outline" onClick={() => search(o.query)}>
          <Search size={16} />
          {t(
            '移除「' + o.label + '」可看 ' + o.n + ' 张',
            'Remove ' + o.label + ' · ' + o.n + ' available',
          )}
        </button>
      ))}
    </div>
  )
}

function Swatches({ colors }: { colors: { hex: string; weight: number }[] }) {
  return (
    <div className="vm33-colors">
      {colors.map(({ hex, weight }, i) => (
        <i key={i} style={{ background: hex, flex: weight }} title={hex} />
      ))}
    </div>
  )
}
export function MatchDetails({
  art,
  results,
  zh,
  useArt,
  close,
}: Base & { art: Art; useArt: (a: Art) => void; close: () => void }) {
  const t = words(zh)
  const { evidence, source, weights, candidates, mode } = results
  const ranks = evidence.get(art.id)
  if (!ranks) return null
  const channels = [
    { kind: t('文字', 'Text'), weight: weights.text, rank: ranks.text },
    { kind: t('参考图', 'Reference'), weight: weights.image, rank: ranks.image },
    { kind: t('对话调整', 'Refinement'), weight: weights.adjustment ?? 0, rank: ranks.adjustment },
    { kind: t('我的偏好', 'My taste'), weight: weights.taste, rank: ranks.taste },
  ].filter((c) => c.rank !== undefined)
  const label = t('匹配依据', 'Why this match')
  const palette = index[art.id as keyof typeof index].palette
  return (
    <Dialog name="vm33-dialog" title={label} close={close}>
      <h2>{label}</h2>
      <p>
        {category(art.cat, zh)} · {t('综合排名', 'Overall rank')} {ranks.place} / {candidates}
      </p>
      <div className="vm33-pair">
        {source && (
          <div>
            <img src={source.preview} alt={t('参考图', 'Reference')} />
            <Swatches colors={source.data.palette} />
            <strong>
              {t('参考图', 'Reference')} · {modes(zh)[mode]}
            </strong>
          </div>
        )}
        <div>
          <img src={path(art)} alt={workTitle(art, zh)} />
          <Swatches colors={palette} />
          <strong>{workTitle(art, zh)}</strong>
        </div>
      </div>
      <TextEvidence zh={zh} results={results} id={art.id} />
      <div className="vm33-reasons">
        {channels.map((c) => (
          <div key={c.kind}>
            <span>{c.kind}</span>
            <strong>#{c.rank}</strong>
            <small>
              {t('权重 ', 'Weight ')}
              {percent(c.weight)}
            </small>
          </div>
        ))}
      </div>
      {ranks.adjustment && (
        <p>
          {t(
            '对话调整根据提出的方向和强度，对可见候选作品的画面特征重新排名。相同时取平均名次。',
            'Refinements rank eligible works by the requested features and strengths. Ties receive their average rank.',
          )}
        </p>
      )}
      {ranks.text && (
        <p>
          {t('作品线索', 'Work details')} · {results.explain(art)}
        </p>
      )}
      {results.chips.some((c) => c.soft) && (
        <p>
          {t(
            '风格、天气等相似条件只影响排序，作品中可能没有对应元素。',
            'Similarity cues such as mood or weather influence order and may be absent from the image.',
          )}
        </p>
      )}
      {source && (
        <p>
          {source.example && mode === 'balanced'
            ? t(
                '图库参考图综合比较配色、构图和 CLIP 图像特征。',
                'Gallery references use palette, layout and CLIP image features in overall mode.',
              )
            : t(
                '按配色、明暗和画面布局比对，所选参考重点占比更高。上传图仅在浏览器内分析。',
                'Compares palette, tone and layout, emphasizing the selected feature. Uploaded photos stay in the browser.',
              )}
        </p>
      )}
      {ranks.taste && (
        <p>
          {ranks.beforeTaste === ranks.place
            ? t(
                '结合测试和收藏偏好后，排名仍为第 ' + ranks.place + ' 位。',
                'Rank stays at #' + ranks.place + ' with your preferences applied.',
              )
            : t(
                '结合测试和收藏偏好后，名次从第 ' +
                  ranks.beforeTaste +
                  ' 位变为第 ' +
                  ranks.place +
                  ' 位。',
                'Your quiz and saved works refine the ranking from #' +
                  ranks.beforeTaste +
                  ' to #' +
                  ranks.place +
                  '.',
              )}
        </p>
      )}
      <p>
        {t(
          '先筛选，再按各项排名加权。权重表示排序时的影响比例。',
          'Filters apply first. Weights control how the separate rankings combine.',
        )}
      </p>
      <button className="primary" onClick={() => useArt(art)}>
        <ImagePlus size={17} />
        {t('用这张作参考', 'Use this reference')}
      </button>
    </Dialog>
  )
}
