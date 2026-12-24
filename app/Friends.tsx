'use client'
import { useRef, useState } from 'react'
import { Fingerprint, Check, Copy, UsersRound } from 'lucide-react'
import { all, axes, path, style } from '../lib/gallery'
import { compareTastes, jointSelection, readTasteCode, tasteCode } from '../lib/friends'
import type { Tools } from './ui'
import DuoExhibit from './DuoExhibit'
import { eligible } from '../lib/recipes'
import './friends.css'

const example = [0.5, 0.7, 0.4, 0.6, 0.4, 0.2, 0.4, 0.4]
type Result = ReturnType<typeof compareTastes> & { demo: boolean }
type Props = {
  together?: () => void
  tools: Tools
  invite?: string
  clearInvite?: () => void
  target: number[]
  hidden: string[]
  muted?: string[]
  onExhibit?: (ids: string[], title: string, book: boolean) => void
  onBack: () => void
  onCreate: (ids: string[]) => void
}

export default function Friends({
  together,
  tools,
  target,
  hidden,
  muted = [],
  onExhibit,
  onBack,
  onCreate,
  invite,
  clearInvite,
}: Props) {
  const z = tools.zh,
    t = (cn: string, en: string) => (z ? cn : en)
  const [peerSnapshot, show] = useState<Result | null>(() => {
    const value = invite && readTasteCode(invite)
    return value ? { ...compareTastes(target, value), demo: false } : null
  })
  const result = peerSnapshot
    ? { ...compareTastes(target, peerSnapshot.right), demo: peerSnapshot.demo }
    : null
  const [invalid, flag] = useState(false)
  const [copied, mark] = useState<'ok' | 'manual' | ''>('')
  const own = useRef<HTMLInputElement>(null)
  const guest = useRef<HTMLInputElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const code = tasteCode(target)
  const styleName = (v: number[]) => style(v)[z ? 1 : 0]
  const peer = result?.demo ? t('示例', 'Example') : t('好友', 'Friend')
  const labels = axes(z)
  const [focus, emphasize] = useState<number | null>(null)
  const pool = !result ? eligible(all, hidden, muted) : []
  const portrait = (v: number[], skip: string[] = []) => jointSelection(pool, v, v, skip)[0]
  const localSnapshot = readTasteCode(code)!
  const mine = !result && portrait(localSnapshot)
  const sample = mine && portrait(example, [mine.id])
  const diff = result?.contrast
  const message = copied === 'ok' ? t('已复制', 'Copied') : t('复制', 'Copy')
  const change = (next: Result | null) => {
    if (!next && invite) clearInvite?.()
    show(next)
    emphasize(null)
    flag(false)
    mark('')
    window.scrollTo({ top: 0 })
    title.current?.focus({ preventScroll: true })
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      mark('ok')
    } catch {
      own.current?.focus()
      own.current?.select()
      mark('manual')
    }
  }
  return (
    <main className="wrap inner friends">
      <div className="between fr-nav">
        {together && (
          <button className="textBtn" onClick={together}>
            <UsersRound />
            {t('双人选图', 'Pick together')}
          </button>
        )}
        <button className="textBtn" onClick={onBack}>
          <Fingerprint />
          {t('我的 DNA', 'My DNA')}
        </button>
        {result && (
          <button className="textBtn" onClick={() => change(null)}>
            <UsersRound />
            {t('换个审美码', 'Compare another code')}
          </button>
        )}
      </div>
      <section className="fr-pair">
        <div>
          <h1 ref={title} tabIndex={-1}>
            {t('好友匹配', 'Taste match')}
          </h1>
          {!result ? (
            <>
              <p className="fr-lead">
                {t(
                  '互换审美码，看看你们喜欢的画面有哪些相似之处。',
                  'Swap taste codes to find out what catches both your eyes.',
                )}
              </p>
              <label htmlFor="fr-own">{t('我的审美码', 'My taste code')}</label>
              <div className="fr-field">
                <input
                  id="fr-own"
                  readOnly
                  ref={own}
                  value={code}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button className="outline" onClick={copy} aria-live="polite">
                  {copied === 'ok' ? <Check /> : <Copy />}
                  {message}
                </button>
              </div>
              {copied === 'manual' && (
                <p className="note" role="status">
                  {t(
                    '浏览器无法自动复制，请手动复制上方的审美码。',
                    'Select and copy the code above manually.',
                  )}
                </p>
              )}
              <p className="note">
                {t(
                  '审美码只含当前八项偏好的近似值。任何拿到它的人都能查看这些偏好，照片和选择记录不会随码分享。',
                  'The code shares eight rounded preferences with anyone who has it. Your photos and choices stay private.',
                )}
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const value = readTasteCode(guest.current?.value ?? '')
                  if (!value) {
                    flag(true)
                    guest.current?.focus()
                    return
                  }
                  change({ ...compareTastes(target, value), demo: false })
                }}
              >
                <label htmlFor="fr-guest">{t('好友的审美码', 'Friend’s taste code')}</label>
                <div className="fr-field">
                  <input
                    id="fr-guest"
                    ref={guest}
                    placeholder="TD1-XXXX-XXXX-XX"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    aria-invalid={invalid}
                    aria-describedby={invalid ? 'fr-error' : undefined}
                    onChange={() => flag(false)}
                  />
                  <button className="primary">{t('开始匹配', 'Compare')}</button>
                </div>
                {invalid && (
                  <p role="alert" id="fr-error">
                    {t(
                      '审美码无效。请检查 TD1 开头和末尾两位，或重新粘贴完整的码。',
                      'Invalid code. Check the TD1 prefix and last two characters or paste the full code again.',
                    )}
                  </p>
                )}
              </form>
              <button
                className="textBtn fr-example"
                onClick={() => change({ ...compareTastes(target, example), demo: true })}
              >
                {t('试试示例', 'Try an example')}
              </button>
            </>
          ) : (
            <div className="fr-summary">
              <div className="fr-score">
                <em>{result.score}</em> / 100
              </div>
              <h3>
                {result.demo
                  ? t('审美相似度 · 示例档案', 'Taste similarity · Example')
                  : t('审美相似度', 'Taste similarity')}
              </h3>
              <p>
                {result.shared.length
                  ? t(
                      '你们都偏爱「' +
                        result.shared
                          .slice(0, 3)
                          .map((a) => labels[a.i][Number(a.left > 0.5)])
                          .join('」「') +
                        '」的画面。',
                      'Shared preferences include ' +
                        result.shared
                          .slice(0, 3)
                          .map((a) => labels[a.i][Number(a.left > 0.5)].toLowerCase())
                          .join(', ') +
                        ' imagery.',
                    )
                  : t(
                      '暂时没有双方都明显偏向同一端的维度。',
                      'No traits show a strong lean in the same direction yet.',
                    )}{' '}
                {diff &&
                  (diff.difference === 0
                    ? t('两份审美码完全相同。', 'Both codes are identical.')
                    : diff.difference <= 3
                      ? t('每个维度的差距都很小。', 'You are close on all eight traits.')
                      : t(
                          '差异最大的是「' +
                            labels[diff.i].join(' / ') +
                            '」，你比' +
                            peer +
                            '更偏向「' +
                            labels[diff.i][Number(diff.left > diff.right)] +
                            '」。',
                          'The biggest difference is ' +
                            labels[diff.i].join(' vs. ') +
                            '. You lean more toward ' +
                            labels[diff.i][Number(diff.left > diff.right)].toLowerCase() +
                            ' imagery.',
                        ))}
              </p>
              <p className="note">
                {t(
                  '相似度按两份审美码在八个维度上的距离计算。审美码会对偏好取近似值，风格名可能与档案略有出入。',
                  'This index measures distance across eight visual traits. Rounding in the codes can change the closest style name.',
                )}
              </p>
            </div>
          )}
        </div>
        {result ? (
          <section className="fr-chart">
            <h2>{t('偏好对照', 'Side by side')}</h2>
            <div className="fr-key">
              <span>
                {t('我', 'You')} · {styleName(result.left)}
              </span>
              <span>
                {peer} · {styleName(result.right)}
              </span>
            </div>
            <p className="fr-hint">
              {t(
                '点选一行，让下方双人展更看重这一项。再次点击可取消。',
                'Select a row to emphasize it in the show below. Select it again to reset.',
              )}
            </p>
            {result.traits.map(({ i, left, right }) => {
              const a = Math.round(left * 100),
                b = Math.round(right * 100)
              const help = t('我', 'You') + ' ' + a + ' / ' + peer + ' ' + b
              return (
                <button
                  key={i}
                  className="fr-row"
                  title={help}
                  aria-pressed={focus === i}
                  onClick={() => emphasize(focus === i ? null : i)}
                  aria-label={labels[i][0] + ' 0 – ' + labels[i][1] + ' 100. ' + help}
                >
                  <span>{labels[i][0]}</span>
                  <span className="fr-line">
                    <i style={{ left: a + '%' }} />
                    <b style={{ left: b + '%' }} />
                  </span>
                  <span>{labels[i][1]}</span>
                  <span className="duo-values">
                    <span>{a}</span>
                    <span>{b}</span>
                  </span>
                </button>
              )
            })}
          </section>
        ) : mine && sample ? (
          <figure className="fr-poster">
            <div>
              <img src={path(mine)} alt="" />
              <img src={path(sample)} alt="" />
              <em aria-hidden>&amp;</em>
            </div>
            <figcaption>
              {t('审美码预览', 'Code preview')} · {styleName(localSnapshot)} × {styleName(example)}{' '}
              {t('（示例）', '(example)')}
            </figcaption>
          </figure>
        ) : null}
      </section>
      {result && (
        <DuoExhibit
          tools={tools}
          left={result.left}
          right={result.right}
          demo={result.demo}
          hidden={hidden}
          muted={muted}
          focus={focus}
          clearFocus={() => emphasize(null)}
          onCreate={onCreate}
          onExhibit={onExhibit}
        />
      )}
    </main>
  )
}
