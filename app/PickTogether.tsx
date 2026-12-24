'use client'
import { useState, useRef, useEffect } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Dices,
  GalleryHorizontal,
  Heart,
  ImagePlus,
  Link2,
  MailOpen,
  Plus,
  Scan,
  Search,
  Share2,
  UsersRound,
} from 'lucide-react'
import type { Art, Cat } from '../lib/engine'
import { all, axes, byId, categories, category, desc, path, workTitle } from '../lib/gallery'
import { eligible } from '../lib/recipes'
import { findWorks } from '../lib/space'
import {
  examplePicks,
  pickCode,
  pickDraft,
  pickLink,
  readPicks,
  roundResult,
  togglePick,
  visibleRound,
  type PickRound,
} from '../lib/pickTogether'
import { Dialog, type Tools } from './ui'
import './pickTogether.css'

type Props = {
  tools: Tools
  seed: string[]
  fragment: string
  hidden: string[]
  muted: string[]
  positive: Art[]
  save: (ids: string[], title: string, intro: string, book: boolean) => void
  visit: (page: 'weekly' | 'shows' | 'friends' | 'space') => void
  reset?: () => void
}

function ReplacePrint({
  pool,
  picks,
  zh,
  choose,
  close,
}: {
  pool: Art[]
  picks: Art[]
  zh: boolean
  choose: (id: string) => void
  close: () => void
}) {
  const t = (a: string, b: string) => (zh ? a : b)
  const [mine, filter] = useState(false)
  const [q, search] = useState('')
  const [cat, change] = useState<Cat | ''>('')
  const [size, show] = useState(24)
  const own = new Set(picks.map((a) => a.id))
  const matches = findWorks(
    pool.filter((a) => !mine || own.has(a.id)).map((a) => a.id),
    cat,
    q,
    '',
  )
  const title = t('替换作品', 'Replace a work')
  return (
    <Dialog name="pt-picker" title={title} close={close}>
      <h2>{title}</h2>
      <div className="pt-picker-tools">
        <label className="pt-search">
          <Search />
          <input
            aria-label={t('搜索作品', 'Search works')}
            placeholder={t('作品、作者或风格', 'Work, artist or style')}
            maxLength={96}
            value={q}
            onChange={(e) => {
              search(e.target.value)
              show(24)
            }}
          />
        </label>
        <label className="pt-domain">
          <select
            aria-label={t('作品领域', 'Category')}
            value={cat}
            onChange={(e) => {
              change(e.target.value as Cat | '')
              show(24)
            }}
          >
            <option value="">{t('全部领域', 'All categories')}</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {category(c, zh)}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        {!!picks.length && (
          <button
            className="outline"
            aria-pressed={mine}
            onClick={() => {
              filter(!mine)
              show(24)
            }}
          >
            <Heart fill={mine ? 'currentColor' : 'none'} />
            {t('我的选图', 'My picks')}
          </button>
        )}
      </div>
      {!matches.length && (
        <p role="status">
          {t(
            '这组条件下没有其他作品，试试其他领域或关键词。',
            'No other works match. Try a different filter or keyword.',
          )}
        </p>
      )}
      <div className="pt-search-grid">
        {matches.slice(0, size).map((a) => (
          <button key={a.id} onClick={() => choose(a.id)}>
            <img loading="lazy" src={path(a)} alt={desc(a, zh)} />
            <span>{workTitle(a, zh)}</span>
          </button>
        ))}
      </div>
      {matches.length > size && (
        <button className="outline" onClick={() => show(size + 24)}>
          {t('查看更多', 'Show more')}
        </button>
      )}
    </Dialog>
  )
}

function SharePanel({ code, reply, zh }: { code: string; reply: boolean; zh: boolean }) {
  const t = (a: string, b: string) => (zh ? a : b)
  const [link, load] = useState('')
  const [usingCode, setUsingCode] = useState(false)
  const [native, setNative] = useState(false)
  const [message, say] = useState<'' | 'ok' | 'manual' | 'native'>('')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    load(pickLink(code, window.location.href))
    setNative(typeof navigator.share === 'function')
  }, [code])
  const viaLink = !!link && !usingCode
  const value = viaLink ? link : code
  const kind = reply ? t('回信', 'Reply') : t('邀请', 'Invite')
  const label = kind + (viaLink ? t('链接', ' link') : t('码', ' code'))
  const title = reply
    ? t('来看看我们选了哪些作品', 'See our picks')
    : t('我们会选中同样的两张吗？', 'Would we pick the same two?')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      say('ok')
    } catch {
      field.current?.focus()
      field.current?.select()
      say('manual')
    }
  }
  async function send() {
    try {
      await navigator.share(
        viaLink ? { title, text: title, url: value } : { title, text: title + ' ' + value },
      )
      say('')
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) say('native')
    }
  }
  return (
    <div className="pt-out">
      <div className="pt-out-top">
        <strong>{label}</strong>
        {link && (
          <button
            onClick={() => {
              setUsingCode(!usingCode)
              say('')
            }}
          >
            {usingCode ? t('改用链接', 'Use link') : t('改用离线码', 'Use offline code')}
          </button>
        )}
      </div>
      <input
        ref={field}
        value={value}
        readOnly
        aria-label={label}
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => e.currentTarget.select()}
      />
      <div className="pt-send">
        <button className="primary" onClick={copy}>
          {message === 'ok' ? <Check /> : <Copy />}
          {message === 'ok'
            ? t('已复制', 'Copied')
            : viaLink
              ? t('复制链接', 'Copy link')
              : t('复制选图码', 'Copy code')}
        </button>
        {native && (
          <button className="outline" onClick={send}>
            <Share2 />
            {t('分享', 'Share')}
          </button>
        )}
      </div>
      {message === 'manual' && (
        <p role="status">{t('请手动复制上方选中的内容。', 'Copy the selected text above.')}</p>
      )}
      {message === 'native' && (
        <p role="status">
          {t('无法打开分享菜单，请复制后自行分享。', 'Sharing unavailable. Copy the text instead.')}
        </p>
      )}
      <p>
        {reply
          ? t(
              '把回信发给邀请你的人，对方打开即可看到双方选择。',
              'Send this back so the sender can see both sets of picks.',
            )
          : t(
              '好友选好后，记得让对方把回信发给你。',
              'Ask your friend to send the reply back once they pick.',
            )}{' '}
        {!viaLink &&
          t(
            '在「双人选图」里点「粘贴选图码」即可打开。',
            'Open Pick together and choose Paste a code.',
          )}
      </p>
      <p>
        {t(
          '内容包含六张作品的编号和已确认的选择，拿到它的人都能读取。不会附带个人档案。',
          'Anyone with this can read the six artwork IDs and confirmed picks. No profile is included.',
        )}
      </p>
    </div>
  )
}

function ReadPanel({
  zh,
  open,
  close,
}: {
  zh: boolean
  open: (p: PickRound) => void
  close: () => void
}) {
  const t = (a: string, b: string) => (zh ? a : b)
  const [text, type] = useState('')
  const [error, warn] = useState(false)
  const title = t('粘贴选图码', 'Paste a code')
  return (
    <Dialog name="pt-inbox" title={title} close={close}>
      <h2>{title}</h2>
      <p>
        {t(
          '支持邀请和回信。粘贴完整链接或以 P1- 开头的选图码。',
          'Paste the full link or the P1- code from an invite or reply.',
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const round = readPicks(text)
          if (round) open(round)
          else warn(true)
        }}
      >
        <input
          aria-label={t('选图码或链接', 'Pick code or link')}
          value={text}
          placeholder="P1-…"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            type(e.target.value)
            warn(false)
          }}
        />
        {error && (
          <p role="alert">
            {t(
              '无法识别，请检查选图码是否完整。',
              'Unrecognized code. Check that you copied it in full.',
            )}
          </p>
        )}
        <button className="primary" disabled={!text.trim()}>
          {t('打开', 'Open')}
        </button>
      </form>
    </Dialog>
  )
}

type Session = { round: PickRound; sample: boolean } | 'invalid' | null
export default function PickTogether(props: Props) {
  return <RoundView {...props} key={JSON.stringify([props.fragment, props.seed])} />
}
function RoundView({ tools, seed, fragment, hidden, muted, positive, save, visit, reset }: Props) {
  const { zh } = tools
  const t = (a: string, b: string) => (zh ? a : b)
  const [session, show] = useState<Session>(() => {
    if (!fragment || fragment === '#together') return null
    const message = readPicks(fragment)
    return message ? { round: message, sample: false } : 'invalid'
  })
  const [draft, compose] = useState(() => pickDraft(seed, hidden, muted))
  const [picks, mark] = useState<number[]>([])
  const [locked, confirm] = useState(false)
  const [responding, reply] = useState(false)
  const [read, paste] = useState(false)
  const [swap, replace] = useState<number | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const action = useRef<HTMLDivElement>(null)
  const round = session && session !== 'invalid' ? session.round : null
  const sample = !!(session && session !== 'invalid' && session.sample)
  const ids = round?.ids ?? draft
  const works = visibleRound(ids, hidden, muted)
  const valid = session !== 'invalid' && works.length === 6
  const creator = session === null
  const editable = creator && !locked
  const done = !!round?.guest || locked
  const incoming = round && round.guest
  const response = round && !incoming && locked ? { ...round, guest: picks } : null
  const result = roundResult(response ?? round ?? { ids, host: picks })
  const mine = incoming ? round.host : picks
  const theirs = incoming ? incoming : (round?.host ?? [])
  const personal = incoming ? t('发起人', 'Sender') : t('我', 'You')
  const peer = sample
    ? t('示例好友', 'Example')
    : incoming
      ? t('回信人', 'Respondent')
      : t('好友', 'Friend')
  const pool = eligible(all, hidden, muted)
  const extra = pool.filter((a) => !ids.includes(a.id))
  const title = t('双人选图', 'Pick together')
  const out =
    creator && locked
      ? pickCode({ ids, host: picks })
      : response && responding && !sample
        ? pickCode(response)
        : ''
  const comparisons: [string, number[]][] = [
    [personal, mine],
    [peer, theirs],
  ]
  const status = sample
    ? t('示例体验', 'Example round')
    : incoming
      ? t('收到回信', 'Reply received')
      : round
        ? t('收到邀请', 'Invitation')
        : t('发起邀请', 'Create an invite')
  const bookName = sample
    ? t('双人选图 · 示例', 'Pick together · Example')
    : t('我们的选图', 'Our picks')
  const intro = t(
    '从同一组六张作品中各选两张，双方共选中了 ' + (result?.joint.length ?? 0) + ' 张。',
    'Two picks each from the same six works. Our final selection has ' +
      (result?.joint.length ?? 0) +
      ' works.',
  )
  function start(next: Session, fresh?: string[]) {
    if (fresh) compose(fresh)
    show(next)
    mark([])
    confirm(false)
    reply(false)
    paste(false)
    replace(null)
    if (next === null && reset && fragment.startsWith('#together/')) reset()
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      heading.current?.scrollIntoView({ block: 'start' })
    })
  }
  function finish() {
    if (picks.length !== 2) return
    confirm(true)
    if (matchMedia('(max-width: 820px)').matches)
      requestAnimationFrame(() => action.current?.scrollIntoView({ block: 'start' }))
  }
  function newDraft() {
    start(null, pickDraft([], hidden, muted, ids))
  }
  const insight = () => {
    if (!result) return ''
    if (result.shared.length === 2)
      return t(
        '你们都留下了这两张。试着交换一下最先注意到的细节。',
        'Both picks match. Compare the details you noticed first.',
      )
    if (result.gap < 0.05)
      return t(
        '虽然选图不同，两组作品的八项平均特征都很接近。',
        'You chose different works with similar averages across all eight traits.',
      )
    const labels = axes(zh)[result.axis]
    const hostIsHigh = result.hostValue > result.guestValue
    const high = (incoming ? hostIsHigh : !hostIsHigh) ? personal : peer
    const low = high === personal ? peer : personal
    return t(
      '这次差别最大的是「' +
        labels.join(' / ') +
        '」。' +
        high +
        '选的两张更偏' +
        labels[1] +
        '，' +
        low +
        '选的更偏' +
        labels[0] +
        '。',
      'The biggest contrast is ' +
        labels.join(' / ').toLowerCase() +
        '. ' +
        high +
        ' · ' +
        labels[1] +
        ' / ' +
        low +
        ' · ' +
        labels[0] +
        '.',
    )
  }
  return (
    <main className="wrap pt-main">
      <div className="pt-top">
        <h1 tabIndex={-1} ref={heading}>
          {title}
        </h1>
        <div className="pt-links">
          {editable && valid && (
            <button
              className="textBtn"
              onClick={() => start({ round: { ids, host: examplePicks(works) }, sample: true })}
            >
              <UsersRound />
              {t('试用示例', 'Try an example')}
            </button>
          )}
          <button className="outline" onClick={() => paste(true)}>
            <MailOpen />
            {t('粘贴选图码', 'Paste a code')}
          </button>
        </div>
      </div>
      {!valid ? (
        <div className="pt-issue">
          <p role="alert">
            {session === 'invalid'
              ? t(
                  '选图码无效或版本不受支持，请向好友索取完整链接。',
                  'Invalid or unsupported code. Ask for the full link.',
                )
              : pool.length < 6
                ? t(
                    '当前可见的作品不足六张。请先在「为你推荐」调整隐藏设置。',
                    'Fewer than six works are available. Review your hidden items in For you.',
                  )
                : t(
                    '这组里有你隐藏或屏蔽的作品。为保留原来的选择，整组暂停展示。',
                    'This set contains hidden or muted works. It cannot be shown without changing the original selection.',
                  )}
          </p>
          <div className="pt-links">
            {pool.length >= 6 && (
              <button className="primary" onClick={newDraft}>
                {t('另选一组', 'Try a fresh set')}
              </button>
            )}
            <button className="outline" onClick={() => visit('shows')}>
              {t('去主题展厅', 'See exhibitions')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="pt-body">
            <div className="pt-gallery">
              <div className="pt-bar">
                <span>
                  {result
                    ? t('本轮六张作品', 'This round')
                    : t('选两张你最想留下的作品', 'Pick two you would keep')}
                </span>
                <div className="pt-links">
                  {editable && extra.length > 0 && (
                    <button className="textBtn" onClick={newDraft}>
                      <Dices />
                      {t('换一组', 'Shuffle')}
                    </button>
                  )}
                  {tools.immerse && (
                    <button
                      className="textBtn"
                      onClick={() => tools.immerse?.(works, works[0], title)}
                    >
                      <GalleryHorizontal />
                      {t('沉浸看展', 'Immersive gallery')}
                    </button>
                  )}
                </div>
              </div>
              <div className="pt-grid" role="group" aria-label={t('六张作品', 'Six works')}>
                {works.map((art, i) => {
                  const selected = mine.includes(i)
                  const other = !!result && theirs.includes(i)
                  const badge =
                    selected && other
                      ? t('共同选择', 'Both')
                      : selected
                        ? personal
                        : other
                          ? peer
                          : ''
                  const name = desc(art, zh)
                  return (
                    <article
                      key={art.id}
                      data-mark={
                        other && selected ? 'both' : selected ? 'mine' : other ? 'peer' : 'none'
                      }
                    >
                      <button
                        className="pt-image"
                        aria-label={i + 1 + ' · ' + name + (done && badge ? ' · ' + badge : '')}
                        aria-pressed={done ? undefined : selected}
                        disabled={!done && mine.length === 2 && !selected}
                        onClick={() => (done ? tools.open(art, works) : mark(togglePick(picks, i)))}
                      >
                        <img src={path(art)} alt={name} />
                        {done ? (
                          badge && <span className="pt-badge">{badge}</span>
                        ) : (
                          <span className="pt-dot">{selected && <Check />}</span>
                        )}
                      </button>
                      <div className="pt-photo-tools">
                        {editable && extra.length > 0 && (
                          <button
                            title={t('替换作品', 'Replace work')}
                            aria-label={t('替换作品', 'Replace work') + ' ' + (i + 1)}
                            onClick={() => replace(i)}
                          >
                            <ImagePlus />
                          </button>
                        )}
                        <button
                          title={t('查看作品', 'View work')}
                          aria-label={t('查看作品', 'View work') + ' ' + (i + 1)}
                          onClick={() => tools.open(art, works)}
                        >
                          <Scan />
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </div>
            <div className="pt-action" ref={action}>
              <div className="pt-caption">
                <span />
                <strong>{status}</strong>
              </div>
              {result ? (
                <section className="pt-result">
                  <h2>
                    {result.shared.length === 2
                      ? t('两张都选得一样', 'Both picks match')
                      : result.shared.length === 1
                        ? t('有一张选得一样', 'One in common')
                        : t('各有偏爱，四张都不同', 'Four different picks')}
                  </h2>
                  <p>{insight()}</p>
                  <div className="pt-pairs">
                    {comparisons.map(([label, indices]) => (
                      <div key={label}>
                        <b>{label}</b>
                        {indices.map((i) => (
                          <button key={i} onClick={() => tools.open(works[i], works)}>
                            <img src={path(works[i])} alt={desc(works[i], zh)} />
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                  {out ? (
                    <SharePanel code={out} zh={zh} reply />
                  ) : (
                    response &&
                    !sample && (
                      <button className="primary pt-wide" onClick={() => reply(true)}>
                        <Link2 />
                        {t('生成回信', 'Create a reply')}
                      </button>
                    )
                  )}
                  <div className="pt-save">
                    <button
                      className="outline"
                      onClick={() => save(result.joint, bookName, intro, false)}
                    >
                      <Plus />
                      {t('存为项目', 'Save project')}
                    </button>
                    <button
                      className="outline"
                      onClick={() => save(result.joint, bookName, intro, true)}
                    >
                      <BookOpen />
                      {t('做成画册', 'Make book')}
                    </button>
                  </div>
                  <p>
                    {sample
                      ? t(
                          '示例好友选择了画面最亮的两张。',
                          'The example picked the two brightest works.',
                        )
                      : t(
                          '保存双方选中的作品，共同选中的排在前面。',
                          'Save the combined picks with matches first.',
                        )}
                  </p>
                </section>
              ) : (
                <>
                  <h2>
                    {locked
                      ? t('邀请准备好了', 'Ready to share')
                      : creator
                        ? t('会选中同一张吗？', 'Will our picks match?')
                        : t('你喜欢哪两张？', 'Which two speak to you?')}
                  </h2>
                  {!locked && (
                    <p>
                      {creator
                        ? t(
                            '从同一组六张图里各选两张。你可以先换图，再把邀请发给好友。',
                            'Pick two from six. Swap any work before sharing the set with a friend.',
                          )
                        : sample
                          ? t(
                              '跟示例好友玩一轮，确认后揭晓对方选了什么。',
                              'Pick two before seeing what the example friend chose.',
                            )
                          : t(
                              '确认后揭晓好友的选择。你可以生成回信，把结果发给对方。',
                              'See your friend’s choices after confirming yours. Create a reply to send the result back.',
                            )}
                    </p>
                  )}
                  <div className="pt-selected" aria-label={t('已选作品', 'Selected works')}>
                    {[0, 1].map((i) => {
                      const art = works[picks[i]]
                      return art ? (
                        <button
                          disabled={locked}
                          key={art.id}
                          aria-label={
                            (locked ? t('已选', 'Selected') : t('取消选择', 'Deselect')) +
                            ' ' +
                            desc(art, zh)
                          }
                          onClick={() => mark(togglePick(picks, picks[i]))}
                        >
                          <img src={path(art)} alt={desc(art, zh)} />
                        </button>
                      ) : (
                        <span key={i}>
                          <Heart />
                        </span>
                      )
                    })}
                    <strong role="status">{picks.length} / 2</strong>
                  </div>
                  {out ? (
                    <SharePanel code={out} zh={zh} reply={false} />
                  ) : (
                    <button
                      className="primary pt-wide"
                      disabled={picks.length !== 2}
                      onClick={finish}
                    >
                      {creator ? <Link2 /> : <UsersRound />}
                      {creator ? t('生成邀请', 'Create invite') : t('确认并揭晓', 'Reveal picks')}
                    </button>
                  )}
                  {!locked && (
                    <p className="pt-note">
                      {t(
                        '只用于本轮。选图不会自动收藏或改变推荐。',
                        'Picks stay in this round. They are not saved to your profile.',
                      )}
                    </p>
                  )}
                </>
              )}
              {locked && creator && (
                <button className="textBtn" onClick={() => confirm(false)}>
                  {t('修改选图', 'Edit picks')}
                </button>
              )}
              {!creator && (
                <button className="textBtn" onClick={() => start(null)}>
                  {t('重新发起', 'Start your own')}
                </button>
              )}
            </div>
          </div>
          <div className="pt-footer">
            <button className="textBtn" onClick={() => visit('shows')}>
              {t('主题展厅', 'Exhibitions')}
            </button>
            <button className="textBtn" onClick={() => visit('weekly')}>
              {t('灵感周刊', 'Weekly picks')}
            </button>
            <button className="textBtn" onClick={() => visit('friends')}>
              {t('好友匹配', 'Taste match')}
            </button>
          </div>
        </>
      )}
      {read && (
        <ReadPanel
          zh={zh}
          open={(r) => start({ round: r, sample: false })}
          close={() => paste(false)}
        />
      )}
      {swap !== null && editable && valid && (
        <ReplacePrint
          pool={extra}
          picks={positive}
          zh={zh}
          close={() => replace(null)}
          choose={(id) => {
            compose(draft.map((x, i) => (i === swap ? id : x)))
            mark(picks.filter((i) => i !== swap))
            replace(null)
          }}
        />
      )}
    </main>
  )
}
