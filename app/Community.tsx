'use client'
import { useState, useEffect, useMemo } from 'react'
import {
  ArrowUpRight,
  Check,
  LockKeyhole,
  Earth,
  RotateCw,
  UsersRound,
  Flag,
  Plus,
  ArrowRight,
  Copy,
} from 'lucide-react'
import { ApiError } from '../lib/api'
import { byId, path, workTitle } from '../lib/gallery'
import type { Art } from '../lib/engine'
import { tasteCode, compareTastes } from '../lib/friends'
import {
  communityRequest,
  deck,
  inviteCode,
  openInvite,
  prompts,
  sharedTraits,
  themes,
  unpack,
  validPicks,
  type Action,
  type CommunityData,
  type Me,
  type Member,
  type Moderation,
  type Room,
  type Theme,
} from '../lib/community'
import { Dialog } from './ui'
import './community.css'
type Props = {
  zh: boolean
  server: boolean
  owner?: string
  login: () => void
  target?: number[]
  pool: Art[]
  saved: string[]
  save: (ids: string[], title: string) => void
  match: (code?: string) => void
  together: (ids: string[]) => void
}
type Tr = (zh: string, en: string) => string
type Send = (action: Action) => Promise<boolean>
const personName = (p: Pick<Member, 'alias' | 'handle'>) => p.alias + ' · ' + p.handle.slice(0, 6)
function ProfileForm({
  me,
  t,
  target,
  send,
}: {
  me?: Me | null
  t: Tr
  target?: number[]
  send: Send
}) {
  const [alias, name] = useState(me?.alias ?? ''),
    [bio, describe] = useState(me?.bio ?? '')
  const [visible, publish] = useState(!!me?.visible),
    [share, opt] = useState(!!me?.traits)
  const traits = visible && share ? (me?.traits ?? sharedTraits(target)) : null
  const [renew, replace] = useState(false)
  return (
    <form
      className="c48-box"
      onSubmit={(e) => {
        e.preventDefault()
        send({
          action: 'profile',
          revision: me?.revision ?? 0,
          alias: alias.trim(),
          bio: bio.trim(),
          visible,
          traits: renew && visible && share ? sharedTraits(target) : traits,
        })
      }}
    >
      <h2>{t('社区主页', 'Community profile')}</h2>
      <p>
        {t(
          '独立于登录名和本机主页。公开后，本站登录成员可看到昵称、简介、公开展览与评论。',
          'Separate from your login and local page. Public profiles share your alias, bio, published boards and comments with signed-in members.',
        )}
      </p>
      <label>
        {t('昵称', 'Alias')}
        <input required maxLength={32} value={alias} onChange={(e) => name(e.target.value)} />
      </label>
      <label>
        {t('简介', 'Bio')}
        <textarea maxLength={120} value={bio} onChange={(e) => describe(e.target.value)} />
      </label>
      <label>
        <input type="checkbox" checked={visible} onChange={(e) => publish(e.target.checked)} />
        {t('向本站成员公开主页', 'Show my profile to members')}
      </label>
      {visible ? (
        <>
          <label>
            <input
              type="checkbox"
              disabled={!target && !me?.traits}
              checked={share}
              onChange={(e) => opt(e.target.checked)}
            />
            {t(
              '公开八项近似偏好用于好友匹配，不含原始选择',
              'Share eight approximate traits for matching, without raw picks',
            )}
          </label>
          {!target && !me?.traits && (
            <p>
              {t('先在 DNA 选三张图再开启匹配。', 'Pick three images in DNA to enable matching.')}
            </p>
          )}
          {share && target && me?.traits && (
            <label>
              <input type="checkbox" checked={renew} onChange={(e) => replace(e.target.checked)} />
              {t('用本机最新偏好替换已公开的数值', 'Refresh published traits from this device')}
            </label>
          )}
        </>
      ) : (
        <p>
          {t(
            '设为私密会收起所有展览并撤销协作权限。过去的评论会隐藏，再次公开后可能重现。',
            'Going private hides your boards and revokes collaboration. Your old comments may reappear if you go public again.',
          )}
        </p>
      )}
      <button className="c48-dark" disabled={!alias.trim()}>
        {t('保存社区设置', 'Save settings')}
      </button>
    </form>
  )
}
function Contact({
  member,
  t,
  target,
  match,
  report,
  send,
  canAct,
}: {
  member: Member
  t: Tr
  target?: number[]
  match: Props['match']
  report: (m: Moderation) => void
  send: Send
  canAct: boolean
}) {
  const traits = unpack(member)
  return (
    <article className="c48-box">
      <h3>{personName(member)}</h3>
      <p>{member.bio}</p>
      <div className="c48-row">
        {traits && (
          <button onClick={() => match(tasteCode(traits))}>
            {target ? compareTastes(target, traits).score + '% · ' : ''}
            {t('比较偏好', 'Compare tastes')}
          </button>
        )}
        {canAct && (
          <>
            <button onClick={() => send({ action: 'block', member: member.handle, add: true })}>
              {t('屏蔽', 'Block')}
            </button>
            <button onClick={() => report({ kind: 'profile', target: member.handle })}>
              {t('举报', 'Report')}
            </button>
          </>
        )}
      </div>
    </article>
  )
}
function BoardCard({
  room: r,
  t,
  zh,
  data,
  send,
  report,
  edit,
  save,
  share,
}: {
  room: Room
  t: Tr
  zh: boolean
  data: CommunityData
  send: Send
  report: (m: Moderation) => void
  edit: () => void
  save: Props['save']
  share: () => void
}) {
  const [body, write] = useState(''),
    [member, choose] = useState(''),
    [confirm, ask] = useState(false)
  const own = data.me?.handle === r.author
  const key = { room: r.id, revision: r.revision }
  const options = data.people.filter((p) => !r.editors.some((x) => x.handle === p.handle))
  return (
    <article className="c48-box">
      <div className="c48-label">
        {r.visible ? <Earth /> : <LockKeyhole />}
        {r.visible ? t('成员可见', 'Members') : t('私密', 'Private')} ·{' '}
        {prompts[r.theme][zh ? 0 : 1]} · v{r.revision}
      </div>
      <h2>{r.title}</h2>
      <p>
        {r.alias} · {r.author.slice(0, 6)} ·{' '}
        {new Date(r.changed).toLocaleDateString(zh ? 'zh-CN' : 'en')}
      </p>
      <div className="c48-tiles">
        {r.picks.map((id) => (
          <img key={id} alt={workTitle(byId[id], zh)} src={path(byId[id])} loading="lazy" />
        ))}
      </div>
      <div className="c48-row">
        <button onClick={() => save(r.picks, r.title)}>
          {t('存为本机灵感板', 'Save locally')}
        </button>
        {r.visible && (
          <button onClick={share}>
            <Copy />
            {t('选图码', 'Pick code')}
          </button>
        )}
        {(own || r.editable) && <button onClick={edit}>{t('编辑选图', 'Edit selection')}</button>}
        {!own && data.me && (
          <button onClick={() => report({ kind: 'room', target: r.id })}>
            <Flag />
            {t('举报', 'Report')}
          </button>
        )}
      </div>
      {own && (
        <details>
          <summary>{t('展览权限与管理', 'Access & management')}</summary>
          <div className="c48-row">
            <button
              disabled={!data.me?.visible && !r.visible}
              onClick={() => send({ action: 'visibility', ...key, visible: !r.visible })}
            >
              {r.visible
                ? t('转私密并撤销协作', 'Make private & revoke editors')
                : t('公开给本站成员', 'Publish to members')}
            </button>
            {confirm ? (
              <>
                <button onClick={() => send({ action: 'delete', ...key })}>
                  {t('永久删除展览及评论', 'Permanently delete board and comments')}
                </button>
                <button onClick={() => ask(false)}>{t('取消', 'Cancel')}</button>
              </>
            ) : (
              <button onClick={() => ask(true)}>{t('删除展览', 'Delete')}</button>
            )}
          </div>
          {r.visible && (
            <>
              <p>
                {t(
                  '最多 5 位协作者，获授权后可直接改动选图。',
                  'Up to five editors can change the selection directly.',
                )}
              </p>
              {r.editors.map((p) => (
                <button
                  key={p.handle}
                  onClick={() => send({ action: 'editor', ...key, member: p.handle, add: false })}
                >
                  {t('移除', 'Remove')} {personName(p)}
                </button>
              ))}
              <div className="c48-row">
                <select
                  value={member}
                  aria-label={t('选择协作者', 'Choose an editor')}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">{t('选择公开成员', 'Select a public member')}</option>
                  {options.map((p) => (
                    <option key={p.handle} value={p.handle}>
                      {personName(p)}
                    </option>
                  ))}
                </select>
                <button
                  disabled={!member || r.editors.length >= 5}
                  onClick={async () => {
                    if (await send({ action: 'editor', ...key, member, add: true })) choose('')
                  }}
                >
                  {t('允许编辑', 'Allow editing')}
                </button>
              </div>
            </>
          )}
        </details>
      )}
      <details>
        <summary>
          {t('评论', 'Comments')} · {r.notes.length}
        </summary>
        {r.notes.map((n) => (
          <div key={n.id} className="c48-note">
            <b>
              {n.alias} · {n.author.slice(0, 6)}
            </b>
            <p>{n.body}</p>
            {data.me && n.author !== data.me.handle && (
              <button onClick={() => report({ kind: 'note', target: n.id })}>
                {t('举报评论', 'Report comment')}
              </button>
            )}
            {(own || n.author === data.me?.handle) && (
              <button onClick={() => send({ action: 'remove', note: n.id })}>
                {t('删除评论', 'Remove comment')}
              </button>
            )}
          </div>
        ))}
        {r.visible && data.me?.visible ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (await send({ action: 'comment', room: r.id, body: body.trim() })) write('')
            }}
          >
            <textarea
              aria-label={t('写评论', 'Comment')}
              maxLength={240}
              placeholder={t('哪张图让你停了下来？', 'Which image caught your eye?')}
              value={body}
              onChange={(e) => write(e.target.value)}
            />
            <button disabled={!body.trim()}>{t('发布评论', 'Post comment')}</button>
          </form>
        ) : (
          <p>
            {t(
              '主页和展览均公开时可发表评论。',
              'Public profiles can comment on published boards.',
            )}
          </p>
        )}
      </details>
    </article>
  )
}
// Keep only a guest's explicit challenge picks through the sign-in dialog.
// Remount private community state on any account switch.
type Pending = { theme: Theme; ids: string[] }
export default function Community(props: Props) {
  const [pending, carry] = useState<Pending>()
  useEffect(() => {
    if (props.owner) carry(undefined)
  }, [props.owner])
  return (
    <CommunitySession
      key={props.owner ?? 'local'}
      {...props}
      initial={props.owner ? pending : undefined}
      carry={carry}
    />
  )
}
function CommunitySession({
  initial,
  carry,
  zh,
  pool,
  saved,
  target,
  server,
  owner,
  login,
  match,
  together,
  save,
}: Props & { initial?: Pending; carry: (v: Pending) => void }) {
  const t: Tr = (a, b) => (zh ? a : b)
  const [data, set] = useState<CommunityData>(),
    [busy, wait] = useState(false),
    [notice, say] = useState('')
  const [tab, show] = useState(0),
    [theme, challenge] = useState<Theme>(initial?.theme ?? 'light'),
    [round, next] = useState(0)
  const [picks, select] = useState<string[]>(
      () => initial?.ids.filter((id) => pool.some((a) => a.id === id)) ?? [],
    ),
    [title, name] = useState(''),
    [visible, publish] = useState(false),
    [editing, edit] = useState<Room>()
  const [fromSaved, source] = useState(false),
    [code, input] = useState(''),
    [shared, share] = useState('')
  const [flag, report] = useState<Moderation>(),
    [reason, choose] = useState<'spam' | 'abuse' | 'rights' | 'other'>('spam')
  const allowed = new Set(pool.map((a) => a.id))
  const valid = validPicks(picks, allowed)
  const cards = useMemo(() => deck(pool, theme, round), [pool, theme, round])
  const items = fromSaved ? saved.filter((id) => allowed.has(id)).map((id) => byId[id]) : cards
  const current = prompts[theme],
    label = current[zh ? 0 : 1]
  const me = data?.me
  const rooms =
    data?.rooms.filter((r) => validPicks(r.picks, allowed)).sort((a, b) => b.changed - a.changed) ??
    []
  const [channel, filter] = useState('all')
  const visibleRooms = rooms.filter(
    (r) =>
      channel === 'all' ||
      (channel === 'mine'
        ? r.author === me?.handle
        : channel === 'edit'
          ? r.editable
          : r.theme === channel),
  )
  function reset() {
    select([])
    edit(undefined)
    name('')
    publish(false)
    next(0)
    source(false)
  }
  async function send(action?: Action) {
    if (!server || !owner || busy) return false
    wait(true)
    say('')
    try {
      const updated = await communityRequest(owner, action)
      set(updated)
      if (action)
        say(
          action.action === 'report'
            ? t('举报已提交，等待管理员处理。', 'Report submitted for review.')
            : t('已更新', 'Updated'),
        )
      return true
    } catch (e) {
      const k = e instanceof ApiError ? e.code : ''
      if (e instanceof ApiError && [401, 403].includes(e.status)) {
        set(undefined)
        edit(undefined)
      }
      say(
        k === 'revision_conflict'
          ? t(
              '另一位成员已更新内容。请刷新，重新打开后再编辑。当前选图仍在。',
              'Changed elsewhere. Refresh and reopen before editing. Your picks remain here.',
            )
          : k === 'room_limit'
            ? t('已达 15 个展览上限。', 'Limit of 15 boards reached.')
            : k === 'note_limit'
              ? t('已达 30 条评论上限。', 'Comment limit reached.')
              : k === 'too_many_actions'
                ? t('操作频繁，请稍后再试。', 'Too many actions. Try again shortly.')
                : k === 'account_changed' || k === 'login_required'
                  ? t('请重新登录并确认当前账号。', 'Sign in again and verify your account.')
                  : t(
                      '操作未确认，请刷新核对网络和权限。',
                      'Could not confirm. Refresh and check access.',
                    ),
      )
      return false
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (server && owner) void send()
  }, [owner, server])
  function jump(n: number) {
    show(n)
    say('')
    window.scrollTo(0, 0)
  }
  function openCode() {
    const parsed = openInvite(code, allowed)
    if (!parsed) {
      say(t('选图码无效，或含已隐藏的作品。', 'Invalid code or hidden works.'))
      return
    }
    reset()
    challenge(parsed.theme)
    select(parsed.ids)
    input('')
    jump(0)
  }
  function signIn() {
    if (!owner) carry({ theme, ids: picks })
    login()
  }
  const needLogin = !owner || !server
  const access = needLogin ? (
    <div className="c48-box">
      <h2>{server ? t('连接社区', 'Connect to the community') : t('本机模式', 'Local mode')}</h2>
      <p>
        {server
          ? t(
              '登录后可以浏览本站展览并设置社区主页。',
              'Sign in to view this site’s exhibitions and set up a profile.',
            )
          : t(
              '可以参加挑战、交换选图码和保存本机灵感板。多人编辑和评论需要自托管站点。',
              'Try a challenge, exchange codes or save boards locally. Live editing and comments require a self-hosted site.',
            )}
      </p>
      {server && <button onClick={signIn}>{t('登录或注册', 'Sign in or register')}</button>}
    </div>
  ) : null
  return (
    <main className="wrap club48">
      <div className="c48-top">
        <div>
          <div className="c48-label">
            <UsersRound /> TasteDNA / {t('共同策展', 'Collective exhibitions')}
          </div>
          <h1>{t('审美社区', 'Community')}</h1>
        </div>
        <div className="c48-row">
          <button onClick={() => match()}>
            {t('好友匹配', 'Taste match')}
            <ArrowUpRight />
          </button>
          {server && owner && (
            <button disabled={busy} onClick={() => send()}>
              <RotateCw />
              {t('刷新', 'Refresh')}
            </button>
          )}
        </div>
      </div>
      <div className="c48-tabs">
        {[
          t('审美挑战', 'Challenges'),
          t('展览与协作', 'Exhibitions'),
          t('成员匹配', 'Members'),
          t('社区主页', 'My profile'),
        ].map((s, i) => (
          <button key={i} aria-pressed={tab === i} onClick={() => jump(i)}>
            {s}
          </button>
        ))}
      </div>
      <div role="status" className="c48-status">
        {busy ? t('正在同步社区…', 'Checking community…') : notice}
      </div>
      <fieldset disabled={busy}>
        {tab === 0 ? (
          <div className="c48-layout">
            <section>
              <div className="c48-row">
                {themes.map((x) => (
                  <button
                    key={x}
                    disabled={!!editing}
                    aria-pressed={x === theme}
                    onClick={() => {
                      challenge(x)
                      next(0)
                      source(false)
                    }}
                  >
                    {prompts[x][zh ? 0 : 1]}
                  </button>
                ))}
              </div>
              <h2>{current[zh ? 2 : 3]}</h2>
              <div className="c48-row">
                <button aria-pressed={!fromSaved} onClick={() => source(false)}>
                  {t('主题选图', 'Suggested')}
                </button>
                <button aria-pressed={fromSaved} onClick={() => source(true)}>
                  {t('我的收藏', 'Saved')}
                </button>
                {!fromSaved && (
                  <button disabled={pool.length <= 12} onClick={() => next(round + 1)}>
                    <RotateCw />
                    {t('换一组', 'Shuffle')}
                  </button>
                )}
              </div>
              {!items.length && (
                <p>
                  {t(
                    '暂无可用作品，请切换来源或恢复隐藏内容。',
                    'No images available. Change sources or restore hidden works.',
                  )}
                </p>
              )}
              <button
                className="c48-jump"
                onClick={() => {
                  const aside = document.getElementById('c48-picked')
                  aside?.focus()
                  aside?.scrollIntoView({ block: 'start' })
                }}
              >
                {t('查看选图', 'View picks')} · {picks.length}/6 <ArrowRight />
              </button>
              <div className="c48-grid">
                {items.map((a) => (
                  <button
                    key={a.id}
                    aria-pressed={picks.includes(a.id)}
                    disabled={picks.length >= 6 && !picks.includes(a.id)}
                    onClick={() =>
                      select(
                        picks.includes(a.id) ? picks.filter((id) => id !== a.id) : [...picks, a.id],
                      )
                    }
                  >
                    <img loading="lazy" alt={workTitle(a, zh)} src={path(a)} />
                    <span>
                      {picks.includes(a.id) ? (
                        <>
                          <Check />
                          {picks.indexOf(a.id) + 1}
                        </>
                      ) : (
                        <Plus />
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </section>
            <aside id="c48-picked" tabIndex={-1}>
              <div className="c48-box">
                <div className="c48-label">
                  {editing ? t('协作编辑', 'Editing') : t('我的选图', 'My picks')} · {picks.length}{' '}
                  / 6
                </div>
                <h2>{editing?.title ?? label}</h2>
                <p>
                  {t(
                    '按选择顺序排列，选择 3–6 件。点缩略图移除。',
                    'Pick 3–6 works in order. Tap a thumbnail to remove it.',
                  )}
                </p>
                <div className="c48-tiles">
                  {picks.map((id) => (
                    <button
                      key={id}
                      aria-label={t('移除', 'Remove') + ' ' + workTitle(byId[id], zh)}
                      onClick={() => select(picks.filter((x) => x !== id))}
                    >
                      <img alt="" src={path(byId[id])} />
                    </button>
                  ))}
                </div>
                <div className="c48-row">
                  <button disabled={!valid} onClick={() => save(picks, title.trim() || label)}>
                    {t('存为本机灵感板', 'Save locally')}
                  </button>
                  <button disabled={!valid} onClick={() => share(inviteCode(theme, picks))}>
                    {t('生成选图码', 'Share code')}
                  </button>
                  <button disabled={!valid} onClick={() => together(picks)}>
                    {t('双人选图', 'Pick together')}
                  </button>
                </div>
                {editing ? (
                  <div className="c48-row">
                    <button
                      className="c48-dark"
                      disabled={!valid}
                      onClick={async () => {
                        if (
                          await send({
                            action: 'edit',
                            room: editing.id,
                            revision: editing.revision,
                            picks,
                          })
                        ) {
                          reset()
                          jump(1)
                        }
                      }}
                    >
                      {t('提交选图更改', 'Commit picks')}
                    </button>
                    <button onClick={reset}>{t('取消编辑', 'Cancel edit')}</button>
                  </div>
                ) : me ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      if (
                        valid &&
                        (await send({
                          action: 'create',
                          picks,
                          theme,
                          title: title.trim() || label,
                          visible: visible && me.visible,
                        }))
                      ) {
                        reset()
                        filter('mine')
                        jump(1)
                      }
                    }}
                  >
                    <input
                      placeholder={label}
                      aria-label={t('展览名称', 'Exhibition title')}
                      value={title}
                      maxLength={60}
                      onChange={(e) => name(e.target.value)}
                    />
                    <label>
                      <input
                        type="checkbox"
                        disabled={!me.visible}
                        checked={visible && me.visible}
                        onChange={(e) => publish(e.target.checked)}
                      />
                      {t('向本站成员公开', 'Publish to site members')}
                    </label>
                    <button className="c48-dark" disabled={!valid}>
                      {visible && me.visible
                        ? t('发布展览', 'Publish exhibition')
                        : t('保存私密展览', 'Save privately')}
                      <ArrowRight />
                    </button>
                  </form>
                ) : server ? (
                  <button className="c48-dark" onClick={() => (owner ? jump(3) : signIn())}>
                    {owner
                      ? t('创建社区主页', 'Create profile')
                      : t('登录后发布', 'Sign in to publish')}
                  </button>
                ) : (
                  <p>{t('离线模式 · 选图仅保存在本机', 'Offline · picks stay local')}</p>
                )}
              </div>
              <details className="c48-box">
                <summary>{t('打开好友选图码', 'Open a pick code')}</summary>
                <input
                  maxLength={256}
                  aria-label={t('选图码', 'Pick code')}
                  placeholder="TD48:…"
                  value={code}
                  onChange={(e) => input(e.target.value)}
                />
                <button disabled={!code.trim()} onClick={openCode}>
                  {t('替换当前选图', 'Replace picks')}
                </button>
              </details>
            </aside>
          </div>
        ) : (
          (access ??
          (!data ? (
            <p>
              {t('请刷新或重新登录。', 'Refresh or sign in again.')}{' '}
              <button onClick={signIn}>{t('账号与同步', 'Account & sync')}</button>
            </p>
          ) : tab === 3 ? (
            <div className="c48-wall">
              <ProfileForm key={me?.revision ?? 0} {...{ t, target, send, me }} />
              <section className="c48-box">
                <h2>{t('屏蔽名单', 'Blocked members')}</h2>
                <p>
                  {t(
                    '双方的展览、主页与评论互不可见，解除屏蔽不会恢复协作。',
                    'Blocks hide profiles, exhibitions and comments in both directions. Unblocking does not restore editing access.',
                  )}
                </p>
                {data.blocked.map((member) => (
                  <button
                    key={member}
                    onClick={() => send({ action: 'block', member, add: false })}
                  >
                    {t('解除屏蔽', 'Unblock')} · {member.slice(0, 6)}
                  </button>
                ))}
              </section>
            </div>
          ) : tab === 2 ? (
            <>
              <p>
                {t(
                  '匹配分数在本机计算。公开偏好后，其他成员也可以比较。',
                  'Scores are computed on your device. Sharing your traits lets other members compare.',
                )}
              </p>
              {!data.people.length && (
                <p>{t('还没有可见的公开主页。', 'No public profiles available yet.')}</p>
              )}
              <div className="c48-wall">
                {data.people.map((member) => (
                  <Contact
                    key={member.handle}
                    {...{ member, t, target, match, report, send }}
                    canAct={!!me}
                  />
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="c48-row">
                {[
                  ['all', t('最近展览', 'Recent')],
                  ['mine', t('我的', 'Mine')],
                  ['edit', t('我协作的', 'Editing')],
                  ...themes.map((th) => [th, prompts[th][zh ? 0 : 1]]),
                ].map(([ch, lab]) => (
                  <button key={ch} aria-pressed={channel === ch} onClick={() => filter(ch)}>
                    {lab}
                  </button>
                ))}
              </div>
              {!visibleRooms.length && (
                <div className="c48-box">
                  <p>
                    {t(
                      '此处暂无可见展览。含已隐藏素材的展览不会展示。',
                      'No visible exhibitions here. Boards containing hidden works are omitted.',
                    )}
                  </p>
                  <button onClick={() => jump(0)}>{t('参加挑战', 'Start a challenge')}</button>
                </div>
              )}
              <div className="c48-wall">
                {visibleRooms.map((r) => (
                  <BoardCard
                    key={r.id}
                    {...{ data, room: r, zh, t, send, report, save }}
                    edit={() => {
                      reset()
                      edit(r)
                      select(r.picks)
                      name(r.title)
                      challenge(r.theme)
                      jump(0)
                    }}
                    share={() => share(inviteCode(r.theme, r.picks))}
                  />
                ))}
              </div>
            </>
          )))
        )}
      </fieldset>
      {shared && (
        <Dialog name="club48 c48-modal" title={t('选图码', 'Pick code')} close={() => share('')}>
          <h2>{t('分享选图', 'Share picks')}</h2>
          <p>
            {t(
              '仅含主题和图片编号。任何拿到此码的人都能查看选图，无法撤回。',
              'Only the theme and image IDs are included. Anyone with the code can reopen these picks.',
            )}
          </p>
          <input
            readOnly
            value={shared}
            aria-label={t('选图码', 'Pick code')}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button
            onClick={async (e) => {
              const el = e.currentTarget
              try {
                await navigator.clipboard.writeText(shared)
                el.textContent = t('已复制', 'Copied')
              } catch {
                el.textContent = t('请选择上方内容手动复制', 'Select and copy the code manually')
              }
            }}
          >
            {t('复制选图码', 'Copy code')}
          </button>
        </Dialog>
      )}
      {flag && (
        <Dialog name="club48 c48-modal" title={t('举报', 'Report')} close={() => report(undefined)}>
          <h2>{t('提交给站点管理员', 'Report to site moderators')}</h2>
          <select
            value={reason}
            aria-label={t('举报原因', 'Reason')}
            onChange={(e) => choose(e.target.value as typeof reason)}
          >
            <option value="spam">{t('垃圾信息', 'Spam')}</option>
            <option value="abuse">{t('骚扰或不当内容', 'Abuse')}</option>
            <option value="rights">{t('权益问题', 'Rights')}</option>
            <option value="other">{t('其他', 'Other')}</option>
          </select>
          <button
            disabled={busy}
            onClick={async () => {
              await send({ action: 'report', ...flag, reason })
              report(undefined)
            }}
          >
            {t('确认举报', 'Submit report')}
          </button>
        </Dialog>
      )}
    </main>
  )
}
