'use client'
import { useState } from 'react'
import { BookOpenText, ChevronDown, Heart, Plus, X } from 'lucide-react'
import { match, type Cat } from '../lib/engine'
import { axes, categories, category, desc, path, workTitle, all } from '../lib/gallery'
import { duoPicks, groupSize, type Balance } from '../lib/duo'
import { ShelfButton, type Tools } from './ui'
import './duoExhibit.css'

type Props = {
  tools: Tools
  left: number[]
  right: number[]
  demo: boolean
  hidden: string[]
  muted: string[]
  focus: number | null
  clearFocus: () => void
  onCreate: (ids: string[]) => void
  onExhibit?: (ids: string[], title: string, book: boolean) => void
}

export default function DuoExhibit({
  tools,
  left,
  right,
  demo,
  hidden,
  muted,
  focus,
  clearFocus,
  onCreate,
  onExhibit,
}: Props) {
  const { zh: z, open, saved, toggle, pick, shortlist } = tools
  const t = (cn: string, en: string) => (z ? cn : en)
  const [domain, choose] = useState<Cat | ''>('')
  const [balance, mix] = useState<Balance>('both')
  const [include, affect] = useState(false)
  // Remember only the previous groups in this open view. Recompute from the
  // current pair on profile changes instead of carrying a page across profiles.
  const [history, setHistory] = useState<{ key: string; groups: string[][] }>({
    key: '',
    groups: [],
  })
  const query = { left, right, focus, balance, domain }
  const key = JSON.stringify([query, hidden, muted])
  const groups = history.key === key ? history.groups : []
  const { works, remaining } = duoPicks(all, query, hidden, muted, groups.flat())
  const ids = works.map((a) => a.id)
  const you = t('我', 'You')
  const peer = demo ? t('示例', 'Example') : t('好友', 'Friend')
  const title = t('双人灵感展', 'A show for two')
  const name = [title, domain && category(domain, z), demo && t('示例', 'Example')]
    .filter(Boolean)
    .join(' · ')
  const labels = axes(z)
  const trait = focus === null ? '' : labels[focus].join(' / ')
  const pages = groups.length + Math.ceil(remaining / groupSize)
  const options = ['you', 'both', 'peer'] as const
  const mixLabel = {
    you: t('偏向我', 'You first'),
    both: t('两人均衡', 'Balanced'),
    peer: demo ? t('偏向示例', 'Example first') : t('偏向好友', 'Friend first'),
  }
  const pageNumber = groups.length + 1
  const project = onExhibit && !include
  const active = t('当前选图', 'Current set')
  return (
    <section className="fr-picks duo-exhibit" aria-labelledby="duo-title">
      <div className="duo-heading">
        <h2 id="duo-title">{title}</h2>
        {demo && <span className="duo-sample">{t('示例档案', 'Example profile')}</span>}
      </div>
      <p className="duo-intro">
        {t(
          '选一个领域，试着改变两个人在选图时的比重。图下分数表示作品与各自审美码的相似度，满分 100。',
          'Explore one category or change whose taste guides the picks. Scores show how closely a work matches each code, out of 100.',
        )}
      </p>
      <div className="duo-tools">
        <div role="group" aria-label={t('选图侧重', 'Whose taste')} className="duo-mix">
          {options.map((k) => (
            <button key={k} aria-pressed={balance === k} onClick={() => mix(k)}>
              {mixLabel[k]}
            </button>
          ))}
        </div>
        <label className="duo-field">
          <select
            aria-label={t('双人展领域', 'Exhibition category')}
            value={domain}
            onChange={(e) => choose(e.currentTarget.value as Cat | '')}
          >
            <option value="">{t('全部领域', 'All categories')}</option>
            {categories.map((c) => (
              <option value={c} key={c}>
                {category(c, z)}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden />
        </label>
        {focus !== null && (
          <button
            className="duo-filter"
            onClick={clearFocus}
            aria-label={t('取消侧重', 'Clear emphasis on ') + trait}
          >
            {trait}
            <X aria-hidden />
          </button>
        )}
        {pages > 1 && (
          <div className="duo-pages">
            <button
              disabled={!groups.length}
              onClick={() => setHistory({ key, groups: groups.slice(0, -1) })}
            >
              {t('上一组', 'Previous')}
            </button>
            <span aria-live="polite">
              {pageNumber} / {pages}
            </span>
            <button
              disabled={remaining <= works.length}
              onClick={() => setHistory({ key, groups: [...groups, ids] })}
            >
              {t('下一组', 'Next set')}
            </button>
          </div>
        )}
      </div>
      {works.length ? (
        <>
          <div className="duo-basis" role="status">
            {balance === 'both'
              ? t(
                  '两人均衡时，优先挑选两边相似度都高的作品。',
                  'Balanced picks favor works that score well for both of you.',
                )
              : t('选图权重　', 'Weights　') +
                you +
                ' ' +
                (balance === 'you' ? 80 : 20) +
                '% · ' +
                peer +
                ' ' +
                (balance === 'you' ? 20 : 80) +
                '%' +
                t('。', '. ')}
            {focus !== null &&
              t(
                '「' + trait + '」按四倍权重选图。相似度仍按八项等权计算。',
                ' The ' +
                  trait +
                  ' dimension counts four times in ranking. Similarity scores keep all eight traits equally weighted.',
              )}
          </div>
          <div className="duo-gallery" aria-label={active} role="group">
            {works.map((a) => {
              const mine = match(a, left)
              const theirs = match(a, right)
              const liked = saved.includes(a.id)
              const label = workTitle(a, z)
              const current = focus === null ? null : Math.round(a.v[focus] * 100)
              return (
                <figure key={a.id}>
                  <div
                    className={
                      'duo-frame' + (a.cat === 'art' || a.cat === 'design' ? ' duo-whole' : '')
                    }
                  >
                    <button className="duo-art" onClick={() => open(a, works)}>
                      <img src={path(a)} alt={desc(a, z)} loading="lazy" width={a.w} height={a.h} />
                    </button>
                    <button
                      className="round duo-like"
                      aria-pressed={liked}
                      aria-label={
                        (liked ? t('取消收藏', 'Unsave') : t('收藏', 'Save')) + ' · ' + label
                      }
                      onClick={() => toggle(a)}
                    >
                      <Heart aria-hidden />
                    </button>
                    {pick && shortlist && (
                      <ShelfButton art={a} zh={z} ids={shortlist} pick={pick} compact />
                    )}
                  </div>
                  <figcaption>
                    <div className="duo-caption">
                      <span className="duo-name" title={label}>
                        {label}
                      </span>
                      <div className="duo-values">
                        <span>
                          {you} <b>{mine}</b>
                        </span>
                        <span>
                          {peer} <b>{theirs}</b>
                        </span>
                      </div>
                    </div>
                    {focus !== null && current !== null && (
                      <div className="duo-detail">
                        <span>{labels[focus][0]}</span>
                        <div aria-hidden="true">
                          <i style={{ left: current + '%' }} />
                        </div>
                        <span>{labels[focus][1]}</span>
                        <b>{current}</b>
                      </div>
                    )}
                  </figcaption>
                </figure>
              )
            })}
          </div>
          <div className="duo-actions">
            <div className="duo-save">
              {onExhibit && (
                <label>
                  <input
                    type="checkbox"
                    checked={include}
                    onChange={(e) => affect(e.currentTarget.checked)}
                  />
                  {t('存板时计入我的偏好', 'Include this board in my taste')}
                </label>
              )}
              <p className="note">
                {project
                  ? t(
                      '默认只保存为本机项目，不影响个人画像。',
                      'Saved as a project in this browser. Your taste stays unchanged.',
                    )
                  : t(
                      '保存灵感板会更新你的画像，板中不含审美码。',
                      'Saving the board updates your profile. No taste codes are saved with the board.',
                    )}
              </p>
            </div>
            <div className="actions">
              {onExhibit && (
                <button className="outline" onClick={() => onExhibit(ids, name, true)}>
                  <BookOpenText aria-hidden />
                  {t('制作双人画册', 'Make a book')}
                </button>
              )}
              <button
                className="primary"
                onClick={() =>
                  onExhibit && !include ? onExhibit(ids, name, false) : onCreate(ids)
                }
              >
                <Plus aria-hidden />
                {t('创建双人灵感板', 'Create a board')}
              </button>
            </div>
          </div>
        </>
      ) : (
        <p role="status" className="duo-empty">
          {domain
            ? t(
                '这个领域暂时没有可见作品。请试试其他领域。',
                'No visible works in this category. Try another one.',
              )
            : t(
                '没有可展示的作品。可在「为你推荐」中调整隐藏设置。',
                'No works are available. Review visibility settings in For you.',
              )}
        </p>
      )}
    </section>
  )
}
