'use client'
import { useState } from 'react'
import {
  BookOpen,
  Cloud,
  Check,
  Compass,
  Images,
  Pencil,
  Plus,
  Trash2,
  Eye,
  ChartSpline,
  CalendarDays,
  SwatchBook,
} from 'lucide-react'
import { byId, desc, label, path, tags, workTitle } from '../lib/gallery'
import {
  featuredWorks,
  folioIds,
  readShowcase,
  type CollectionIndex,
  type Folio,
  type Showcase,
} from '../lib/folio'
import { Dialog, type Tools } from './ui'
import WorkPicker, { Byline, Sequence } from './WorkPicker'
import { frameOf, frameStyle } from '../lib/composition'
import './portfolio.css'

export type ProfileProps = {
  tools: Tools
  index: CollectionIndex
  profile: Showcase
  save: (data: Showcase) => void
  compose: (seed: string[], edit?: string, value?: Folio, preview?: boolean) => void
}
export function PersonalNav({
  zh,
  page,
  visit,
}: {
  zh: boolean
  page: string
  visit: (
    route:
      | 'profile'
      | 'portfolio'
      | 'discover'
      | 'year'
      | 'photos'
      | 'insights'
      | 'stylebook'
      | 'evolution',
  ) => void
}) {
  return (
    <div className="wrap">
      <div className="pf-tabs" role="navigation" aria-label={zh ? '个人创作' : 'Personal studio'}>
        {(
          [
            ['profile', zh ? '我的主页' : 'My page'],
            ['discover', zh ? '发现' : 'Discover'],
            ['photos', zh ? '个人图库' : 'Photos'],
            ['insights', zh ? '审美洞察' : 'Insights'],
            ['stylebook', zh ? '风格档案' : 'Style'],
            ['evolution', zh ? '风格演变' : 'Evolution'],
            ['portfolio', zh ? '作品集' : 'Portfolio'],
            ['year', zh ? '年度报告' : 'My year'],
          ] as const
        ).map(([key, title], i) => (
          <button
            key={key}
            aria-label={title}
            aria-current={page === key ? 'page' : undefined}
            onClick={() => visit(key)}
          >
            <span>{title}</span>
            <span aria-hidden>
              {
                (zh
                  ? ['主页', '发现', '图库', '洞察', '风格', '演变', '作品集', '年报']
                  : ['Me', 'Explore', 'Photos', 'Insights', 'Style', 'Trends', 'Folio', 'Year'])[i]
              }
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
export default function Profile({
  tools,
  index,
  profile,
  compose,
  save,
  visit,
}: {
  visit: (route: 'discover' | 'space' | 'growth' | 'changes' | 'calendar' | 'sync') => void
} & ProfileProps) {
  const zh = tools.zh,
    t = (cn: string, en: string) => (zh ? cn : en)
  const [draft, edit] = useState<Showcase>(),
    [picking, pick] = useState(false),
    [error, fail] = useState(false)
  const [which, select] = useState(''),
    [deleting, remove] = useState('')
  const { ids, example, title } = featuredWorks(index, profile, zh)
  const arts = ids.map((id) => byId[id]),
    hero = arts.find((a) => a.id === which) ?? arts[0]
  const counts = new Map<string, number>()
  for (const a of arts) for (const tag of tags(a)) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  const words = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([key]) => label(key, zh))
  const pinned = index.visible(profile.featured)
  const editTitle = t('编辑主页', 'Edit profile')
  const deletingItem = profile.folios.find((f) => f.id === deleting)
  return (
    <main className="wrap pf-page">
      <section className="pf-feature">
        <div className="pf-about">
          <div className="pf-overline">
            <span />
            {t('个人审美主页', 'My visual profile')}
          </div>
          <h1>{profile.name || t('我的审美', 'My taste')}</h1>
          <p>
            {profile.bio ||
              (example || !arts.length
                ? t(
                    '挑几张你总想回看的图，给自己的主页定个调。',
                    'Choose a few images you keep returning to.',
                  )
                : t(
                    '把喜欢的画面放在一起，看看它们有什么共同点。',
                    'A closer look at the images that draw you in.',
                  ))}
          </p>
          <div className="pf-stats">
            {(
              [
                [index.groups.saved.length, t('已收藏', 'Saved')],
                [index.groups.works.length, t('我的选图', 'My picks')],
                [profile.folios.length, t('作品集', 'Portfolios')],
              ] as const
            ).map(([n, item]) => (
              <div key={item}>
                <b>{n}</b>
                {item}
              </div>
            ))}
          </div>
          <div className="pf-line">
            <button className="primary" onClick={() => compose(ids)}>
              <BookOpen />
              {t('制作作品集', 'Make portfolio')}
            </button>
            <button
              className="outline"
              onClick={() => {
                fail(false)
                edit({ ...profile, featured: pinned })
              }}
            >
              <Pencil />
              {editTitle}
            </button>
          </div>
          <div className="pf-line pf-related">
            <button className="textBtn" onClick={() => visit('sync')}>
              <Cloud />
              {t('账号与同步', 'Account & sync')}
            </button>
            <button className="textBtn" onClick={() => visit('discover')}>
              <Compass />
              {t('发现新作', 'Discover')}
            </button>
            <button className="textBtn" onClick={() => visit('space')}>
              <Images />
              {t('我的空间', 'My space')}
            </button>
            <button className="textBtn" onClick={() => visit('calendar')}>
              <CalendarDays />
              {t('灵感日历', 'Calendar')}
            </button>
            <button className="textBtn" onClick={() => visit('changes')}>
              <ChartSpline />
              {t('审美变化', 'Taste shifts')}
            </button>
            <button className="textBtn" onClick={() => visit('growth')}>
              <SwatchBook />
              {t('审美成长', 'Growth')}
            </button>
          </div>
        </div>
        {hero ? (
          <div className="pf-exhibit">
            <div className="pf-artboard">
              <button className="pf-mainwork" onClick={() => tools.open(hero, arts)}>
                <img src={path(hero)} alt={desc(hero, zh)} />
              </button>
              <div className="pf-thumbs">
                {arts.map((a) => (
                  <button
                    key={a.id}
                    aria-pressed={hero === a}
                    aria-label={desc(a, zh)}
                    onClick={() => select(a.id)}
                  >
                    <img src={path(a)} alt="" />
                  </button>
                ))}
              </div>
            </div>
            <div className="pf-caption">
              <div>
                <b>
                  {example
                    ? t('示例展墙', 'Sample selection')
                    : pinned.length
                      ? t('主页精选', 'Featured works')
                      : t('从我的选图中精选', 'From my picks')}
                </b>{' '}
                · {workTitle(hero, zh)}
              </div>
              <div className="pf-palette">
                {hero.palette.slice(0, 5).map((hex, i) => (
                  <button
                    key={i}
                    style={{ background: hex }}
                    aria-label={t('探索颜色 ', 'Explore color ') + hex}
                    title={hex}
                    onClick={() => tools.colors?.(hex)}
                  />
                ))}
              </div>
            </div>
            <div className="pf-note">
              {example ? title + ' · ' : ''}
              {words.join(' · ')}
            </div>
          </div>
        ) : (
          <p className="pf-note">
            {t(
              '暂无可展示的作品，请调整隐藏和风格筛选。',
              'Adjust your filters to show artwork here.',
            )}
          </p>
        )}
      </section>
      <section className="pf-saved">
        <div className="pf-heading">
          <h2>{t('我的作品集', 'My portfolios')}</h2>
          <div className="pf-line">
            <a className="textBtn" href="#folio/sample">
              <Eye />
              {t('查看示例', 'View example')}
            </a>
            <button className="textBtn" onClick={() => compose([])}>
              <Plus />
              {t('新建作品集', 'New portfolio')}
            </button>
          </div>
        </div>
        {profile.folios.length === 0 ? (
          <div className="pf-start">
            <div>
              <h3>{t('从一组画面开始', 'Start with a selection')}</h3>
              <p className="pf-note">
                {t(
                  '选 1 至 18 张作品，分章节排版。保存后可以在这里继续编辑，也可以单独分享。',
                  'Choose 1–18 works, arrange chapters, then save here or share a snapshot.',
                )}
              </p>
            </div>
            <button className="outline" onClick={() => compose(ids)}>
              {example
                ? t('试用这组示例', 'Try the sample')
                : t('用主页选图制作', 'Use featured works')}
            </button>
          </div>
        ) : (
          <div className="pf-shelf">
            {profile.folios.map(({ id, value, versions }) => {
              const all = folioIds(value),
                visible = index.visible(value.cover ? [value.cover, ...all] : all),
                blocked = all.length !== visible.length
              return (
                <article key={id}>
                  <button
                    className="pf-cover"
                    data-paper={value.paper}
                    onClick={() => compose([], id, value, !blocked)}
                    aria-label={
                      (blocked ? t('编辑 ', 'Edit ') : t('预览 ', 'Preview ')) + value.title
                    }
                  >
                    {visible.slice(0, 3).map((i) => (
                      <span key={i}>
                        <img
                          src={path(byId[i])}
                          alt=""
                          loading="lazy"
                          style={frameStyle(frameOf(value, i))}
                        />
                      </span>
                    ))}
                  </button>
                  <h3>{value.title}</h3>
                  {!!versions?.length && (
                    <p className="pf-note">
                      {zh
                        ? '历史版本 · ' + versions.length
                        : versions.length +
                          ' saved ' +
                          (versions.length === 1 ? 'revision' : 'revisions')}
                    </p>
                  )}
                  <p className="pf-note">
                    {zh
                      ? value.sections.length + ' 章 · ' + visible.length + ' 张'
                      : value.sections.length + ' ch · ' + visible.length + ' works'}{' '}
                    ·{' '}
                    {blocked
                      ? t('部分选图已隐藏', 'Filtered works')
                      : value.name ||
                        (value.bio ? t('含简介', 'Includes bio') : t('匿名', 'Anonymous'))}
                  </p>
                  <div className="pf-line">
                    <button className="textBtn" onClick={() => compose([], id, value)}>
                      <Pencil />
                      {t('编辑', 'Edit')}
                    </button>
                    {!blocked && (
                      <button className="textBtn" onClick={() => compose([], id, value, true)}>
                        <Eye />
                        {t('预览与分享', 'Preview & share')}
                      </button>
                    )}
                    <button
                      className="round"
                      aria-label={t('删除 ', 'Delete ') + value.title}
                      onClick={() => remove(id)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
      {deletingItem && (
        <Dialog
          name="pf-modal"
          title={t('删除作品集', 'Delete portfolio')}
          close={() => remove('')}
        >
          <h2>{t('删除作品集', 'Delete portfolio')}</h2>
          <p>{deletingItem.value.title}</p>
          <p className="pf-note">
            {t(
              '作品集及其历史版本会一起删除，无法恢复。已分享的链接仍可打开。',
              'This permanently deletes the portfolio and its version history. Shared links still work.',
            )}
          </p>
          <div className="pf-end">
            <button className="outline" onClick={() => remove('')}>
              {t('取消', 'Cancel')}
            </button>
            <button
              className="primary"
              onClick={() => {
                save({ ...profile, folios: profile.folios.filter((f) => f.id !== deleting) })
                remove('')
              }}
            >
              {t('确认删除', 'Delete')}
            </button>
          </div>
        </Dialog>
      )}
      {draft && (
        <Dialog name="pf-modal" title={editTitle} close={() => edit(undefined)}>
          <h2>{editTitle}</h2>
          <Byline
            zh={zh}
            name={draft.name}
            bio={draft.bio}
            change={(data) => edit({ ...draft, ...data })}
          />
          <div className="pf-heading">
            <h3>{t('主页精选', 'Featured works')}</h3>
            <button className="textBtn" onClick={() => pick(true)}>
              <Images />
              {t('挑选作品', 'Choose works')}
            </button>
          </div>
          {draft.featured.length > 0 && (
            <Sequence
              zh={zh}
              ids={draft.featured}
              change={(featured) => edit({ ...draft, featured })}
            />
          )}
          <p className="pf-note">
            {t(
              '最多 6 张，留空将自动选图。主页资料仅供自己查看，分享时可单独选择署名。',
              'Feature up to six works. Leave empty for automatic picks. Your profile stays private until you choose to include a byline.',
            )}
          </p>
          {pinned.length < profile.featured.length && (
            <p className="pf-note">
              {t(
                '保存后，已隐藏的选图会从主页精选中移除。',
                'Saving removes filtered works from this selection.',
              )}
            </p>
          )}
          {error && (
            <p role="alert">
              {t('请检查文字中是否有特殊控制字符。', 'Please remove unsupported characters.')}
            </p>
          )}
          <div className="pf-end">
            <button onClick={() => edit(undefined)} className="outline">
              {t('取消', 'Cancel')}
            </button>
            <button
              className="primary"
              onClick={() => {
                try {
                  save(readShowcase({ ...draft, name: draft.name.trim(), bio: draft.bio.trim() }))
                  select('')
                  edit(undefined)
                } catch {
                  fail(true)
                }
              }}
            >
              <Check />
              {t('保存主页', 'Save profile')}
            </button>
          </div>
        </Dialog>
      )}
      {draft && picking && (
        <WorkPicker
          zh={zh}
          index={index}
          allowEmpty
          initial={draft.featured}
          close={() => pick(false)}
          apply={(featured) => {
            edit({ ...draft, featured })
            pick(false)
          }}
        />
      )}
    </main>
  )
}
