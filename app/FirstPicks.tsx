'use client'

import { useEffect, useMemo, useState } from 'react'
import { Check, Heart, RefreshCw, X } from 'lucide-react'
import { byId, category, desc, label, path, tags, workTitle } from '../lib/gallery'
import { firstRound, rotateFirst, toggleFirst } from '../lib/firstPicks'
import {
  firstDraftKey,
  guideFirst,
  packFirst,
  rankFirst,
  resumeFirst,
  type GuidedRound,
} from '../lib/firstPreview'
import { Dialog } from './ui'
import './firstPicks.css'

type Props = {
  zh: boolean
  hidden: string[]
  muted: string[]
  persona?: boolean
  matching?: 'guest' | 'new'
  dismiss?: () => void
  status: string
  start: () => void
  explore: () => void
  exploreMix?: () => void
  feedback?: () => void
  evaluate: () => void
  restore: () => void
  apply: (ids: string[]) => void
}

// Reset the temporary selection if visibility settings change, never on a language or theme switch.
export default function FirstPicks(props: Props) {
  return <FirstSheet key={JSON.stringify([props.hidden, props.muted])} {...props} />
}

const focus: Record<string, string> = {
  p7523: '50% 72%',
  f13795: '50% 40%',
  a11893: '50% 68%',
  f19780: '50% 3%',
  f23676: '50% 50%',
  f24743: '50% 32%',
}

function cache(next: GuidedRound | null) {
  try {
    const data = next && packFirst(next)
    if (data) window.sessionStorage.setItem(firstDraftKey, data)
    else window.sessionStorage.removeItem(firstDraftKey)
  } catch {
    // Storage can be unavailable on private tabs and local file URLs.
  }
}

function FirstSheet({
  zh,
  hidden,
  muted,
  status,
  matching,
  persona,
  dismiss,
  start,
  explore,
  evaluate,
  exploreMix,
  feedback,
  restore,
  apply,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const feed = !persona && !matching
  const [round, setRound] = useState<GuidedRound>(() => {
    if (feed && typeof window !== 'undefined') {
      try {
        return resumeFirst(window.sessionStorage.getItem(firstDraftKey), hidden, muted)
      } catch {}
    }
    return firstRound(hidden, muted)
  })
  const [zoom, setZoom] = useState('')
  const { cards, selected, queue } = round
  const ready = selected.length === 3
  const ranked = useMemo(
    () => (feed ? rankFirst(selected, hidden, muted) : []),
    [feed, selected, hidden, muted],
  )
  const preview = ranked.slice(0, 3)
  const art = preview.find((item) => item.id === zoom)
  const common = art
    ? tags(art).filter((tag) => selected.some((id) => tags(byId[id]).includes(tag)))
    : []
  const similar = guideFirst(round, ranked, 'similar')
  const across = guideFirst(round, ranked, 'across')
  // Invalid or newly hidden items must not reappear if the filters change back.
  useEffect(() => {
    if (feed && !selected.length) cache(null)
  }, [feed, selected])
  function update(next: GuidedRound) {
    setRound(next)
    if (feed) cache(next)
  }
  const toggle = (id: string) => {
    const next = toggleFirst(round, id)
    if (next !== round) update({ cards: next.cards, selected: next.selected, queue: next.queue })
  }
  const shuffle = t('换一组', 'Shuffle')
  const blocked = hidden.length > 0 || muted.length > 0
  return (
    <main className="wrap fp-start">
      {cards.length >= 3 ? (
        <>
          <div className="fp-heading">
            <h1>
              {t('选出喜欢的 ', 'Choose ')}
              <em>3</em>
              {t(' 张', ' favorites')}
            </h1>
            <p>
              {persona
                ? t(
                    '确认后会将三张作品加入收藏，生成初步审美画像。你可以对照三种相近风格，制作自己的海报。',
                    'Save three works to see your first taste profile, compare three styles and make a poster.',
                  )
                : matching === 'guest'
                  ? t(
                      '已收到好友的审美码。收藏三张作品后，直接查看你们的双人灵感展。',
                      'Your friend’s code is ready. Save three works to see your joint exhibition.',
                    )
                  : matching
                    ? t(
                        '收藏三张作品，生成你的审美码。可以输入好友的码，也能先用示例体验双人灵感展。',
                        'Save three works to create a taste code. Compare with a friend or try an example exhibition.',
                      )
                    : t(
                        '选一张，先看几张风格相近的样图。选满三张并确认后，作品才会加入收藏。',
                        'Pick one to preview related works. Your three choices are saved to favorites only after you confirm.',
                      )}
            </p>
          </div>
          <div
            className="fp-grid"
            role="group"
            aria-label={t('选择三张作品', 'Select three works')}
          >
            {cards.map((id) => {
              const art = byId[id]
              const picked = selected.includes(id)
              return (
                <button
                  key={id}
                  aria-pressed={picked}
                  disabled={ready && !picked}
                  onClick={() => toggle(id)}
                >
                  <img
                    src={path(art)}
                    alt={desc(art, zh)}
                    style={{
                      objectPosition: focus[id] ?? (art.cat === 'fashion' ? '50% 13%' : '50% 50%'),
                    }}
                  />
                  <span aria-hidden>{picked && <Check />}</span>
                </button>
              )
            })}
          </div>
          <div className="fp-bar">
            {feed && selected.length > 0 && (
              <div className="fp-live">
                <div
                  className="fp-peek"
                  role="group"
                  aria-label={t(
                    '根据当前选图推荐的样图',
                    'Sample recommendations based on your current picks',
                  )}
                >
                  <span>{t('推荐预览', 'Preview')}</span>
                  {preview.map((item) => (
                    <button
                      key={item.id}
                      aria-label={t('放大预览', 'Preview') + ' · ' + desc(item, zh)}
                      aria-haspopup="dialog"
                      onClick={() => setZoom(item.id)}
                    >
                      <img src={path(item)} alt="" />
                    </button>
                  ))}
                  {!preview.length && <small>{t('暂无候选作品', 'No candidates yet')}</small>}
                </div>
                {!ready && (similar !== round || across !== round) && (
                  <div
                    className="fp-guides"
                    role="group"
                    aria-label={t('保留已选并换一组', 'Keep your picks and refresh the grid')}
                  >
                    {similar !== round && (
                      <button
                        onClick={() => update(similar)}
                        title={t(
                          '保留已选，换入同类作品',
                          'Keep picks and show related works in these categories',
                        )}
                      >
                        {t('更多同类', 'Similar')}
                      </button>
                    )}
                    {across !== round && (
                      <button
                        onClick={() => update(across)}
                        title={t(
                          '保留已选，换入其他领域的作品',
                          'Keep picks and explore other categories',
                        )}
                      >
                        {t('跨领域', 'Mix it up')}
                      </button>
                    )}
                  </div>
                )}
                {ready && (
                  <span className="fp-confirm-note">
                    {t('确认后查看完整推荐', 'Confirm for the full feed')}
                  </span>
                )}
              </div>
            )}
            <div className="fp-row">
              {queue.length > 0 && (
                <button
                  className="textBtn fp-rotate"
                  onClick={() => update(rotateFirst(round))}
                  aria-label={shuffle}
                  title={t('换一组，保留已选作品', 'Shuffle and keep selected works')}
                >
                  <RefreshCw aria-hidden />
                  <span>{shuffle}</span>
                </button>
              )}
              <div className="fp-choices">
                {[0, 1, 2].map((slot) => {
                  const id = selected[slot]
                  if (!id) return <span key={slot} aria-hidden />
                  const art = byId[id]
                  return (
                    <button
                      key={slot}
                      onClick={() => toggle(id)}
                      aria-label={
                        t('取消选择', 'Deselect') + ' ' + (slot + 1) + ' · ' + desc(art, zh)
                      }
                    >
                      <img alt="" src={path(art)} />
                      <X aria-hidden />
                    </button>
                  )
                })}
              </div>
              <div className="fp-count" role="status">
                {t('已选 ', 'Selected ')}
                {selected.length} / 3
              </div>
              <button
                className="primary fp-apply"
                disabled={!ready}
                onClick={() => {
                  if (ready) {
                    cache(null)
                    apply([...selected])
                  }
                }}
              >
                <Heart aria-hidden />
                {persona
                  ? t('收藏并看我的 DNA', 'Save & see my DNA')
                  : matching
                    ? t('收藏并匹配', 'Save & compare')
                    : t('收藏并看推荐', 'Save & see picks')}
              </button>
            </div>
          </div>
          {art && (
            <Dialog
              title={t(
                '根据当前选图推荐的样图',
                'Sample recommendations based on your current picks',
              )}
              close={() => setZoom('')}
              name="fp-look"
            >
              <img className="fp-full" src={path(art)} alt={desc(art, zh)} />
              <div className="fp-caption">
                <div>
                  <h3>{workTitle(art, zh)}</h3>
                  <p>
                    {category(art.cat, zh)} · {art.credit}
                  </p>
                  {common.length > 0 && (
                    <p>
                      {t('共同标签', 'Shared tags')} ·{' '}
                      {common
                        .slice(0, 3)
                        .map((tag) => label(tag, zh))
                        .join(' / ')}
                    </p>
                  )}
                </div>
                <div className="fp-peek" role="group" aria-label={t('切换预览', 'Switch preview')}>
                  {preview.map((item) => (
                    <button
                      key={item.id}
                      aria-current={item.id === art.id ? 'true' : undefined}
                      aria-label={desc(item, zh)}
                      onClick={() => setZoom(item.id)}
                    >
                      <img src={path(item)} alt="" />
                    </button>
                  ))}
                </div>
              </div>
            </Dialog>
          )}
        </>
      ) : (
        <div className="fp-heading">
          <h1>
            {persona
              ? t('我的 DNA', 'My DNA')
              : matching
                ? t('好友匹配', 'Taste match')
                : t('为你推荐', 'For you')}
          </h1>
          <p>
            {t(
              '当前可选作品不足 3 张。可以恢复隐藏内容，或去图库收藏喜欢的作品。',
              'Fewer than three works are available. Restore hidden items or save favorites in Explore.',
            )}
          </p>
        </div>
      )}
      <div className="fp-links">
        {blocked && (
          <button className="textBtn" onClick={restore}>
            {hidden.length && muted.length
              ? t('恢复隐藏的作品与风格', 'Restore hidden works and styles')
              : muted.length
                ? t('恢复隐藏的风格', 'Restore hidden styles')
                : t('恢复已隐藏', 'Restore hidden')}
            {' (' + (hidden.length + muted.length) + ')'}
          </button>
        )}
        <button className="textBtn" onClick={start}>
          {status}
        </button>
        {dismiss ? (
          <button className="textBtn" onClick={dismiss}>
            {t('取消匹配', 'Dismiss invitation')}
          </button>
        ) : (
          <>
            {exploreMix && (
              <button className="textBtn" onClick={exploreMix}>
                {t('审美探索', 'Explore your taste')}
              </button>
            )}
            {feedback && (
              <button className="textBtn" onClick={feedback}>
                {t('按细节评价', 'Rate individual details')}
              </button>
            )}
            <button className="textBtn" onClick={explore}>
              {t('探索图库', 'Explore')}
            </button>
            <button className="textBtn" onClick={evaluate}>
              {t('查看推荐评测', 'View evaluation')}
            </button>
          </>
        )}
      </div>
    </main>
  )
}
